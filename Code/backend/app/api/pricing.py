"""
Pricing Plans & Subscription API Endpoints
------------------------------------------
Exposes RESTful endpoints for browsing pricing tiers, initiating VietQR checkout,
polling transaction status, simulating dev payments, receiving bank webhooks,
and managing user subscriptions:
- GET  /api/pricing/plans                     : Public pricing catalog (Free vs Pro 39k/350k)
- GET  /api/pricing/my-subscription           : Current user's role, quotas, and active subscription
- POST /api/pricing/subscribe                 : Create pending transaction & generate Napas247 VietQR
- GET  /api/pricing/transactions/{code}/status: Poll transaction status (owner or admin)
- POST /api/pricing/transactions/{code}/simulate: Dev/test endpoint to simulate immediate payment
- POST /api/pricing/webhook                   : Payment gateway webhook receiver (secret header protected)
- POST /api/pricing/cancel                    : Cancel automatic renewal on active subscription
- GET  /api/pricing/billing/history           : Paginated user billing transactions with status filtering
- GET  /api/pricing/billing/invoices/{code}   : Electronic invoice receipt details with ownership check
"""

import secrets
from typing import Optional

from fastapi import APIRouter, Depends, Header, Path, Query, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, get_db
from app.core.exceptions import ForbiddenException, UnauthorizedException
from app.core.logger import logger
from app.core.rate_limiter import RateLimiter
from app.models.subscription import PaymentMethod
from app.models.user import User, UserRole
from app.schemas.common import ApiResponse
from app.schemas.pricing import (
    BillingHistoryResponse,
    BillingInvoiceDetailSchema,
    MySubscriptionResponse,
    PaymentWebhookRequest,
    PricingCatalogResponse,
    PromoCodeValidateRequest,
    PromoCodeValidateResponse,
    SubscribeRequest,
    SubscribeResponse,
    SubscriptionDetailSchema,
    TransactionStatusResponse,
)
from app.services.subscription_service import SubscriptionService

router = APIRouter(
    prefix="/api/pricing",
    tags=["Pricing & Subscriptions"],
)


@router.get("/plans", response_model=ApiResponse[PricingCatalogResponse])
async def get_pricing_plans(
    db: Session = Depends(get_db),
):
    """
    Retrieve the complete catalog of active pricing plans (Free tier and Pro Monthly/Yearly tiers).
    Publicly accessible without authentication.
    """
    catalog = SubscriptionService.get_pricing_catalog(db=db)
    return ApiResponse(
        data=catalog,
        message="Lấy danh sách bảng giá dịch vụ thành công.",
    )


@router.get("/my-subscription", response_model=ApiResponse[MySubscriptionResponse])
async def get_my_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve the authenticated user's current role, quota limits, and active subscription details.
    Automatically expires overdue subscriptions before returning.
    """
    result = SubscriptionService.get_user_subscription(db=db, user=current_user)
    return ApiResponse(
        data=result,
        message="Lấy thông tin gói dịch vụ hiện tại thành công.",
    )


@router.post(
    "/promo-codes/validate",
    response_model=ApiResponse[PromoCodeValidateResponse],
)
async def validate_promo_code(
    body: PromoCodeValidateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Validate a promotional discount code against the selected pricing plan and
    return the server-calculated price breakdown before generating VietQR.
    """
    logger.info(
        f"[Pricing] User {current_user.email} validating promo_code={body.promo_code!r} "
        f"for plan={body.plan_code}."
    )
    breakdown = SubscriptionService.validate_promo_code(
        db=db,
        user=current_user,
        plan_code=body.plan_code,
        promo_code=body.promo_code,
    )
    return ApiResponse(
        data=breakdown,
        message=f"Áp dụng mã giảm giá '{breakdown.promo_code}' thành công.",
    )


