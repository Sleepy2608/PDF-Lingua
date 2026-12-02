"""
Subscription & Pricing Service Layer
------------------------------------
Encapsulates all business logic for pricing plans, subscription lifecycle,
VietQR checkout generation, payment confirmation, and automatic expiration:
- `get_pricing_catalog`: Returns Free and Pro (Monthly 49k / Yearly 399k) plans.
- `get_user_subscription`: Inspects and enforces expiration on user subscriptions.
- `create_subscription_transaction`: Creates pending transaction with Napas247 VietQR URL.
- `get_transaction_status`: Retrieves transaction state for client polling with ownership check.
- `get_user_billing_history`: Returns paginated user transaction records with status filtering.
- `get_user_invoice_detail`: Returns electronic invoice receipt with ownership and admin access check.
- `confirm_transaction_payment`: Idempotently activates or extends Pro subscription (+30d / +365d).
- `process_payment_webhook`: Reconciles incoming bank transfer webhooks.
- `cancel_subscription`: Cancels automatic renewal on active subscription.
- `expire_overdue_subscriptions`: Batch-expires overdue subscriptions and downgrades roles.
"""

import math
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import quote

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.exceptions import (
    BadRequestException,
    ForbiddenException,
    NotFoundException,
)
from app.core.logger import logger
from app.models.promo_code import PromoCode, PromoDiscountType
from app.models.subscription import (
    PRO_SHARED_FEATURES,
    ULTRA_SHARED_FEATURES,
    BillingCycle,
    PaymentMethod,
    PaymentStatus,
    PaymentTransaction,
    PricingPlan,
    Subscription,
    SubscriptionStatus,
    seed_pricing_plans,
)
from app.models.user import User, UserRole
from app.schemas.pricing import (
    BankInfoSchema,
    BillingHistoryResponse,
    BillingInvoiceDetailSchema,
    BillingTransactionItemSchema,
    FreeTierPlanSchema,
    MySubscriptionResponse,
    PaymentWebhookRequest,
    PricingCatalogResponse,
    PromoCodeValidateResponse,
    ProPlanItemSchema,
    ProTierCatalogSchema,
    SubscribeResponse,
    SubscriptionDetailSchema,
    TransactionStatusResponse,
)

FREE_TIER_FEATURES: list[str] = [
    "Tải lên tệp PDF tối đa 10 MB",
    "Nhận diện OCR & dịch tối đa 20 trang",
    "Dịch thuật song ngữ thông minh tiêu chuẩn",
    "Lưu trữ 3 tài liệu gần nhất (7 ngày / 50 MB max) & 1 tệp / lượt",
    "Hỗ trợ xuất tệp TXT và PDF Song ngữ",
]


