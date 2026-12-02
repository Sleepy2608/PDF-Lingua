"""
Admin Service Layer
-------------------
Encapsulates all administrative business logic:
- Metrics aggregation for system overview
- Filtered and paginated user directory querying
- Account locking / unlocking with safety guardrails
- User role transitions with administrator retention guards
"""

import math
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func, or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, BadRequestException, NotFoundException
from app.models.access_log import UserAccessLog
from app.models.document import Document
from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic
from app.models.processing_history import ActionType, ProcessingHistory, ProcessingStatus
from app.models.promo_code import PromoCode, PromoDiscountType, PromoPlanScope
from app.models.subscription import (
    PaymentStatus,
    PaymentTransaction,
    PricingPlan,
    Subscription,
    SubscriptionStatus,
)
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminAccessLogItem,
    AdminAccessLogListResponse,
    AdminAccessTrafficSummary,
    AdminFeedbackDetailResponse,
    AdminFeedbackItem,
    AdminFeedbackListResponse,
    AdminPromoCodeCreateRequest,
    AdminPromoCodeDeleteResponse,
    AdminPromoCodeItem,
    AdminPromoCodeListResponse,
    AdminPromoCodeUpdateRequest,
    AdminRevenueChartSummary,
    AdminRevenueDayPoint,
    AdminServiceUsageStats,
    AdminStatsResponse,
    AdminTrafficDayPoint,
    AdminTransactionItem,
    AdminTransactionListResponse,
    AdminUserListItem,
    AdminUserListResponse,
)
from app.services.subscription_service import SubscriptionService