@router.post(
    "/subscribe",
    response_model=ApiResponse[SubscribeResponse],
    status_code=status.HTTP_201_CREATED,
)
async def subscribe_to_plan(
    body: SubscribeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Initiate a subscription upgrade order for Pro / Ultra plans (with optional promo code)
    and generate a dynamic Napas247 VietQR payment payload.
    """
    logger.info(
        f"[Pricing] User {current_user.email} initiating subscription for plan={body.plan_code} "
        f"via method={body.payment_method} promo={body.promo_code!r}."
    )
    checkout = SubscriptionService.create_subscription_transaction(
        db=db,
        user=current_user,
        plan_code=body.plan_code,
        payment_method=body.payment_method,
        promo_code=body.promo_code,
    )
    return ApiResponse(
        data=checkout,
        message=f"Khởi tạo đơn hàng nâng cấp {checkout.plan_name} và mã VietQR thành công.",
    )


@router.get(
    "/transactions/{code}/status",
    response_model=ApiResponse[TransactionStatusResponse],
)
async def check_transaction_status(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Poll the current status of a subscription payment transaction.
    Restricted to the user who created the transaction (or an administrator).
    """
    tx_status = SubscriptionService.get_transaction_status(
        db=db,
        transaction_code=code,
        current_user=current_user,
    )
    return ApiResponse(
        data=tx_status,
        message="Kiểm tra trạng thái giao dịch thành công.",
    )


@router.post(
    "/transactions/{code}/simulate",
    response_model=ApiResponse[TransactionStatusResponse],
)
async def simulate_transaction_payment(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Simulate an immediate successful bank transfer for the specified transaction code
    (intended for local/dev testing and interactive demo verification).
    Protected: Disabled in production environment unless caller has ADMIN privileges.
    """
    is_dev = settings.APP_ENV.lower() == "development" and settings.DEBUG
    if not is_dev and current_user.role != UserRole.ADMIN:
        logger.warning(
            f"[Pricing Security] User {current_user.email} (role={current_user.role}) "
            f"attempted to call /simulate on production environment."
        )
        raise ForbiddenException(
            message="Tính năng giả lập thanh toán chỉ khả dụng trong môi trường phát triển (Development) hoặc dành cho Quản trị viên.",
            error_code="FEATURE_DISABLED_IN_PRODUCTION",
        )

    logger.info(
        f"[Pricing] User {current_user.email} simulating payment completion for transaction={code}."
    )
    result = SubscriptionService.confirm_transaction_payment(
        db=db,
        transaction_code=code,
        acting_user=current_user,
        override_payment_method=PaymentMethod.TEST_SIMULATOR.value,
    )
    return ApiResponse(
        data=result,
        message=f"Xác nhận thanh toán nâng cấp {result.plan_name} thành công.",
    )


@router.post(
    "/webhook",
    response_model=ApiResponse[TransactionStatusResponse],
    dependencies=[Depends(RateLimiter(max_requests=60, window_seconds=60, scope="payment_webhook"))],
)
async def payment_webhook(
    body: PaymentWebhookRequest,
    x_webhook_secret: Optional[str] = Header(default=None, alias="X-Webhook-Secret"),
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    """
    Receive automated payment confirmation callbacks from payment gateways (SePAY / Casso / Bank).
    Protected by `X-Webhook-Secret` header or `Authorization: Apikey <secret>` / `Bearer <secret>`.
    """
    provided_secret = (x_webhook_secret or "").strip()
    if not provided_secret and authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() in ("apikey", "bearer"):
            provided_secret = parts[1].strip()

    expected_secret = settings.PAYMENT_WEBHOOK_SECRET
    if (
        (settings.APP_ENV.lower() == "production" or not settings.DEBUG)
        and expected_secret == settings.DEFAULT_DEV_WEBHOOK_SECRET
    ):
        logger.error("[Pricing Webhook] Rejected: PAYMENT_WEBHOOK_SECRET is unconfigured on production.")
        raise UnauthorizedException(
            message="Cổng Webhook thanh toán chưa được cấu hình khóa bảo mật trên môi trường production.",
            error_code="WEBHOOK_NOT_CONFIGURED",
        )

    if not provided_secret or not secrets.compare_digest(provided_secret, expected_secret):
        raise UnauthorizedException(
            message="Khóa bí mật Webhook không hợp lệ hoặc bị thiếu.",
            error_code="INVALID_WEBHOOK_SECRET",
        )

    result = SubscriptionService.process_payment_webhook(db=db, payload=body)
    return ApiResponse(
        data=result,
        message="Xử lý tín hiệu thanh toán Webhook thành công.",
    )


@router.post(
    "/cancel",
    response_model=ApiResponse[SubscriptionDetailSchema],
)
async def cancel_my_subscription(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Cancel automatic renewal on the authenticated user's active Pro subscription.
    The user retains Pro access until the current billing period expires.
    """
    logger.info(f"[Pricing] User {current_user.email} requested subscription auto-renew cancellation.")
    cancelled_sub = SubscriptionService.cancel_subscription(db=db, user=current_user)
    return ApiResponse(
        data=cancelled_sub,
        message=f"Đã hủy gia hạn tự động {cancelled_sub.plan_name} thành công.",
    )


# ── User Billing History & Invoices Endpoints ─────────────────────────


@router.get(
    "/billing/history",
    response_model=ApiResponse[BillingHistoryResponse],
)
async def get_my_billing_history(
    status: Optional[str] = Query(
        None,
        description="Filter transactions by lifecycle status: pending | completed | failed | expired | all.",
    ),
    page: int = Query(
        1,
        ge=1,
        description="Page number for pagination (1-based, default 1).",
    ),
    page_size: int = Query(
        10,
        ge=1,
        le=50,
        description="Number of transaction items per page (default 10, max 50).",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated payment and billing transaction history for the authenticated user.
    Supports filtering by payment status and chronologically sorts from newest to oldest.
    """
    logger.info(
        f"[Pricing] User {current_user.email} retrieving billing history "
        f"(status={status}, page={page}, page_size={page_size})."
    )
    result = SubscriptionService.get_user_billing_history(
        db=db,
        user_id=current_user.id,
        status_filter=status,
        page=page,
        page_size=page_size,
    )
    return ApiResponse(
        data=result,
        message="Lấy danh sách lịch sử giao dịch thanh toán thành công.",
    )


@router.get(
    "/billing/invoices/{transaction_code}",
    response_model=ApiResponse[BillingInvoiceDetailSchema],
)
async def get_billing_invoice(
    transaction_code: str = Path(
        ...,
        description="Unique reference code of the payment transaction (e.g. TXN-...).",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve detailed electronic invoice receipt for a specific payment transaction.
    Access is strictly restricted to the transaction owner or system administrators.
    """
    logger.info(
        f"[Pricing] User {current_user.email} requesting invoice for transaction={transaction_code}."
    )
    invoice = SubscriptionService.get_user_invoice_detail(
        db=db,
        user=current_user,
        transaction_code=transaction_code,
    )
    return ApiResponse(
        data=invoice,
        message="Lấy chi tiết hóa đơn thanh toán thành công.",
    )