def _ensure_utc(dt: datetime) -> datetime:
    """Normalize a naive or timezone-aware datetime to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _format_vnd(amount: int, suffix: str = "đ") -> str:
    """Format an integer amount in VND with dot thousand separators (e.g. 49.000đ)."""
    formatted = f"{amount:,}".replace(",", ".")
    return f"{formatted}{suffix}"


def _build_plan_item_schema(plan: PricingPlan) -> ProPlanItemSchema:
    """Convert a `PricingPlan` ORM model into a `ProPlanItemSchema`."""
    is_yearly = plan.billing_cycle == BillingCycle.YEARLY.value
    period_display = "/ năm" if is_yearly else "/ tháng"
    monthly_equivalent: Optional[str] = None
    badge: Optional[str] = None

    if is_yearly:
        monthly_eq_amount = round(plan.price_vnd / 12)
        monthly_equivalent = f"{_format_vnd(monthly_eq_amount)} / tháng"
        if plan.discount_percent > 0:
            badge = f"TIẾT KIỆM {plan.discount_percent}%"

    return ProPlanItemSchema(
        code=plan.code,
        name=plan.name,
        price_vnd=plan.price_vnd,
        original_price_vnd=plan.original_price_vnd or plan.price_vnd,
        discount_percent=plan.discount_percent,
        billing_cycle=plan.billing_cycle,
        duration_days=plan.duration_days,
        price_display=_format_vnd(plan.price_vnd),
        period_display=period_display,
        monthly_equivalent=monthly_equivalent,
        badge=badge,
    )


def _build_subscription_detail(sub: Subscription, now: Optional[datetime] = None) -> SubscriptionDetailSchema:
    """Convert a `Subscription` ORM model into a `SubscriptionDetailSchema`."""
    current_time = _ensure_utc(now or datetime.now(timezone.utc))
    started_at = _ensure_utc(sub.started_at)
    expires_at = _ensure_utc(sub.expires_at)

    remaining_seconds = (expires_at - current_time).total_seconds()
    days_remaining = max(0, math.ceil(remaining_seconds / 86400)) if remaining_seconds > 0 else 0

    plan = sub.plan
    return SubscriptionDetailSchema(
        id=sub.id,
        user_id=sub.user_id,
        plan_code=plan.code if plan else "pro_monthly",
        plan_name=plan.name if plan else "Gói Pro",
        billing_cycle=plan.billing_cycle if plan else BillingCycle.MONTHLY.value,
        status=sub.status,
        started_at=started_at,
        expires_at=expires_at,
        days_remaining=days_remaining,
        auto_renew=sub.auto_renew,
        cancelled_at=_ensure_utc(sub.cancelled_at) if sub.cancelled_at else None,
    )


class SubscriptionService:
    """Service managing pricing plans, checkout transactions, and user subscriptions."""

    @staticmethod
    def ensure_plans_seeded(db: Session) -> dict[str, PricingPlan]:
        """Ensure default pricing plans exist in the database and return them keyed by code."""
        plans = (
            db.query(PricingPlan)
            .filter(PricingPlan.is_active.is_(True))
            .all()
        )
        by_code = {p.code: p for p in plans}
        required_codes = ("pro_monthly", "pro_yearly", "ultra_monthly", "ultra_yearly")
        if any(code not in by_code for code in required_codes):
            seeded = seed_pricing_plans(db)
            by_code = {p.code: p for p in seeded if p.is_active}
        return by_code

    @staticmethod
    def get_pricing_catalog(db: Session) -> PricingCatalogResponse:
        """Return the complete Free, Pro, and Ultra pricing catalog for `GET /api/pricing/plans`."""
        plans_by_code = SubscriptionService.ensure_plans_seeded(db)
        monthly_plan = plans_by_code["pro_monthly"]
        yearly_plan = plans_by_code["pro_yearly"]
        ultra_monthly_plan = plans_by_code["ultra_monthly"]
        ultra_yearly_plan = plans_by_code["ultra_yearly"]

        free_tier = FreeTierPlanSchema(
            code="free",
            name="Miễn Phí",
            price_vnd=0,
            billing_cycle="forever",
            max_file_size_mb=settings.MAX_UPLOAD_SIZE_FREE_MB,
            max_ocr_pages=settings.MAX_PAGES_FREE,
            features=list(FREE_TIER_FEATURES),
        )

        shared_features = monthly_plan.features or list(PRO_SHARED_FEATURES)
        pro_tier = ProTierCatalogSchema(
            monthly=_build_plan_item_schema(monthly_plan),
            yearly=_build_plan_item_schema(yearly_plan),
            shared_features=shared_features,
        )

        ultra_shared_features = ultra_monthly_plan.features or list(ULTRA_SHARED_FEATURES)
        ultra_tier = ProTierCatalogSchema(
            monthly=_build_plan_item_schema(ultra_monthly_plan),
            yearly=_build_plan_item_schema(ultra_yearly_plan),
            shared_features=ultra_shared_features,
        )

        return PricingCatalogResponse(
            free_tier=free_tier,
            pro_tier=pro_tier,
            ultra_tier=ultra_tier,
        )

    @staticmethod
    def expire_overdue_subscriptions(db: Session, user_id: Optional[int] = None) -> int:
        """
        Scan active subscriptions whose `expires_at` has passed, transition them to
        `expired`, and downgrade the owning user from `pro` back to `free` (unless `admin`
        or covered by another active subscription).
        """
        now = datetime.now(timezone.utc)
        query = db.query(Subscription).filter(
            Subscription.status.in_([
                SubscriptionStatus.ACTIVE.value,
                SubscriptionStatus.GRACE_PERIOD.value,
            ])
        )
        if user_id is not None:
            query = query.filter(Subscription.user_id == user_id)

        candidates = query.all()
        expired_count = 0
        affected_user_ids: set[int] = set()

        for sub in candidates:
            if _ensure_utc(sub.expires_at) <= now:
                sub.status = SubscriptionStatus.EXPIRED.value
                sub.auto_renew = False
                sub.updated_at = now
                expired_count += 1
                affected_user_ids.add(sub.user_id)

        for uid in affected_user_ids:
            # Check if the user has any other non-expired active subscription
            remaining_active = (
                db.query(Subscription)
                .filter(
                    Subscription.user_id == uid,
                    Subscription.status == SubscriptionStatus.ACTIVE.value,
                )
                .all()
            )
            has_valid_sub = any(_ensure_utc(s.expires_at) > now for s in remaining_active)
            if not has_valid_sub:
                owner = db.query(User).filter(User.id == uid).first()
                if owner is not None and owner.role in (UserRole.PRO, UserRole.ULTRA):
                    owner.role = UserRole.FREE

        if expired_count > 0:
            db.commit()

        return expired_count

    @staticmethod
    def get_active_subscription_record(db: Session, user_id: int) -> Optional[Subscription]:
        """Return the latest active subscription for `user_id` after expiring any overdue ones."""
        SubscriptionService.expire_overdue_subscriptions(db, user_id=user_id)
        now = datetime.now(timezone.utc)
        active_subs = (
            db.query(Subscription)
            .filter(
                Subscription.user_id == user_id,
                Subscription.status == SubscriptionStatus.ACTIVE.value,
            )
            .order_by(Subscription.expires_at.desc(), Subscription.id.desc())
            .all()
        )
        for sub in active_subs:
            if _ensure_utc(sub.expires_at) > now:
                return sub
        return None

    @staticmethod
    def sync_user_role_from_subscription(
        db: Session,
        user: User,
        active_sub: Optional[Subscription] = None,
    ) -> Optional[Subscription]:
        """
        Ensure `user.role` is synchronized with their active subscription state:
        - Expires overdue subscriptions (which downgrades expired Pro/Ultra back to Free).
        - If the user has an active non-expired Ultra subscription while their persisted role
          is still Free or Pro (non-admin), elevates `user.role` to `UserRole.ULTRA`.
        - If the user has an active non-expired Pro subscription while their persisted role
          is still Free (non-admin), elevates `user.role` to `UserRole.PRO`.
        - Never alters `UserRole.ADMIN` or manually granted roles without subscription records.
        """
        if active_sub is None:
            active_sub = SubscriptionService.get_active_subscription_record(db, user.id)
        db.refresh(user)

        if active_sub is not None and active_sub.plan is not None:
            current_role = (
                user.role
                if isinstance(user.role, UserRole)
                else UserRole(str(user.role).strip().lower())
            )
            if current_role != UserRole.ADMIN:
                plan_code = (active_sub.plan.code or "").strip().lower()
                if plan_code.startswith("ultra") and current_role != UserRole.ULTRA:
                    user.role = UserRole.ULTRA
                    db.commit()
                    db.refresh(user)
                elif plan_code.startswith("pro") and current_role == UserRole.FREE:
                    user.role = UserRole.PRO
                    db.commit()
                    db.refresh(user)

        return active_sub

    @staticmethod
    def resolve_effective_roles_map(
        db: Session,
        users: list[User],
        now: Optional[datetime] = None,
    ) -> dict[int, UserRole]:
        """
        Read-only batch resolution of each user's effective subscription role tier.
        Mirrors `sync_user_role_from_subscription` semantics without mutating database state:
        - Preserves `UserRole.ADMIN` regardless of subscription records.
        - Elevates non-admin users with an active non-expired Ultra/Pro subscription when
          their persisted `users.role` lags behind their active subscription plan.
        - Downgrades non-admin Pro/Ultra users to `UserRole.FREE` when they only have
          overdue `active`/`grace_period` subscriptions and no remaining valid active plan.
        - Preserves persisted `users.role` when no subscription records exist.
        """
        if not users:
            return {}

        current_time = _ensure_utc(now or datetime.now(timezone.utc))
        user_ids = [u.id for u in users]

        subs = (
            db.query(Subscription)
            .options(joinedload(Subscription.plan))
            .filter(
                Subscription.user_id.in_(user_ids),
                Subscription.status.in_([
                    SubscriptionStatus.ACTIVE.value,
                    SubscriptionStatus.GRACE_PERIOD.value,
                ]),
            )
            .order_by(Subscription.expires_at.desc(), Subscription.id.desc())
            .all()
        )

        subs_by_user: dict[int, list[Subscription]] = {}
        for sub in subs:
            subs_by_user.setdefault(sub.user_id, []).append(sub)

        resolved: dict[int, UserRole] = {}
        for user in users:
            base_role = (
                user.role
                if isinstance(user.role, UserRole)
                else UserRole(str(user.role).strip().lower())
            )
            if base_role == UserRole.ADMIN:
                resolved[user.id] = UserRole.ADMIN
                continue

            user_subs = subs_by_user.get(user.id, [])
            active_sub: Optional[Subscription] = None
            has_overdue_sub = False
            for sub in user_subs:
                expires_at_utc = _ensure_utc(sub.expires_at)
                if expires_at_utc <= current_time:
                    has_overdue_sub = True
                elif sub.status == SubscriptionStatus.ACTIVE.value and active_sub is None:
                    active_sub = sub

            if active_sub is not None and active_sub.plan is not None:
                plan_code = (active_sub.plan.code or "").strip().lower()
                if plan_code.startswith("ultra"):
                    resolved[user.id] = UserRole.ULTRA
                elif plan_code.startswith("pro") and base_role == UserRole.FREE:
                    resolved[user.id] = UserRole.PRO
                else:
                    resolved[user.id] = base_role
            elif active_sub is None and has_overdue_sub and base_role in (UserRole.PRO, UserRole.ULTRA):
                resolved[user.id] = UserRole.FREE
            else:
                resolved[user.id] = base_role

        return resolved

    @staticmethod
    def resolve_effective_user_role(
        db: Session,
        user: Optional[User],
        now: Optional[datetime] = None,
    ) -> Optional[UserRole]:
        """Resolve a single user's effective subscription role tier (or None if guest)."""
        if user is None:
            return None
        resolved_map = SubscriptionService.resolve_effective_roles_map(db=db, users=[user], now=now)
        return resolved_map.get(user.id, user.role)

    @staticmethod
    def get_user_subscription(db: Session, user: User) -> MySubscriptionResponse:
        """Retrieve current role, quota limits, and active subscription for `user`."""
        active_sub = SubscriptionService.sync_user_role_from_subscription(db, user)

        role_val = user.role.value if isinstance(user.role, UserRole) else str(user.role).strip().lower()
        is_ultra = role_val in (UserRole.ULTRA.value, UserRole.ADMIN.value)
        is_pro = role_val in (UserRole.PRO.value, UserRole.ULTRA.value, UserRole.ADMIN.value)

        if is_ultra:
            plan_file_mb = active_sub.plan.max_file_size_mb if (active_sub and active_sub.plan) else 0
            plan_pages = active_sub.plan.max_ocr_pages if (active_sub and active_sub.plan) else 0
            max_file_mb = max(plan_file_mb, settings.MAX_UPLOAD_SIZE_ULTRA_MB)
            max_pages = max(plan_pages, settings.MAX_PAGES_ULTRA)
        elif is_pro:
            plan_file_mb = active_sub.plan.max_file_size_mb if (active_sub and active_sub.plan) else 0
            plan_pages = active_sub.plan.max_ocr_pages if (active_sub and active_sub.plan) else 0
            max_file_mb = max(plan_file_mb, settings.MAX_UPLOAD_SIZE_PRO_MB)
            max_pages = max(plan_pages, settings.MAX_PAGES_PRO)
        else:
            max_file_mb = settings.MAX_UPLOAD_SIZE_FREE_MB
            max_pages = settings.MAX_PAGES_FREE

        return MySubscriptionResponse(
            current_role=role_val,
            is_pro=is_pro,
            is_ultra=is_ultra,
            max_file_size_mb=max_file_mb,
            max_ocr_pages=max_pages,
            active_subscription=_build_subscription_detail(active_sub) if active_sub else None,
        )

    @staticmethod
    def _generate_unique_transaction_code(db: Session, user_id: int) -> tuple[str, str]:
        """Generate a unique transaction code and bank transfer memo."""
        for _ in range(10):
            rand_digits = f"{secrets.randbelow(90000) + 10000}"
            suffix = secrets.token_hex(1).upper()
            tx_code = f"SUB-{user_id}-{rand_digits}-{suffix}"
            transfer_note = f"SUB {user_id} {rand_digits} {suffix}"
            exists = (
                db.query(PaymentTransaction)
                .filter(PaymentTransaction.transaction_code == tx_code)
                .first()
            )
            if exists is None:
                return tx_code, transfer_note
        raise BadRequestException(
            message="Không thể khởi tạo mã giao dịch duy nhất. Vui lòng thử lại.",
            error_code="TRANSACTION_CODE_GENERATION_FAILED",
        )

    @staticmethod
    def _build_vietqr_url(amount_vnd: int, transfer_note: str) -> str:
        """Construct a Napas247 VietQR dynamic image URL."""
        bank_id = quote(settings.VIETQR_BANK_ID.strip())
        account_no = quote(settings.VIETQR_ACCOUNT_NUMBER.strip())
        encoded_info = quote(transfer_note)
        encoded_name = quote(settings.VIETQR_ACCOUNT_NAME.strip())
        return (
            f"https://img.vietqr.io/image/{bank_id}-{account_no}-qr_only.png"
            f"?amount={amount_vnd}&addInfo={encoded_info}&accountName={encoded_name}"
        )

    @staticmethod
    def _resolve_active_plan(db: Session, plan_code: str) -> PricingPlan:
        """Resolve and validate an active PricingPlan by code."""
        normalized_code = (plan_code or "").strip().lower()
        plans_by_code = SubscriptionService.ensure_plans_seeded(db)
        plan = plans_by_code.get(normalized_code)
        if plan is None or not plan.is_active:
            raise BadRequestException(
                message=(
                    f"Mã gói dịch vụ '{plan_code}' không hợp lệ. Chỉ hỗ trợ "
                    "'pro_monthly', 'pro_yearly', 'ultra_monthly' hoặc 'ultra_yearly'."
                ),
                error_code="INVALID_PLAN_CODE",
                details={"plan_code": plan_code, "allowed_plans": list(plans_by_code.keys())},
            )
        return plan

    @staticmethod
    def evaluate_promo_code(
        db: Session,
        user: User,
        plan: PricingPlan,
        raw_code: str,
    ) -> tuple[PromoCode, int, int, int]:
        """
        Validate a promotional code for `(user, plan)` and calculate server-side amounts.

        Returns `(promo, original_amount_vnd, discount_amount_vnd, final_amount_vnd)`.
        """
        normalized_code = (raw_code or "").strip().upper()
        if not normalized_code:
            raise BadRequestException(
                message="Vui lòng nhập mã giảm giá hợp lệ.",
                error_code="PROMO_CODE_EMPTY",
            )

        promo = (
            db.query(PromoCode)
            .filter(func.upper(PromoCode.code) == normalized_code)
            .first()
        )
        if promo is None:
            raise BadRequestException(
                message=f"Mã giảm giá '{normalized_code}' không tồn tại hoặc không hợp lệ.",
                error_code="PROMO_CODE_NOT_FOUND",
                details={"promo_code": normalized_code},
            )

        now_utc = datetime.now(timezone.utc)
        if not promo.is_active:
            raise BadRequestException(
                message=f"Mã giảm giá '{promo.code}' hiện đang tạm ngưng hoạt động.",
                error_code="PROMO_CODE_DISABLED",
                details={"promo_code": promo.code},
            )

        starts_utc = PromoCode._ensure_utc(promo.starts_at)
        if starts_utc is not None and now_utc < starts_utc:
            raise BadRequestException(
                message=f"Mã giảm giá '{promo.code}' chưa đến thời gian áp dụng.",
                error_code="PROMO_CODE_NOT_STARTED",
                details={"promo_code": promo.code},
            )

        expires_utc = PromoCode._ensure_utc(promo.expires_at)
        if expires_utc is not None and now_utc > expires_utc:
            raise BadRequestException(
                message=f"Mã giảm giá '{promo.code}' đã hết hạn sử dụng.",
                error_code="PROMO_CODE_EXPIRED",
                details={"promo_code": promo.code},
            )

        if not promo.applies_to_plan(plan.code):
            raise BadRequestException(
                message=f"Mã giảm giá '{promo.code}' không áp dụng cho {plan.name}.",
                error_code="PROMO_CODE_PLAN_MISMATCH",
                details={"promo_code": promo.code, "plan_code": plan.code, "applicable_plan": promo.applicable_plan},
            )

        if promo.max_uses is not None and int(promo.used_count or 0) >= int(promo.max_uses):
            raise BadRequestException(
                message=f"Mã giảm giá '{promo.code}' đã hết lượt sử dụng.",
                error_code="PROMO_CODE_EXHAUSTED",
                details={"promo_code": promo.code},
            )

        user_completed_uses = int(
            db.query(func.count(PaymentTransaction.id))
            .filter(
                PaymentTransaction.user_id == user.id,
                PaymentTransaction.promo_code_id == promo.id,
                PaymentTransaction.payment_status == PaymentStatus.COMPLETED.value,
            )
            .scalar()
            or 0
        )
        if user_completed_uses >= int(promo.per_user_limit or 1):
            raise BadRequestException(
                message=f"Bạn đã sử dụng hết số lượt cho phép của mã giảm giá '{promo.code}'.",
                error_code="PROMO_CODE_USER_LIMIT_REACHED",
                details={"promo_code": promo.code, "per_user_limit": int(promo.per_user_limit or 1)},
            )

        original_amount_vnd = int(plan.price_vnd)
        if promo.discount_type == PromoDiscountType.PERCENT.value:
            raw_discount = (original_amount_vnd * int(promo.discount_value)) // 100
            if promo.max_discount_vnd is not None:
                raw_discount = min(raw_discount, int(promo.max_discount_vnd))
        else:
            raw_discount = int(promo.discount_value)

        discount_amount_vnd = max(0, min(raw_discount, original_amount_vnd))
        final_amount_vnd = max(0, original_amount_vnd - discount_amount_vnd)
        return promo, original_amount_vnd, discount_amount_vnd, final_amount_vnd

    @staticmethod
    def validate_promo_code(
        db: Session,
        user: User,
        plan_code: str,
        promo_code: str,
    ) -> PromoCodeValidateResponse:
        """Validate a promo code against a selected plan and return price breakdown."""
        plan = SubscriptionService._resolve_active_plan(db, plan_code)
        promo, original_vnd, discount_vnd, final_vnd = SubscriptionService.evaluate_promo_code(
            db=db,
            user=user,
            plan=plan,
            raw_code=promo_code,
        )
        return PromoCodeValidateResponse(
            promo_code=promo.code,
            description=promo.description,
            plan_code=plan.code,
            plan_name=plan.name,
            discount_type=promo.discount_type,
            discount_value=int(promo.discount_value),
            max_discount_vnd=promo.max_discount_vnd,
            original_amount_vnd=original_vnd,
            original_amount_display=_format_vnd(original_vnd, suffix=" VNĐ"),
            discount_amount_vnd=discount_vnd,
            discount_amount_display=_format_vnd(discount_vnd, suffix=" VNĐ"),
            final_amount_vnd=final_vnd,
            final_amount_display=_format_vnd(final_vnd, suffix=" VNĐ"),
        )

    @staticmethod
    def create_subscription_transaction(
        db: Session,
        user: User,
        plan_code: str,
        payment_method: str = PaymentMethod.VIETQR.value,
        promo_code: Optional[str] = None,
    ) -> SubscribeResponse:
        """
        Validate the requested plan and optional promo code, generate a pending
        `PaymentTransaction` with a dynamic Napas247 VietQR URL, and return the checkout payload.
        """
        plan = SubscriptionService._resolve_active_plan(db, plan_code)

        normalized_method = (payment_method or PaymentMethod.VIETQR.value).strip().lower()
        valid_methods = {m.value for m in PaymentMethod}
        if normalized_method not in valid_methods:
            raise BadRequestException(
                message=f"Phương thức thanh toán '{payment_method}' không được hỗ trợ.",
                error_code="INVALID_PAYMENT_METHOD",
                details={"payment_method": payment_method, "allowed_methods": sorted(valid_methods)},
            )

        applied_promo: Optional[PromoCode] = None
        original_amount_vnd = int(plan.price_vnd)
        discount_amount_vnd = 0
        final_amount_vnd = original_amount_vnd

        if promo_code and promo_code.strip():
            applied_promo, original_amount_vnd, discount_amount_vnd, final_amount_vnd = (
                SubscriptionService.evaluate_promo_code(
                    db=db,
                    user=user,
                    plan=plan,
                    raw_code=promo_code,
                )
            )

        tx_code, transfer_note = SubscriptionService._generate_unique_transaction_code(db, user.id)
        qr_url = SubscriptionService._build_vietqr_url(final_amount_vnd, transfer_note)

        transaction = PaymentTransaction(
            transaction_code=tx_code,
            user_id=user.id,
            plan_id=plan.id,
            subscription_id=None,
            promo_code_id=applied_promo.id if applied_promo else None,
            promo_code_snapshot=applied_promo.code if applied_promo else None,
            original_amount_vnd=original_amount_vnd,
            discount_amount_vnd=discount_amount_vnd,
            amount_vnd=final_amount_vnd,
            payment_method=normalized_method,
            payment_status=PaymentStatus.PENDING.value,
            qr_code_url=qr_url,
            payment_note=transfer_note,
            paid_at=None,
        )
        db.add(transaction)
        db.commit()
        db.refresh(transaction)

        return SubscribeResponse(
            transaction_code=transaction.transaction_code,
            plan_code=plan.code,
            plan_name=plan.name,
            duration_days=plan.duration_days,
            amount_vnd=transaction.amount_vnd,
            amount_display=_format_vnd(transaction.amount_vnd, suffix=" VNĐ"),
            original_amount_vnd=original_amount_vnd,
            original_amount_display=_format_vnd(original_amount_vnd, suffix=" VNĐ"),
            discount_amount_vnd=discount_amount_vnd,
            discount_amount_display=(
                _format_vnd(discount_amount_vnd, suffix=" VNĐ") if discount_amount_vnd > 0 else None
            ),
            promo_code=transaction.promo_code_snapshot,
            payment_method=transaction.payment_method,
            payment_status=transaction.payment_status,
            qr_code_url=qr_url,
            bank_info=BankInfoSchema(
                bank_name=settings.VIETQR_BANK_NAME,
                account_number=settings.VIETQR_ACCOUNT_NUMBER,
                account_name=settings.VIETQR_ACCOUNT_NAME,
                transfer_note=transfer_note,
            ),
            expires_in_seconds=settings.TRANSACTION_EXPIRE_SECONDS,
        )

    @staticmethod
    def _build_transaction_status_response(
        db: Session,
        tx: PaymentTransaction,
    ) -> TransactionStatusResponse:
        """Build a standardized `TransactionStatusResponse` from a `PaymentTransaction`."""
        owner = db.query(User).filter(User.id == tx.user_id).first()
        role_val = (
            owner.role.value
            if (owner is not None and isinstance(owner.role, UserRole))
            else (str(owner.role).lower() if owner is not None else UserRole.FREE.value)
        )
        plan = tx.plan
        sub = tx.subscription
        return TransactionStatusResponse(
            transaction_code=tx.transaction_code,
            plan_code=plan.code if plan else "pro_monthly",
            plan_name=plan.name if plan else "Gói Pro",
            amount_vnd=tx.amount_vnd,
            payment_method=tx.payment_method,
            payment_status=tx.payment_status,
            paid_at=_ensure_utc(tx.paid_at) if tx.paid_at else None,
            user_role=role_val,
            subscription=_build_subscription_detail(sub) if sub else None,
        )

    @staticmethod
    def get_transaction_status(
        db: Session,
        transaction_code: str,
        current_user: User,
    ) -> TransactionStatusResponse:
        """
        Retrieve the status of a payment transaction.
        Enforces ownership so users cannot inspect another user's transaction
        (administrators are allowed to inspect any transaction).
        """
        code = (transaction_code or "").strip()
        tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.transaction_code == code)
            .first()
        )
        if tx is None:
            raise NotFoundException(
                message=f"Không tìm thấy giao dịch với mã '{code}'.",
                details={"transaction_code": code},
            )

        user_role = (
            current_user.role
            if isinstance(current_user.role, UserRole)
            else UserRole(str(current_user.role).lower())
        )
        if tx.user_id != current_user.id and user_role != UserRole.ADMIN:
            raise ForbiddenException(
                message="Bạn không có quyền truy cập giao dịch của người dùng khác.",
                error_code="TRANSACTION_FORBIDDEN",
            )

        return SubscriptionService._build_transaction_status_response(db, tx)

    # ── User Billing Transaction History & Electronic Invoices ───────────

    @staticmethod
    def get_user_billing_history(
        db: Session,
        user_id: int,
        status_filter: Optional[str] = None,
        page: int = 1,
        page_size: int = 10,
    ) -> BillingHistoryResponse:
        """
        Retrieve paginated billing transaction history for a specific user.
        Supports status filtering and orders records chronologically descending.
        """
        safe_page = max(1, page)
        safe_page_size = max(1, min(page_size, 100))

        query = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.user_id == user_id)
        )

        if status_filter and status_filter.strip().lower() != "all":
            normalized_status = status_filter.strip().lower()
            query = query.filter(PaymentTransaction.payment_status == normalized_status)

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / safe_page_size)) if total_count > 0 else 1

        transactions = (
            query.order_by(
                PaymentTransaction.created_at.desc(),
                PaymentTransaction.id.desc(),
            )
            .offset((safe_page - 1) * safe_page_size)
            .limit(safe_page_size)
            .all()
        )

        items: list[BillingTransactionItemSchema] = []
        for tx in transactions:
            plan = tx.plan or db.query(PricingPlan).filter(PricingPlan.id == tx.plan_id).first()
            invoice_num = f"INV-{tx.transaction_code}"
            orig_amt = tx.original_amount_vnd if tx.original_amount_vnd is not None else tx.amount_vnd
            disc_amt = int(tx.discount_amount_vnd or 0)
            items.append(
                BillingTransactionItemSchema(
                    id=tx.id,
                    transaction_code=tx.transaction_code,
                    invoice_number=invoice_num,
                    plan_code=plan.code if plan else "pro_monthly",
                    plan_name=plan.name if plan else "Gói Pro",
                    billing_cycle=plan.billing_cycle if plan else BillingCycle.MONTHLY.value,
                    amount_vnd=tx.amount_vnd,
                    amount_display=_format_vnd(tx.amount_vnd, suffix=" VNĐ"),
                    original_amount_vnd=orig_amt,
                    original_amount_display=_format_vnd(orig_amt, suffix=" VNĐ"),
                    discount_amount_vnd=disc_amt,
                    discount_amount_display=_format_vnd(disc_amt, suffix=" VNĐ") if disc_amt > 0 else None,
                    promo_code=tx.promo_code_snapshot,
                    payment_method=tx.payment_method,
                    payment_status=tx.payment_status,
                    payment_note=tx.payment_note,
                    paid_at=_ensure_utc(tx.paid_at) if tx.paid_at else None,
                    created_at=_ensure_utc(tx.created_at),
                )
            )

        return BillingHistoryResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            page_size=safe_page_size,
            total_pages=total_pages,
        )

    @staticmethod
    def get_user_invoice_detail(
        db: Session,
        user: User,
        transaction_code: str,
    ) -> BillingInvoiceDetailSchema:
        """
        Retrieve detailed electronic invoice receipt for a specific payment transaction.
        Enforces ownership authorization (owner or administrator).
        """
        code = (transaction_code or "").strip()
        tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.transaction_code == code)
            .first()
        )
        if tx is None:
            raise NotFoundException(
                message=f"Không tìm thấy hóa đơn cho giao dịch '{code}'.",
                details={"transaction_code": code},
            )

        user_role = (
            user.role
            if isinstance(user.role, UserRole)
            else UserRole(str(user.role).lower())
        )
        if tx.user_id != user.id and user_role != UserRole.ADMIN:
            raise ForbiddenException(
                message="Bạn không có quyền truy cập hóa đơn của người dùng khác.",
                error_code="INVOICE_FORBIDDEN",
            )

        plan = tx.plan or db.query(PricingPlan).filter(PricingPlan.id == tx.plan_id).first()
        purchaser = tx.user or db.query(User).filter(User.id == tx.user_id).first() or user
        invoice_num = f"INV-{tx.transaction_code}"

        orig_amt = tx.original_amount_vnd if tx.original_amount_vnd is not None else tx.amount_vnd
        disc_amt = int(tx.discount_amount_vnd or 0)

        return BillingInvoiceDetailSchema(
            buyer_name=purchaser.full_name or purchaser.email.split("@")[0],
            buyer_email=purchaser.email,
            invoice_number=invoice_num,
            transaction_code=tx.transaction_code,
            issued_at=_ensure_utc(tx.created_at),
            paid_at=_ensure_utc(tx.paid_at) if tx.paid_at else None,
            plan_code=plan.code if plan else "pro_monthly",
            plan_name=plan.name if plan else "Gói Pro",
            billing_cycle=plan.billing_cycle if plan else BillingCycle.MONTHLY.value,
            duration_days=plan.duration_days if plan else 30,
            payment_method=tx.payment_method,
            payment_status=tx.payment_status,
            amount_vnd=tx.amount_vnd,
            amount_display=_format_vnd(tx.amount_vnd, suffix=" VNĐ"),
            original_amount_vnd=orig_amt,
            original_amount_display=_format_vnd(orig_amt, suffix=" VNĐ"),
            discount_amount_vnd=disc_amt,
            discount_amount_display=_format_vnd(disc_amt, suffix=" VNĐ") if disc_amt > 0 else None,
            promo_code=tx.promo_code_snapshot,
            tax_rate_percent=0,
            tax_amount_vnd=0,
            total_amount_vnd=tx.amount_vnd,
            total_amount_display=_format_vnd(tx.amount_vnd, suffix=" VNĐ"),
            payment_note=tx.payment_note,
            qr_code_url=tx.qr_code_url,
        )

    @staticmethod
    def confirm_transaction_payment(
        db: Session,
        transaction_code: str,
        acting_user: Optional[User] = None,
        override_payment_method: Optional[str] = None,
    ) -> TransactionStatusResponse:
        """
        Confirm payment for `transaction_code` idempotently:
        - If `acting_user` is provided, verifies transaction ownership (or admin).
        - If transaction is already `completed`, returns existing state without double-extending.
        - If transaction is `failed` or `expired`, raises `BadRequestException`.
        - Otherwise marks transaction `completed`, creates or extends the user's active
          `Subscription` by `plan.duration_days` (30 or 365 days), and upgrades `user.role`
          to `UserRole.PRO` (preserving `UserRole.ADMIN` if admin).
        """
        code = (transaction_code or "").strip()
        tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.transaction_code == code)
            .first()
        )
        if tx is None:
            raise NotFoundException(
                message=f"Không tìm thấy giao dịch với mã '{code}'.",
                details={"transaction_code": code},
            )

        if acting_user is not None:
            acting_role = (
                acting_user.role
                if isinstance(acting_user.role, UserRole)
                else UserRole(str(acting_user.role).lower())
            )
            if tx.user_id != acting_user.id and acting_role != UserRole.ADMIN:
                raise ForbiddenException(
                    message="Bạn không có quyền thanh toán hoặc xác nhận giao dịch của người dùng khác.",
                    error_code="TRANSACTION_FORBIDDEN",
                )

        # Idempotency guard: if already completed, return immediately without adding extra days
        if tx.payment_status == PaymentStatus.COMPLETED.value:
            return SubscriptionService._build_transaction_status_response(db, tx)

        if tx.payment_status in (PaymentStatus.FAILED.value, PaymentStatus.EXPIRED.value):
            raise BadRequestException(
                message=f"Giao dịch '{code}' đã ở trạng thái '{tx.payment_status}' và không thể xác nhận thanh toán.",
                error_code="INVALID_TRANSACTION_STATE",
                details={"transaction_code": code, "payment_status": tx.payment_status},
            )

        owner = db.query(User).filter(User.id == tx.user_id).first()
        if owner is None:
            raise NotFoundException(
                message="Không tìm thấy người dùng sở hữu giao dịch này.",
                details={"user_id": tx.user_id},
            )

        plan = db.query(PricingPlan).filter(PricingPlan.id == tx.plan_id).first()
        if plan is None:
            raise NotFoundException(
                message="Không tìm thấy gói cước tương ứng với giao dịch này.",
                details={"plan_id": tx.plan_id},
            )

        now = datetime.now(timezone.utc)
        existing_sub = SubscriptionService.get_active_subscription_record(db, owner.id)

        if existing_sub is not None and _ensure_utc(existing_sub.expires_at) > now:
            # Extend existing active subscription from its current expiration timestamp
            base_expiry = _ensure_utc(existing_sub.expires_at)
            existing_sub.plan_id = plan.id
            existing_sub.expires_at = base_expiry + timedelta(days=plan.duration_days)
            existing_sub.status = SubscriptionStatus.ACTIVE.value
            existing_sub.auto_renew = True
            existing_sub.cancelled_at = None
            existing_sub.updated_at = now
            target_sub = existing_sub
        else:
            target_sub = Subscription(
                user_id=owner.id,
                plan_id=plan.id,
                status=SubscriptionStatus.ACTIVE.value,
                started_at=now,
                expires_at=now + timedelta(days=plan.duration_days),
                auto_renew=True,
                cancelled_at=None,
                created_at=now,
                updated_at=now,
            )
            db.add(target_sub)
            db.flush()

        # Upgrade user role to PRO or ULTRA according to plan unless they are already ADMIN
        owner_role = (
            owner.role
            if isinstance(owner.role, UserRole)
            else UserRole(str(owner.role).lower())
        )
        if owner_role != UserRole.ADMIN:
            plan_code_lower = (plan.code or "").lower()
            if plan_code_lower.startswith("ultra"):
                owner.role = UserRole.ULTRA
            else:
                owner.role = UserRole.PRO

        tx.subscription_id = target_sub.id
        tx.payment_status = PaymentStatus.COMPLETED.value
        tx.paid_at = now
        if override_payment_method:
            tx.payment_method = override_payment_method

        # Atomically increment promo redemption count once on successful payment settlement
        if tx.promo_code_id is not None:
            db.query(PromoCode).filter(PromoCode.id == tx.promo_code_id).update(
                {
                    PromoCode.used_count: PromoCode.used_count + 1,
                    PromoCode.updated_at: now,
                },
                synchronize_session=False,
            )

        db.commit()
        db.refresh(target_sub)
        db.refresh(tx)
        db.refresh(owner)

        return SubscriptionService._build_transaction_status_response(db, tx)

    @staticmethod
    def process_payment_webhook(
        db: Session,
        payload: PaymentWebhookRequest,
    ) -> TransactionStatusResponse:
        """
        Process an incoming bank/payment gateway webhook.
        Matches transaction by `transaction_code` or by searching `content` for a matching
        `transaction_code` / `payment_note`, validates the transfer amount, and confirms payment.
        """
        tx: Optional[PaymentTransaction] = None

        if payload.transaction_code and payload.transaction_code.strip():
            code = payload.transaction_code.strip()
            tx = (
                db.query(PaymentTransaction)
                .filter(PaymentTransaction.transaction_code == code)
                .first()
            )

        if tx is None and payload.content and payload.content.strip():
            raw_content = payload.content.strip().upper()
            pending_Or_completed = db.query(PaymentTransaction).order_by(PaymentTransaction.id.desc()).all()
            for candidate in pending_Or_completed:
                code_upper = candidate.transaction_code.upper()
                note_upper = (candidate.payment_note or "").upper()
                if code_upper in raw_content or (note_upper and note_upper in raw_content):
                    tx = candidate
                    break

        if tx is None:
            raise NotFoundException(
                message="Không tìm thấy giao dịch khớp với dữ liệu webhook.",
                details={
                    "transaction_code": payload.transaction_code,
                    "content": payload.content,
                },
            )

        status_norm = (payload.status or "").strip().lower()

        # 1. Trạng thái thất bại / hủy bỏ từ cổng thanh toán
        if status_norm in (PaymentStatus.FAILED.value, "cancelled", "rejected", "error"):
            if tx.payment_status == PaymentStatus.PENDING.value:
                tx.payment_status = PaymentStatus.FAILED.value
                now = datetime.now(timezone.utc)
                tx.updated_at = now
                db.commit()
                db.refresh(tx)
            return SubscriptionService._build_transaction_status_response(db, tx)

        # 2. Trạng thái chờ xử lý (pending / processing / waiting) - không kích hoạt gói Pro
        if status_norm in (PaymentStatus.PENDING.value, "processing", "waiting"):
            logger.info(
                f"[Webhook] Transaction {tx.transaction_code} received intermediate status '{payload.status}'. "
                f"Subscription is not activated until payment is completed."
            )
            return SubscriptionService._build_transaction_status_response(db, tx)

        # 3. Trạng thái không hợp lệ
        if status_norm not in (PaymentStatus.COMPLETED.value, "success", "paid"):
            raise BadRequestException(
                message=f"Trạng thái thanh toán '{payload.status}' không hợp lệ hoặc chưa hoàn tất.",
                error_code="INVALID_PAYMENT_STATUS",
                details={"received_status": payload.status},
            )

        # 4. Khi hoàn tất (completed): BẮT BUỘC phải có số tiền chuyển khoản hợp lệ
        if payload.transfer_amount is None or payload.transfer_amount <= 0:
            raise BadRequestException(
                message="Dữ liệu webhook không hợp lệ: bắt buộc phải có số tiền chuyển khoản (transfer_amount).",
                error_code="MISSING_TRANSFER_AMOUNT",
                details={
                    "expected_amount_vnd": tx.amount_vnd,
                    "received_amount_vnd": payload.transfer_amount,
                },
            )

        # 5. BẮT BUỘC số tiền chuyển khoản phải đủ
        if payload.transfer_amount < tx.amount_vnd:
            raise BadRequestException(
                message=(
                    f"Số tiền chuyển khoản ({payload.transfer_amount} VNĐ) "
                    f"nhỏ hơn mệnh giá gói ({tx.amount_vnd} VNĐ)."
                ),
                error_code="INSUFFICIENT_PAYMENT_AMOUNT",
                details={
                    "expected_amount_vnd": tx.amount_vnd,
                    "received_amount_vnd": payload.transfer_amount,
                },
            )

        return SubscriptionService.confirm_transaction_payment(
            db=db,
            transaction_code=tx.transaction_code,
            acting_user=None,
        )

    @staticmethod
    def cancel_subscription(db: Session, user: User) -> SubscriptionDetailSchema:
        """
        Disable automatic renewal on the user's active subscription and record `cancelled_at`.
        The user retains Pro benefits until `expires_at`.
        """
        active_sub = SubscriptionService.get_active_subscription_record(db, user.id)
        if active_sub is None:
            raise NotFoundException(
                message="Bạn hiện không có gói dịch vụ Pro nào đang hoạt động để hủy gia hạn.",
                details={"user_id": user.id},
            )

        now = datetime.now(timezone.utc)
        active_sub.auto_renew = False
        active_sub.cancelled_at = now
        active_sub.updated_at = now
        db.commit()
        db.refresh(active_sub)

        return _build_subscription_detail(active_sub, now=now)