class AdminService:
    """Service handling administrative dashboard actions and account moderation."""

    @staticmethod
    def get_system_stats(db: Session) -> AdminStatsResponse:
        """
        Aggregate high-level system metrics across users and documents.

        Computes:
        - Total registered users broken down by activation status and role tier.
        - Total documents stored in the system and total disk storage in bytes.
        """
        total_users = db.query(func.count(User.id)).scalar() or 0
        active_users = db.query(func.count(User.id)).filter(User.is_active.is_(True)).scalar() or 0
        locked_users = db.query(func.count(User.id)).filter(User.is_active.is_(False)).scalar() or 0

        free_users = db.query(func.count(User.id)).filter(User.role == UserRole.FREE).scalar() or 0
        pro_users = db.query(func.count(User.id)).filter(User.role == UserRole.PRO).scalar() or 0
        ultra_users = db.query(func.count(User.id)).filter(User.role == UserRole.ULTRA).scalar() or 0
        admin_users = db.query(func.count(User.id)).filter(User.role == UserRole.ADMIN).scalar() or 0

        total_documents = db.query(func.count(Document.id)).scalar() or 0
        total_storage_bytes = (
            db.query(func.coalesce(func.sum(Document.file_size_bytes), 0)).scalar() or 0
        )

        service_counts = (
            db.query(ProcessingHistory.action_type, func.count(ProcessingHistory.id))
            .filter(ProcessingHistory.status == ProcessingStatus.SUCCESS)
            .group_by(ProcessingHistory.action_type)
            .all()
        )

        counts_map: dict[str, int] = {}
        for action, count in service_counts:
            key = action.value if hasattr(action, "value") else str(action)
            counts_map[key] = int(count)

        extract_count = counts_map.get(ActionType.EXTRACT.value, 0)
        translate_count = counts_map.get(ActionType.TRANSLATE.value, 0)
        summarize_count = counts_map.get(ActionType.SUMMARIZE.value, 0)
        chat_count = counts_map.get(ActionType.CHAT.value, 0)
        total_actions = extract_count + translate_count + summarize_count + chat_count

        services_stats = AdminServiceUsageStats(
            extract_count=extract_count,
            translate_count=translate_count,
            summarize_count=summarize_count,
            chat_count=chat_count,
            total_actions=total_actions,
        )

        return AdminStatsResponse(
            total_users=total_users,
            active_users=active_users,
            locked_users=locked_users,
            free_users=free_users,
            pro_users=pro_users,
            ultra_users=ultra_users,
            admin_users=admin_users,
            total_documents=total_documents,
            total_storage_bytes=int(total_storage_bytes),
            services=services_stats,
        )

    @staticmethod
    def list_users(
        db: Session,
        page: int = 1,
        limit: int = 10,
        search: Optional[str] = None,
        role: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> AdminUserListResponse:
        """
        Query user accounts with optional filtering, search, and pagination.

        Parameters
        ----------
        db        : Active SQLAlchemy database session.
        page      : Page number (1-indexed).
        limit     : Maximum records to return per page (clamped between 1 and 100).
        search    : Text search filtering on email or full_name.
        role      : Filter by privilege role ('free', 'pro', 'admin' or 'all').
        is_active : Filter by account active status (True, False, or None for all).
        """
        safe_page = max(1, page)
        safe_limit = min(max(1, limit), 100)

        query = db.query(User)

        # Search filter (case-insensitive substring)
        if search and search.strip():
            kw = f"%{search.strip()}%"
            query = query.filter(or_(User.email.ilike(kw), User.full_name.ilike(kw)))

        # Role filter
        if role and role.strip() and role.strip().lower() != "all":
            try:
                role_enum = UserRole(role.strip().lower())
                query = query.filter(User.role == role_enum)
            except ValueError:
                pass  # Ignore invalid role filters

        # Active status filter
        if is_active is not None:
            query = query.filter(User.is_active == is_active)

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / safe_limit)) if total_count > 0 else 1
        offset = (safe_page - 1) * safe_limit

        users = query.order_by(User.id.desc()).offset(offset).limit(safe_limit).all()

        # Batch query document counts and access log summaries to avoid N+1 queries
        user_ids = [u.id for u in users]
        doc_counts: dict[int, int] = {}
        latest_access_map: dict[int, UserAccessLog] = {}
        distinct_ip_24h_map: dict[int, int] = {}

        if user_ids:
            counts_query = (
                db.query(Document.user_id, func.count(Document.id))
                .filter(Document.user_id.in_(user_ids))
                .group_by(Document.user_id)
                .all()
            )
            doc_counts = {uid: count for uid, count in counts_query}

            # Latest access log per user
            recent_logs = (
                db.query(UserAccessLog)
                .filter(UserAccessLog.user_id.in_(user_ids))
                .order_by(UserAccessLog.created_at.desc(), UserAccessLog.id.desc())
                .all()
            )
            for log in recent_logs:
                if log.user_id not in latest_access_map:
                    latest_access_map[log.user_id] = log

            # Distinct IP count in last 24 hours per user
            since_24h = datetime.now(timezone.utc) - timedelta(hours=24)
            ip_counts_query = (
                db.query(
                    UserAccessLog.user_id,
                    func.count(func.distinct(UserAccessLog.ip_address)),
                )
                .filter(
                    UserAccessLog.user_id.in_(user_ids),
                    UserAccessLog.created_at >= since_24h,
                )
                .group_by(UserAccessLog.user_id)
                .all()
            )
            distinct_ip_24h_map = {uid: int(cnt) for uid, cnt in ip_counts_query}

        items = []
        for u in users:
            last_log = latest_access_map.get(u.id)
            ip_cnt = distinct_ip_24h_map.get(u.id, 0)
            items.append(
                AdminUserListItem(
                    id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,
                    is_active=u.is_active,
                    document_count=doc_counts.get(u.id, 0),
                    last_ip=last_log.ip_address if last_log else None,
                    last_device=last_log.device_summary if last_log else None,
                    last_login_at=last_log.created_at if last_log else None,
                    distinct_ip_count_24h=ip_cnt,
                    multi_ip_warning=(ip_cnt >= 3),
                    created_at=u.created_at,
                    updated_at=u.updated_at,
                )
            )

        return AdminUserListResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            limit=safe_limit,
            total_pages=total_pages,
        )

    @staticmethod
    def update_user_status(
        db: Session,
        current_admin: User,
        target_user_id: int,
        is_active: bool,
    ) -> User:
        """
        Suspend or reactivate a user account.

        Enforces safety guardrails:
        - Admin cannot suspend/lock their own account or another admin account.
        - Raises NotFoundException if the target user does not exist.
        """
        if current_admin.id == target_user_id and not is_active:
            raise BadRequestException(
                message="Quản trị viên không thể tự khóa tài khoản của chính mình.",
                error_code="CANNOT_LOCK_SELF",
            )

        target_user = db.query(User).filter(User.id == target_user_id).first()
        if not target_user:
            raise NotFoundException(
                message=f"Không tìm thấy người dùng với ID {target_user_id}.",
                details={"user_id": target_user_id},
            )

        if target_user.role == UserRole.ADMIN and not is_active:
            raise BadRequestException(
                message="Quản trị viên không thể khóa tài khoản quản trị viên khác.",
                error_code="CANNOT_LOCK_ADMIN",
            )

        target_user.is_active = is_active
        db.commit()
        db.refresh(target_user)
        return target_user

    @staticmethod
    def update_user_role(
        db: Session,
        current_admin: User,
        target_user_id: int,
        new_role: UserRole,
    ) -> User:
        """
        Promote or demote a user role.

        Enforces safety guardrails:
        - Admin cannot demote their own admin role to prevent system lockout.
        - Raises NotFoundException if the target user does not exist.
        """
        if current_admin.id == target_user_id and new_role != UserRole.ADMIN:
            raise BadRequestException(
                message="Quản trị viên không thể tự hạ cấp vai trò của chính mình.",
                error_code="CANNOT_DEMOTE_SELF",
            )

        target_user = db.query(User).filter(User.id == target_user_id).first()
        if not target_user:
            raise NotFoundException(
                message=f"Không tìm thấy người dùng với ID {target_user_id}.",
                details={"user_id": target_user_id},
            )

        target_user.role = new_role
        db.commit()
        db.refresh(target_user)
        return target_user

    # ── Payment & VietQR Transactions ──────────────────────────────────

    @staticmethod
    def _format_vnd(amount: int) -> str:
        return f"{amount:,}".replace(",", ".") + "đ"

    @staticmethod
    def _build_revenue_chart_summary(db: Session, window_days: int = 14) -> AdminRevenueChartSummary:
        """Build a continuous daily completed-revenue time series for the last `window_days` days."""
        today_utc = datetime.now(timezone.utc).date()
        start_date = today_utc - timedelta(days=window_days - 1)
        start_dt = datetime(start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc)

        rows = (
            db.query(PaymentTransaction.paid_at, PaymentTransaction.created_at, PaymentTransaction.amount_vnd)
            .filter(PaymentTransaction.payment_status == PaymentStatus.COMPLETED.value)
            .all()
        )

        daily_rev: dict[str, int] = {}
        daily_cnt: dict[str, int] = {}
        window_total = 0

        for paid_at, created_at, amount_vnd in rows:
            ref_dt = paid_at or created_at
            if ref_dt is None:
                continue
            dt_utc = ref_dt.replace(tzinfo=timezone.utc) if ref_dt.tzinfo is None else ref_dt.astimezone(timezone.utc)
            if dt_utc < start_dt:
                continue
            day_key = dt_utc.date().isoformat()
            amt = int(amount_vnd or 0)
            daily_rev[day_key] = daily_rev.get(day_key, 0) + amt
            daily_cnt[day_key] = daily_cnt.get(day_key, 0) + 1
            window_total += amt

        daily_points: list[AdminRevenueDayPoint] = []
        for offset in range(window_days):
            day_str = (start_date + timedelta(days=offset)).isoformat()
            daily_points.append(
                AdminRevenueDayPoint(
                    date=day_str,
                    revenue_vnd=daily_rev.get(day_str, 0),
                    transactions_count=daily_cnt.get(day_str, 0),
                )
            )

        return AdminRevenueChartSummary(
            window_days=window_days,
            total_revenue_vnd=window_total,
            daily=daily_points,
        )

    @staticmethod
    def list_transactions(
        db: Session,
        page: int = 1,
        limit: int = 10,
        search: Optional[str] = None,
        status: Optional[str] = None,
    ) -> AdminTransactionListResponse:
        """Query all payment transactions with optional status filter, search, and revenue totals."""
        safe_page = max(1, page)
        safe_limit = min(max(1, limit), 100)

        # Global revenue & status counters
        total_revenue_vnd = (
            db.query(func.coalesce(func.sum(PaymentTransaction.amount_vnd), 0))
            .filter(PaymentTransaction.payment_status == PaymentStatus.COMPLETED.value)
            .scalar()
            or 0
        )
        pending_count = (
            db.query(func.count(PaymentTransaction.id))
            .filter(PaymentTransaction.payment_status == PaymentStatus.PENDING.value)
            .scalar()
            or 0
        )
        completed_count = (
            db.query(func.count(PaymentTransaction.id))
            .filter(PaymentTransaction.payment_status == PaymentStatus.COMPLETED.value)
            .scalar()
            or 0
        )

        query = db.query(PaymentTransaction).join(User, PaymentTransaction.user_id == User.id)

        if status and status.strip().lower() not in ("all", ""):
            query = query.filter(PaymentTransaction.payment_status == status.strip().lower())

        if search and search.strip():
            kw = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    PaymentTransaction.transaction_code.ilike(kw),
                    PaymentTransaction.payment_note.ilike(kw),
                    PaymentTransaction.promo_code_snapshot.ilike(kw),
                    User.email.ilike(kw),
                    User.full_name.ilike(kw),
                )
            )

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / safe_limit))
        offset = (safe_page - 1) * safe_limit

        records = (
            query.order_by(PaymentTransaction.created_at.desc())
            .offset(offset)
            .limit(safe_limit)
            .all()
        )

        items: list[AdminTransactionItem] = []
        for tx in records:
            user = tx.user or db.query(User).filter(User.id == tx.user_id).first()
            plan = tx.plan or db.query(PricingPlan).filter(PricingPlan.id == tx.plan_id).first()
            orig_amt = tx.original_amount_vnd if tx.original_amount_vnd is not None else tx.amount_vnd
            disc_amt = int(tx.discount_amount_vnd or 0)
            items.append(
                AdminTransactionItem(
                    id=tx.id,
                    transaction_code=tx.transaction_code,
                    user_id=tx.user_id,
                    user_email=user.email if user else f"user-{tx.user_id}",
                    user_name=user.full_name if user else None,
                    plan_code=plan.code if plan else "pro_monthly",
                    plan_name=plan.name if plan else "Gói Pro VIP",
                    amount_vnd=tx.amount_vnd,
                    amount_display=AdminService._format_vnd(tx.amount_vnd),
                    original_amount_vnd=orig_amt,
                    original_amount_display=AdminService._format_vnd(orig_amt),
                    discount_amount_vnd=disc_amt,
                    discount_amount_display=AdminService._format_vnd(disc_amt) if disc_amt > 0 else None,
                    promo_code=tx.promo_code_snapshot,
                    payment_method=tx.payment_method,
                    payment_status=tx.payment_status,
                    payment_note=tx.payment_note,
                    paid_at=tx.paid_at,
                    created_at=tx.created_at,
                )
            )

        return AdminTransactionListResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            limit=safe_limit,
            total_pages=total_pages,
            total_revenue_vnd=int(total_revenue_vnd),
            total_revenue_display=AdminService._format_vnd(int(total_revenue_vnd)),
            pending_count=int(pending_count),
            completed_count=int(completed_count),
            revenue_chart=AdminService._build_revenue_chart_summary(db, window_days=14),
        )

    @staticmethod
    def reject_transaction(
        db: Session,
        transaction_code: str,
    ) -> PaymentTransaction:
        """Mark a pending payment transaction as failed/rejected."""
        code = (transaction_code or "").strip()
        tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.transaction_code == code)
            .first()
        )
        if not tx:
            raise NotFoundException(
                message=f"Không tìm thấy giao dịch '{code}'.",
                details={"transaction_code": code},
            )
        if tx.payment_status != PaymentStatus.PENDING.value:
            raise BadRequestException(
                message=f"Chỉ có thể từ chối giao dịch đang ở trạng thái chờ duyệt (hiện tại: {tx.payment_status}).",
                error_code="INVALID_TRANSACTION_STATE",
            )
        tx.payment_status = PaymentStatus.FAILED.value
        now = datetime.now(timezone.utc)
        tx.updated_at = now

        db.commit()
        db.refresh(tx)
        return tx

    # ── User Access & IP Audit Logs ────────────────────────────────────

    @staticmethod
    def _build_access_traffic_summary(db: Session, window_days: int = 14) -> AdminAccessTrafficSummary:
        """
        Compute a continuous daily traffic time series for the last `window_days` days.
        Each unique IP address counts once per day (daily unique_visitors) and once
        across the entire window (overall unique_visitors), matching GitHub Traffic semantics.
        """
        today_utc = datetime.now(timezone.utc).date()
        start_date = today_utc - timedelta(days=window_days - 1)
        start_dt = datetime(start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc)

        rows = (
            db.query(UserAccessLog.created_at, UserAccessLog.ip_address)
            .filter(UserAccessLog.created_at >= start_dt)
            .all()
        )

        daily_counts: dict[str, int] = {}
        daily_ips: dict[str, set[str]] = {}
        overall_ips: set[str] = set()
        total_visits = 0

        for created_at, ip_address in rows:
            if created_at is None:
                continue
            dt_utc = (
                created_at.replace(tzinfo=timezone.utc)
                if created_at.tzinfo is None
                else created_at.astimezone(timezone.utc)
            )
            day_key = dt_utc.date().isoformat()
            if dt_utc.date() < start_date:
                continue
            total_visits += 1
            daily_counts[day_key] = daily_counts.get(day_key, 0) + 1
            clean_ip = (ip_address or "").strip()
            if clean_ip:
                overall_ips.add(clean_ip)
                daily_ips.setdefault(day_key, set()).add(clean_ip)

        daily_points: list[AdminTrafficDayPoint] = []
        for offset in range(window_days):
            day_key = (start_date + timedelta(days=offset)).isoformat()
            daily_points.append(
                AdminTrafficDayPoint(
                    date=day_key,
                    total_visits=daily_counts.get(day_key, 0),
                    unique_visitors=len(daily_ips.get(day_key, ())),
                )
            )

        return AdminAccessTrafficSummary(
            window_days=window_days,
            total_visits=total_visits,
            unique_visitors=len(overall_ips),
            daily=daily_points,
        )

    @staticmethod
    def list_access_logs(
        db: Session,
        page: int = 1,
        limit: int = 15,
        search: Optional[str] = None,
        user_id: Optional[int] = None,
        multi_ip_only: bool = False,
    ) -> AdminAccessLogListResponse:
        """
        Query paginated user access logs (IP, device, action, timestamp)
        along with 24-hour system-wide distinct IP, multi-IP anomaly summaries,
        and 14-day GitHub-Traffic-style daily visit and unique-IP metrics.
        """
        safe_page = max(1, page)
        safe_limit = min(max(1, limit), 100)
        now_utc = datetime.now(timezone.utc)
        since_24h = now_utc - timedelta(hours=24)
        traffic_summary = AdminService._build_access_traffic_summary(db=db, window_days=14)

        unique_ips_24h = (
            db.query(func.count(func.distinct(UserAccessLog.ip_address)))
            .filter(UserAccessLog.created_at >= since_24h)
            .scalar()
            or 0
        )

        # Find user IDs with >= 3 distinct IPs in last 24h
        multi_ip_rows = (
            db.query(UserAccessLog.user_id)
            .filter(UserAccessLog.created_at >= since_24h)
            .group_by(UserAccessLog.user_id)
            .having(func.count(func.distinct(UserAccessLog.ip_address)) >= 3)
            .all()
        )
        multi_ip_user_ids = [row[0] for row in multi_ip_rows]

        query = db.query(UserAccessLog).join(User, UserAccessLog.user_id == User.id)

        if user_id is not None:
            query = query.filter(UserAccessLog.user_id == user_id)

        if multi_ip_only:
            if not multi_ip_user_ids:
                return AdminAccessLogListResponse(
                    items=[],
                    total_count=0,
                    page=safe_page,
                    limit=safe_limit,
                    total_pages=1,
                    unique_ips_24h=int(unique_ips_24h),
                    multi_ip_users_count=0,
                    traffic=traffic_summary,
                )
            query = query.filter(UserAccessLog.user_id.in_(multi_ip_user_ids))

        if search and search.strip():
            kw = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    User.email.ilike(kw),
                    User.full_name.ilike(kw),
                    UserAccessLog.ip_address.ilike(kw),
                    UserAccessLog.device_summary.ilike(kw),
                )
            )

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / safe_limit)) if total_count > 0 else 1
        offset = (safe_page - 1) * safe_limit

        records = (
            query.order_by(UserAccessLog.created_at.desc(), UserAccessLog.id.desc())
            .offset(offset)
            .limit(safe_limit)
            .all()
        )

        items: list[AdminAccessLogItem] = []
        for log in records:
            u = log.user or db.query(User).filter(User.id == log.user_id).first()
            items.append(
                AdminAccessLogItem(
                    id=log.id,
                    user_id=log.user_id,
                    user_email=u.email if u else f"user-{log.user_id}",
                    user_name=u.full_name if u else None,
                    user_role=u.role if u else UserRole.FREE,
                    ip_address=log.ip_address,
                    device_summary=log.device_summary,
                    user_agent=log.user_agent,
                    action=log.action,
                    created_at=log.created_at,
                )
            )

        return AdminAccessLogListResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            limit=safe_limit,
            total_pages=total_pages,
            unique_ips_24h=int(unique_ips_24h),
            multi_ip_users_count=len(multi_ip_user_ids),
            traffic=traffic_summary,
        )

    # ── User Feedback & Bug Report Moderation ──────────────────────────

    _FEEDBACK_PREVIEW_MAX_CHARS = 140

    @staticmethod
    def _build_message_preview(message: str) -> str:
        """Collapse whitespace and truncate long feedback messages for compact table rows."""
        compact = " ".join((message or "").split())
        if len(compact) <= AdminService._FEEDBACK_PREVIEW_MAX_CHARS:
            return compact
        return compact[: AdminService._FEEDBACK_PREVIEW_MAX_CHARS - 3].rstrip() + "..."

    @staticmethod
    def _build_feedback_detail(
        feedback: Feedback,
        linked_user: Optional[User] = None,
        effective_role: Optional[UserRole] = None,
    ) -> AdminFeedbackDetailResponse:
        """Construct a full AdminFeedbackDetailResponse from an ORM Feedback and optional User."""
        resolved_role = (
            effective_role
            if effective_role is not None
            else (linked_user.role if linked_user else None)
        )
        return AdminFeedbackDetailResponse(
            id=feedback.id,
            user_id=feedback.user_id,
            user_email=linked_user.email if linked_user else None,
            user_full_name=linked_user.full_name if linked_user else None,
            user_role=resolved_role,
            name=feedback.name,
            email=feedback.email,
            topic=feedback.topic,
            message=feedback.message,
            status=feedback.status,
            admin_notes=feedback.admin_notes,
            created_at=feedback.created_at,
            updated_at=feedback.updated_at,
        )

    @staticmethod
    def list_feedbacks(
        db: Session,
        page: int = 1,
        limit: int = 10,
        search: Optional[str] = None,
        topic: Optional[str] = None,
        status: Optional[str] = None,
    ) -> AdminFeedbackListResponse:
        """
        Query paginated user feedbacks and bug reports with keyword search,
        topic/status filtering, and global status summary counters.
        """
        safe_page = max(1, page)
        safe_limit = min(max(1, limit), 100)

        topic_filter: Optional[FeedbackTopic] = None
        if topic and topic.strip() and topic.strip().lower() != "all":
            try:
                topic_filter = FeedbackTopic(topic.strip().lower())
            except ValueError as exc:
                valid_topics = ", ".join(t.value for t in FeedbackTopic)
                raise BadRequestException(
                    message=f"Bộ lọc chủ đề '{topic}' không hợp lệ. Chỉ chấp nhận: {valid_topics}, all.",
                    error_code="INVALID_FEEDBACK_TOPIC",
                ) from exc

        status_filter: Optional[FeedbackStatus] = None
        if status and status.strip() and status.strip().lower() != "all":
            try:
                status_filter = FeedbackStatus(status.strip().lower())
            except ValueError as exc:
                valid_statuses = ", ".join(s.value for s in FeedbackStatus)
                raise BadRequestException(
                    message=f"Bộ lọc trạng thái '{status}' không hợp lệ. Chỉ chấp nhận: {valid_statuses}, all.",
                    error_code="INVALID_FEEDBACK_STATUS",
                ) from exc

        # Global status summary counts across all feedbacks
        status_rows = (
            db.query(Feedback.status, func.count(Feedback.id))
            .group_by(Feedback.status)
            .all()
        )
        status_counts: dict[str, int] = {}
        for st_val, cnt in status_rows:
            key = st_val.value if hasattr(st_val, "value") else str(st_val)
            status_counts[key] = int(cnt)

        query = db.query(Feedback).outerjoin(User, Feedback.user_id == User.id)

        if topic_filter is not None:
            query = query.filter(Feedback.topic == topic_filter)

        if status_filter is not None:
            query = query.filter(Feedback.status == status_filter)

        if search and search.strip():
            kw = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Feedback.name.ilike(kw),
                    Feedback.email.ilike(kw),
                    Feedback.message.ilike(kw),
                    Feedback.admin_notes.ilike(kw),
                    User.email.ilike(kw),
                    User.full_name.ilike(kw),
                )
            )

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / safe_limit)) if total_count > 0 else 1
        offset = (safe_page - 1) * safe_limit

        records = (
            query.order_by(Feedback.created_at.desc(), Feedback.id.desc())
            .offset(offset)
            .limit(safe_limit)
            .all()
        )

        # Batch fetch linked users and resolve effective subscription tiers to avoid N+1 queries
        user_ids = list({fb.user_id for fb in records if fb.user_id is not None})
        users_map: dict[int, User] = {}
        effective_roles_map: dict[int, UserRole] = {}
        if user_ids:
            linked_users = db.query(User).filter(User.id.in_(user_ids)).all()
            users_map = {u.id: u for u in linked_users}
            effective_roles_map = SubscriptionService.resolve_effective_roles_map(
                db=db,
                users=linked_users,
            )

        items: list[AdminFeedbackItem] = []
        for fb in records:
            linked_user = users_map.get(fb.user_id) if fb.user_id is not None else None
            effective_role = (
                effective_roles_map.get(fb.user_id, linked_user.role)
                if linked_user is not None and fb.user_id is not None
                else None
            )
            items.append(
                AdminFeedbackItem(
                    id=fb.id,
                    user_id=fb.user_id,
                    user_role=effective_role,
                    name=fb.name,
                    email=fb.email,
                    topic=fb.topic,
                    message_preview=AdminService._build_message_preview(fb.message),
                    status=fb.status,
                    has_admin_notes=bool(fb.admin_notes and fb.admin_notes.strip()),
                    created_at=fb.created_at,
                    updated_at=fb.updated_at,
                )
            )

        return AdminFeedbackListResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            limit=safe_limit,
            total_pages=total_pages,
            pending_count=status_counts.get(FeedbackStatus.PENDING.value, 0),
            in_progress_count=status_counts.get(FeedbackStatus.IN_PROGRESS.value, 0),
            resolved_count=status_counts.get(FeedbackStatus.RESOLVED.value, 0),
            rejected_count=status_counts.get(FeedbackStatus.REJECTED.value, 0),
        )

    @staticmethod
    def get_feedback_by_id(
        db: Session,
        feedback_id: int,
    ) -> AdminFeedbackDetailResponse:
        """Retrieve complete details of a single feedback record by ID."""
        feedback = db.query(Feedback).filter(Feedback.id == feedback_id).first()
        if not feedback:
            raise NotFoundException(
                message=f"Không tìm thấy phản hồi với ID {feedback_id}.",
                details={"feedback_id": feedback_id},
            )

        linked_user = (
            feedback.user
            or (db.query(User).filter(User.id == feedback.user_id).first() if feedback.user_id else None)
        )
        effective_role = SubscriptionService.resolve_effective_user_role(db=db, user=linked_user)
        return AdminService._build_feedback_detail(
            feedback=feedback,
            linked_user=linked_user,
            effective_role=effective_role,
        )

    @staticmethod
    def update_feedback_status(
        db: Session,
        feedback_id: int,
        new_status: FeedbackStatus,
        admin_notes: Optional[str] = None,
        update_admin_notes: bool = False,
    ) -> AdminFeedbackDetailResponse:
        """
        Update moderation status and optional internal notes of a feedback record.

        Strictly mutates only `status`, `admin_notes` (when explicitly provided),
        and `updated_at`; user-submitted fields remain immutable.
        """
        if not isinstance(new_status, FeedbackStatus):
            try:
                new_status = FeedbackStatus(str(new_status).strip().lower())
            except ValueError as exc:
                valid_statuses = ", ".join(s.value for s in FeedbackStatus)
                raise BadRequestException(
                    message=f"Trạng thái phản hồi '{new_status}' không hợp lệ. Chỉ chấp nhận: {valid_statuses}.",
                    error_code="INVALID_FEEDBACK_STATUS",
                ) from exc

        feedback = db.query(Feedback).filter(Feedback.id == feedback_id).first()
        if not feedback:
            raise NotFoundException(
                message=f"Không tìm thấy phản hồi với ID {feedback_id}.",
                details={"feedback_id": feedback_id},
            )

        feedback.status = new_status
        if update_admin_notes:
            cleaned_notes = admin_notes.strip() if admin_notes is not None else None
            feedback.admin_notes = cleaned_notes if cleaned_notes else None
        feedback.updated_at = datetime.now(timezone.utc)

        try:
            db.commit()
            db.refresh(feedback)
        except SQLAlchemyError as exc:
            db.rollback()
            raise AppException(
                message="Lỗi cơ sở dữ liệu khi cập nhật trạng thái phản hồi. Vui lòng thử lại sau.",
                status_code=500,
                error_code="DATABASE_ERROR",
                details=None,
            ) from exc

        linked_user = (
            feedback.user
            or (db.query(User).filter(User.id == feedback.user_id).first() if feedback.user_id else None)
        )
        effective_role = SubscriptionService.resolve_effective_user_role(db=db, user=linked_user)
        return AdminService._build_feedback_detail(
            feedback=feedback,
            linked_user=linked_user,
            effective_role=effective_role,
        )

    # ── Promo Code & Discount Campaign Management ──────────────────────

    _VALID_PROMO_STATUS_FILTERS = frozenset({"active", "disabled", "scheduled", "expired", "exhausted"})

    @staticmethod
    def _build_promo_code_item(
        promo: PromoCode,
        transactions_count: int = 0,
        now_utc: Optional[datetime] = None,
    ) -> AdminPromoCodeItem:
        """Convert an ORM PromoCode into an AdminPromoCodeItem DTO."""
        effective_status = promo.compute_effective_status(now=now_utc)
        return AdminPromoCodeItem(
            id=promo.id,
            code=promo.code,
            description=promo.description,
            discount_type=PromoDiscountType(promo.discount_type),
            discount_value=int(promo.discount_value),
            max_discount_vnd=promo.max_discount_vnd,
            applicable_plan=PromoPlanScope(promo.applicable_plan),
            max_uses=promo.max_uses,
            used_count=int(promo.used_count or 0),
            per_user_limit=int(promo.per_user_limit or 1),
            starts_at=promo.starts_at,
            expires_at=promo.expires_at,
            is_active=bool(promo.is_active),
            effective_status=effective_status,  # type: ignore[arg-type]
            transactions_count=int(transactions_count),
            created_at=promo.created_at,
            updated_at=promo.updated_at,
        )

    @staticmethod
    def list_promo_codes(
        db: Session,
        page: int = 1,
        limit: int = 10,
        search: Optional[str] = None,
        status: Optional[str] = None,
        applicable_plan: Optional[str] = None,
    ) -> AdminPromoCodeListResponse:
        """
        Query paginated promo codes with search, effective status filter,
        applicable plan filter, linked transaction counts, and lifecycle summaries.
        """
        safe_page = max(1, page)
        safe_limit = min(max(1, limit), 100)
        now_utc = datetime.now(timezone.utc)

        normalized_status: Optional[str] = None
        if status and status.strip() and status.strip().lower() != "all":
            candidate = status.strip().lower()
            if candidate not in AdminService._VALID_PROMO_STATUS_FILTERS:
                valid_list = ", ".join(sorted(AdminService._VALID_PROMO_STATUS_FILTERS))
                raise BadRequestException(
                    message=f"Bộ lọc trạng thái mã giảm giá '{status}' không hợp lệ. Chỉ chấp nhận: {valid_list}, all.",
                    error_code="INVALID_PROMO_STATUS",
                )
            normalized_status = candidate

        normalized_plan: Optional[str] = None
        if applicable_plan and applicable_plan.strip() and applicable_plan.strip().lower() != "all":
            try:
                normalized_plan = PromoPlanScope(applicable_plan.strip().lower()).value
            except ValueError as exc:
                valid_plans = ", ".join(scope.value for scope in PromoPlanScope)
                raise BadRequestException(
                    message=f"Bộ lọc gói áp dụng '{applicable_plan}' không hợp lệ. Chỉ chấp nhận: {valid_plans}.",
                    error_code="INVALID_PROMO_PLAN_SCOPE",
                ) from exc

        all_promos = (
            db.query(PromoCode)
            .order_by(PromoCode.created_at.desc(), PromoCode.id.desc())
            .all()
        )

        # Compute system-wide lifecycle summary counters across all promo codes
        status_counts: dict[str, int] = {
            "active": 0,
            "disabled": 0,
            "scheduled": 0,
            "expired": 0,
            "exhausted": 0,
        }
        status_by_id: dict[int, str] = {}
        for promo in all_promos:
            eff = promo.compute_effective_status(now=now_utc)
            status_by_id[promo.id] = eff
            status_counts[eff] = status_counts.get(eff, 0) + 1

        # Apply in-memory filters (promo catalog is small; effective status is time-derived)
        kw = search.strip().lower() if search and search.strip() else None
        filtered: list[PromoCode] = []
        for promo in all_promos:
            if normalized_status and status_by_id.get(promo.id) != normalized_status:
                continue
            if normalized_plan and promo.applicable_plan != normalized_plan:
                continue
            if kw:
                code_match = kw in (promo.code or "").lower()
                desc_match = kw in (promo.description or "").lower()
                if not (code_match or desc_match):
                    continue
            filtered.append(promo)

        total_count = len(filtered)
        total_pages = max(1, math.ceil(total_count / safe_limit)) if total_count > 0 else 1
        offset = (safe_page - 1) * safe_limit
        page_records = filtered[offset : offset + safe_limit]

        # Batch count linked payment transactions for the current page to avoid N+1 queries
        tx_counts_map: dict[int, int] = {}
        page_ids = [p.id for p in page_records]
        if page_ids:
            tx_rows = (
                db.query(PaymentTransaction.promo_code_id, func.count(PaymentTransaction.id))
                .filter(PaymentTransaction.promo_code_id.in_(page_ids))
                .group_by(PaymentTransaction.promo_code_id)
                .all()
            )
            tx_counts_map = {int(pid): int(cnt) for pid, cnt in tx_rows if pid is not None}

        items = [
            AdminService._build_promo_code_item(
                promo=p,
                transactions_count=tx_counts_map.get(p.id, 0),
                now_utc=now_utc,
            )
            for p in page_records
        ]

        return AdminPromoCodeListResponse(
            items=items,
            total_count=total_count,
            page=safe_page,
            limit=safe_limit,
            total_pages=total_pages,
            active_count=status_counts["active"],
            disabled_count=status_counts["disabled"],
            scheduled_count=status_counts["scheduled"],
            expired_count=status_counts["expired"],
            exhausted_count=status_counts["exhausted"],
        )

    @staticmethod
    def create_promo_code(
        db: Session,
        payload: AdminPromoCodeCreateRequest,
    ) -> AdminPromoCodeItem:
        """Create a new promotional code after enforcing case-insensitive code uniqueness."""
        normalized_code = payload.code.strip().upper()
        existing = (
            db.query(PromoCode)
            .filter(func.upper(PromoCode.code) == normalized_code)
            .first()
        )
        if existing is not None:
            raise BadRequestException(
                message=f"Mã giảm giá '{normalized_code}' đã tồn tại trong hệ thống.",
                error_code="PROMO_CODE_ALREADY_EXISTS",
                details={"code": normalized_code},
            )

        now_utc = datetime.now(timezone.utc)
        promo = PromoCode(
            code=normalized_code,
            description=payload.description,
            discount_type=payload.discount_type.value,
            discount_value=payload.discount_value,
            max_discount_vnd=(
                payload.max_discount_vnd
                if payload.discount_type == PromoDiscountType.PERCENT
                else None
            ),
            applicable_plan=payload.applicable_plan.value,
            max_uses=payload.max_uses,
            used_count=0,
            per_user_limit=payload.per_user_limit,
            starts_at=PromoCode._ensure_utc(payload.starts_at),
            expires_at=PromoCode._ensure_utc(payload.expires_at),
            is_active=payload.is_active,
            created_at=now_utc,
            updated_at=now_utc,
        )

        try:
            db.add(promo)
            db.commit()
            db.refresh(promo)
        except SQLAlchemyError as exc:
            db.rollback()
            raise AppException(
                message="Lỗi cơ sở dữ liệu khi tạo mã giảm giá. Vui lòng thử lại sau.",
                status_code=500,
                error_code="DATABASE_ERROR",
                details=None,
            ) from exc

        return AdminService._build_promo_code_item(promo=promo, transactions_count=0, now_utc=now_utc)

    @staticmethod
    def update_promo_code(
        db: Session,
        promo_id: int,
        payload: AdminPromoCodeUpdateRequest,
    ) -> AdminPromoCodeItem:
        """
        Partially update an existing promo code and re-validate combined discount
        and schedule invariants.
        """
        promo = db.query(PromoCode).filter(PromoCode.id == promo_id).first()
        if promo is None:
            raise NotFoundException(
                message=f"Không tìm thấy mã giảm giá với ID {promo_id}.",
                details={"promo_id": promo_id},
            )

        fields_set = payload.model_fields_set
        new_discount_type = (
            payload.discount_type.value
            if "discount_type" in fields_set and payload.discount_type is not None
            else promo.discount_type
        )
        new_discount_value = (
            int(payload.discount_value)
            if "discount_value" in fields_set and payload.discount_value is not None
            else int(promo.discount_value)
        )
        new_max_discount = (
            payload.max_discount_vnd
            if "max_discount_vnd" in fields_set
            else promo.max_discount_vnd
        )
        new_max_uses = payload.max_uses if "max_uses" in fields_set else promo.max_uses
        new_starts_at = (
            PromoCode._ensure_utc(payload.starts_at)
            if "starts_at" in fields_set
            else PromoCode._ensure_utc(promo.starts_at)
        )
        new_expires_at = (
            PromoCode._ensure_utc(payload.expires_at)
            if "expires_at" in fields_set
            else PromoCode._ensure_utc(promo.expires_at)
        )

        if new_discount_type == PromoDiscountType.PERCENT.value:
            if new_discount_value < 1 or new_discount_value > 100:
                raise BadRequestException(
                    message="Mức giảm theo phần trăm phải nằm trong khoảng 1 đến 100.",
                    error_code="INVALID_PROMO_DISCOUNT_VALUE",
                )
        elif new_discount_type == PromoDiscountType.FIXED_VND.value:
            if new_discount_value < 1000:
                raise BadRequestException(
                    message="Mức giảm cố định theo VNĐ phải tối thiểu 1.000đ.",
                    error_code="INVALID_PROMO_DISCOUNT_VALUE",
                )
            new_max_discount = None

        if new_starts_at is not None and new_expires_at is not None and new_expires_at <= new_starts_at:
            raise BadRequestException(
                message="Thời điểm hết hạn phải lớn hơn thời điểm bắt đầu.",
                error_code="INVALID_PROMO_DATE_RANGE",
            )

        if new_max_uses is not None and new_max_uses < int(promo.used_count or 0):
            raise BadRequestException(
                message=(
                    f"Giới hạn lượt dùng tối đa ({new_max_uses}) không thể nhỏ hơn "
                    f"số lượt đã sử dụng hiện tại ({promo.used_count})."
                ),
                error_code="INVALID_PROMO_MAX_USES",
            )

        if "description" in fields_set:
            promo.description = payload.description
        promo.discount_type = new_discount_type
        promo.discount_value = new_discount_value
        promo.max_discount_vnd = new_max_discount
        if "applicable_plan" in fields_set and payload.applicable_plan is not None:
            promo.applicable_plan = payload.applicable_plan.value
        promo.max_uses = new_max_uses
        if "per_user_limit" in fields_set and payload.per_user_limit is not None:
            promo.per_user_limit = payload.per_user_limit
        promo.starts_at = new_starts_at
        promo.expires_at = new_expires_at
        if "is_active" in fields_set and payload.is_active is not None:
            promo.is_active = payload.is_active

        now_utc = datetime.now(timezone.utc)
        promo.updated_at = now_utc

        try:
            db.commit()
            db.refresh(promo)
        except SQLAlchemyError as exc:
            db.rollback()
            raise AppException(
                message="Lỗi cơ sở dữ liệu khi cập nhật mã giảm giá. Vui lòng thử lại sau.",
                status_code=500,
                error_code="DATABASE_ERROR",
                details=None,
            ) from exc

        tx_count = (
            db.query(func.count(PaymentTransaction.id))
            .filter(PaymentTransaction.promo_code_id == promo.id)
            .scalar()
            or 0
        )
        return AdminService._build_promo_code_item(
            promo=promo,
            transactions_count=int(tx_count),
            now_utc=now_utc,
        )

    @staticmethod
    def delete_promo_code(
        db: Session,
        promo_id: int,
    ) -> AdminPromoCodeDeleteResponse:
        """
        Delete an unused promo code, or soft-deactivate it when already referenced
        by transactions or past redemptions so financial audit trails stay intact.
        """
        promo = db.query(PromoCode).filter(PromoCode.id == promo_id).first()
        if promo is None:
            raise NotFoundException(
                message=f"Không tìm thấy mã giảm giá với ID {promo_id}.",
                details={"promo_id": promo_id},
            )

        tx_count = int(
            db.query(func.count(PaymentTransaction.id))
            .filter(PaymentTransaction.promo_code_id == promo.id)
            .scalar()
            or 0
        )
        has_usage_history = tx_count > 0 or int(promo.used_count or 0) > 0
        code_snapshot = promo.code

        try:
            if has_usage_history:
                promo.is_active = False
                promo.updated_at = datetime.now(timezone.utc)
                db.commit()
                return AdminPromoCodeDeleteResponse(
                    id=promo.id,
                    code=code_snapshot,
                    action="deactivated",
                    is_active=False,
                    transactions_count=tx_count,
                )

            db.delete(promo)
            db.commit()
            return AdminPromoCodeDeleteResponse(
                id=promo_id,
                code=code_snapshot,
                action="deleted",
                is_active=False,
                transactions_count=0,
            )
        except SQLAlchemyError as exc:
            db.rollback()
            raise AppException(
                message="Lỗi cơ sở dữ liệu khi xóa mã giảm giá. Vui lòng thử lại sau.",
                status_code=500,
                error_code="DATABASE_ERROR",
                details=None,
            ) from exc


