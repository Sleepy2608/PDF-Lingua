"""
System Administration API Endpoints
---------------------------------------------
Exposes endpoints for system metrics, user directory management,
and account security moderation:
- GET   /api/admin/stats         : System overview statistics
- GET   /api/admin/users         : Paginated & filtered user directory
- PATCH /api/admin/users/{id}/status : Account lock/unlock moderation
- PATCH /api/admin/users/{id}/role   : Privilege tier mutation

Protected by: require_roles(UserRole.ADMIN)
"""

from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, require_roles
from app.core.logger import logger
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminAccessLogListResponse,
    AdminFeedbackDetailResponse,
    AdminFeedbackListResponse,
    AdminPromoCodeCreateRequest,
    AdminPromoCodeDeleteResponse,
    AdminPromoCodeItem,
    AdminPromoCodeListResponse,
    AdminPromoCodeUpdateRequest,
    AdminStatsResponse,
    AdminTransactionListResponse,
    AdminUserListItem,
    AdminUserListResponse,
    FeedbackStatusUpdateRequest,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
)
from app.schemas.common import ApiResponse
from app.schemas.pricing import TransactionStatusResponse
from app.services.admin_service import AdminService
from app.services.subscription_service import SubscriptionService

router = APIRouter(
    prefix="/api/admin",
    tags=["Administration"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
)


# ── System Overview Stats ─────────────────────────────────────────

@router.get("/stats", response_model=ApiResponse[AdminStatsResponse])
async def get_system_stats(
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve high-level system overview statistics.
    Available strictly to system administrators.
    """
    logger.info(f"[Admin] Admin {current_admin.email} requested system overview stats.")
    stats = AdminService.get_system_stats(db=db)
    return ApiResponse(
        data=stats,
        message="Lấy dữ liệu thống kê tổng quan hệ thống thành công.",
    )


# ── User Directory & Filtering ─────────────────────────────────────

@router.get("/users", response_model=ApiResponse[AdminUserListResponse])
async def list_users(
    page: int = Query(1, ge=1, description="Page number (1-based index)."),
    limit: int = Query(10, ge=1, le=100, description="Items per page (1 to 100)."),
    search: Optional[str] = Query(None, description="Search term for email or full name."),
    role: Optional[str] = Query(None, description="Filter by role: free | pro | admin | all."),
    is_active: Optional[bool] = Query(None, description="Filter by status: true | false."),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated user directory with text search and role/status filtering.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} querying user directory "
        f"(page={page}, limit={limit}, search={search}, role={role}, is_active={is_active})."
    )
    result = AdminService.list_users(
        db=db,
        page=page,
        limit=limit,
        search=search,
        role=role,
        is_active=is_active,
    )
    return ApiResponse(
        data=result,
        message=f"Lấy danh sách người dùng thành công (Trang {result.page}/{result.total_pages}).",
    )


# ── Account Lock / Unlock ──────────────────────────────────────────

@router.patch("/users/{user_id}/status", response_model=ApiResponse[AdminUserListItem])
async def update_user_status(
    user_id: int,
    body: UserStatusUpdateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Suspend or reactivate a user account.
    Enforces that an administrator cannot lock their own account.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} modifying status of user ID {user_id} "
        f"to is_active={body.is_active}."
    )
    updated_user = AdminService.update_user_status(
        db=db,
        current_admin=current_admin,
        target_user_id=user_id,
        is_active=body.is_active,
    )
    status_label = "mở khóa" if body.is_active else "khóa"
    item = AdminUserListItem(
        id=updated_user.id,
        email=updated_user.email,
        full_name=updated_user.full_name,
        role=updated_user.role,
        is_active=updated_user.is_active,
        document_count=len(updated_user.documents),
        created_at=updated_user.created_at,
        updated_at=updated_user.updated_at,
    )
    return ApiResponse(
        data=item,
        message=f"Đã {status_label} tài khoản {updated_user.email} thành công.",
    )


# ── User Role Elevation / Demotion ─────────────────────────────────

@router.patch("/users/{user_id}/role", response_model=ApiResponse[AdminUserListItem])
async def update_user_role(
    user_id: int,
    body: UserRoleUpdateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Promote or demote a user role (free, pro, admin).
    Enforces that an administrator cannot demote their own account.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} changing role of user ID {user_id} "
        f"to {body.role.value}."
    )
    updated_user = AdminService.update_user_role(
        db=db,
        current_admin=current_admin,
        target_user_id=user_id,
        new_role=body.role,
    )
    item = AdminUserListItem(
        id=updated_user.id,
        email=updated_user.email,
        full_name=updated_user.full_name,
        role=updated_user.role,
        is_active=updated_user.is_active,
        document_count=len(updated_user.documents),
        created_at=updated_user.created_at,
        updated_at=updated_user.updated_at,
    )
    return ApiResponse(
        data=item,
        message=f"Đã cập nhật vai trò của tài khoản {updated_user.email} thành {body.role.value.upper()}.",
    )


# ── Payment & VietQR Transaction Management ───────────────────────

@router.get("/transactions", response_model=ApiResponse[AdminTransactionListResponse])
async def list_transactions(
    page: int = Query(1, ge=1, description="Page number (1-based index)."),
    limit: int = Query(10, ge=1, le=100, description="Items per page (1 to 100)."),
    search: Optional[str] = Query(None, description="Search by transaction code, note, or user email."),
    status: Optional[str] = Query(None, description="Filter by status: pending | completed | failed | expired | all."),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated payment transactions across all users for administrative review.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} querying transactions "
        f"(page={page}, limit={limit}, search={search}, status={status})."
    )
    result = AdminService.list_transactions(
        db=db,
        page=page,
        limit=limit,
        search=search,
        status=status,
    )
    return ApiResponse(
        data=result,
        message=f"Lấy danh sách giao dịch thành công ({result.total_count} giao dịch).",
    )


@router.post("/transactions/{transaction_code}/approve", response_model=ApiResponse[TransactionStatusResponse])
async def approve_transaction(
    transaction_code: str,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Approve/complete a pending VietQR payment transaction and activate the user's Pro or Ultra subscription.
    """
    logger.info(f"[Admin] Admin {current_admin.email} approving/completing transaction {transaction_code}.")
    result = SubscriptionService.confirm_transaction_payment(
        db=db,
        transaction_code=transaction_code,
        acting_user=current_admin,
    )
    return ApiResponse(
        data=result,
        message=f"Đã hoàn tất xử lý giao dịch {transaction_code} và kích hoạt {result.plan_name} thành công.",
    )


@router.post("/transactions/{transaction_code}/reject", response_model=ApiResponse[dict])
async def reject_transaction(
    transaction_code: str,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Reject/cancel a pending VietQR payment transaction.
    """
    logger.info(f"[Admin] Admin {current_admin.email} rejecting transaction {transaction_code}.")
    tx = AdminService.reject_transaction(db=db, transaction_code=transaction_code)
    return ApiResponse(
        data={"transaction_code": tx.transaction_code, "payment_status": tx.payment_status},
        message=f"Đã từ chối giao dịch {tx.transaction_code}.",
    )


# ── User Access & IP Audit Logs ───────────────────────────────────

@router.get("/access-logs", response_model=ApiResponse[AdminAccessLogListResponse])
async def list_access_logs(
    page: int = Query(1, ge=1, description="Page number (1-based index)."),
    limit: int = Query(15, ge=1, le=100, description="Items per page (1 to 100)."),
    search: Optional[str] = Query(None, description="Search by email, name, IP address, or device."),
    user_id: Optional[int] = Query(None, ge=1, description="Filter logs for a specific user ID."),
    multi_ip_only: bool = Query(False, description="Filter to accounts with >= 3 distinct IPs in 24h."),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated user access audit logs (IP address, browser/OS, timestamp)
    for administrative security monitoring and multi-device anomaly detection.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} querying access logs "
        f"(page={page}, limit={limit}, search={search}, user_id={user_id}, multi_ip_only={multi_ip_only})."
    )
    result = AdminService.list_access_logs(
        db=db,
        page=page,
        limit=limit,
        search=search,
        user_id=user_id,
        multi_ip_only=multi_ip_only,
    )
    return ApiResponse(
        data=result,
        message=f"Lấy nhật ký truy cập thành công ({result.total_count} lượt).",
    )


# ── User Feedback & Bug Report Moderation ─────────────────────────

@router.get("/feedbacks", response_model=ApiResponse[AdminFeedbackListResponse])
async def list_feedbacks(
    page: int = Query(1, ge=1, description="Page number (1-based index)."),
    limit: int = Query(10, ge=1, le=100, description="Items per page (1 to 100)."),
    search: Optional[str] = Query(None, description="Keyword search on sender name, email, message, or notes."),
    topic: Optional[str] = Query(None, description="Filter by topic: bug | feature | support | other | all."),
    status: Optional[str] = Query(None, description="Filter by status: pending | in_progress | resolved | rejected | all."),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated user feedbacks and bug reports with search and topic/status filtering.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} querying feedbacks "
        f"(page={page}, limit={limit}, search={search}, topic={topic}, status={status})."
    )
    result = AdminService.list_feedbacks(
        db=db,
        page=page,
        limit=limit,
        search=search,
        topic=topic,
        status=status,
    )
    return ApiResponse(
        data=result,
        message=f"Lấy danh sách phản hồi thành công (Trang {result.page}/{result.total_pages}).",
    )


@router.get("/feedbacks/{feedback_id}", response_model=ApiResponse[AdminFeedbackDetailResponse])
async def get_feedback_detail(
    feedback_id: int,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve full details of a single user feedback or bug report.
    """
    logger.info(f"[Admin] Admin {current_admin.email} viewing feedback ID {feedback_id}.")
    detail = AdminService.get_feedback_by_id(db=db, feedback_id=feedback_id)
    return ApiResponse(
        data=detail,
        message=f"Lấy chi tiết phản hồi #{feedback_id} thành công.",
    )


@router.patch("/feedbacks/{feedback_id}/status", response_model=ApiResponse[AdminFeedbackDetailResponse])
async def update_feedback_status(
    feedback_id: int,
    body: FeedbackStatusUpdateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Update processing status and optional internal administrator notes for a feedback record.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} updating feedback ID {feedback_id} "
        f"to status={body.status.value}."
    )
    updated = AdminService.update_feedback_status(
        db=db,
        feedback_id=feedback_id,
        new_status=body.status,
        admin_notes=body.admin_notes,
        update_admin_notes=("admin_notes" in body.model_fields_set),
    )
    return ApiResponse(
        data=updated,
        message=f"Đã cập nhật trạng thái phản hồi #{feedback_id} thành '{updated.status.value}'.",
    )


# ── Promo Code & Discount Campaign Management ──────────────────────

@router.get("/promo-codes", response_model=ApiResponse[AdminPromoCodeListResponse])
async def list_promo_codes(
    page: int = Query(1, ge=1, description="Page number (1-based index)."),
    limit: int = Query(10, ge=1, le=100, description="Items per page (1 to 100)."),
    search: Optional[str] = Query(None, description="Search by promo code or description."),
    status: Optional[str] = Query(
        None,
        description="Filter by lifecycle status: active | disabled | scheduled | expired | exhausted | all.",
    ),
    applicable_plan: Optional[str] = Query(
        None,
        description="Filter by plan scope: all | pro | ultra | pro_monthly | pro_yearly | ultra_monthly | ultra_yearly.",
    ),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated promotional discount codes with lifecycle status counters
    and search/status/plan filters.
    """
    logger.info(
        f"[Admin] Admin {current_admin.email} querying promo codes "
        f"(page={page}, limit={limit}, search={search}, status={status}, applicable_plan={applicable_plan})."
    )
    result = AdminService.list_promo_codes(
        db=db,
        page=page,
        limit=limit,
        search=search,
        status=status,
        applicable_plan=applicable_plan,
    )
    return ApiResponse(
        data=result,
        message=f"Lấy danh sách mã giảm giá thành công ({result.total_count} mã).",
    )


@router.post(
    "/promo-codes",
    response_model=ApiResponse[AdminPromoCodeItem],
    status_code=status.HTTP_201_CREATED,
)
async def create_promo_code(
    body: AdminPromoCodeCreateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """Create a new promotional discount code for Pro / Ultra subscriptions."""
    logger.info(
        f"[Admin] Admin {current_admin.email} creating promo code {body.code} "
        f"(type={body.discount_type.value}, value={body.discount_value}, plan={body.applicable_plan.value})."
    )
    created = AdminService.create_promo_code(db=db, payload=body)
    return ApiResponse(
        data=created,
        message=f"Đã tạo mã giảm giá '{created.code}' thành công.",
    )


@router.patch("/promo-codes/{promo_id}", response_model=ApiResponse[AdminPromoCodeItem])
async def update_promo_code(
    promo_id: int,
    body: AdminPromoCodeUpdateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """Update an existing promotional code's rules, schedule, limits, or active toggle."""
    logger.info(
        f"[Admin] Admin {current_admin.email} updating promo code ID {promo_id} "
        f"(fields={sorted(body.model_fields_set)})."
    )
    updated = AdminService.update_promo_code(db=db, promo_id=promo_id, payload=body)
    return ApiResponse(
        data=updated,
        message=f"Đã cập nhật mã giảm giá '{updated.code}' thành công.",
    )


@router.delete("/promo-codes/{promo_id}", response_model=ApiResponse[AdminPromoCodeDeleteResponse])
async def delete_promo_code(
    promo_id: int,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Delete an unused promotional code, or soft-deactivate it when linked to existing
    payment transactions to preserve billing audit integrity.
    """
    logger.info(f"[Admin] Admin {current_admin.email} deleting promo code ID {promo_id}.")
    outcome = AdminService.delete_promo_code(db=db, promo_id=promo_id)
    if outcome.action == "deactivated":
        msg = (
            f"Mã giảm giá '{outcome.code}' đã phát sinh giao dịch nên đã được chuyển sang "
            f"trạng thái vô hiệu hóa để bảo toàn lịch sử đối soát."
        )
    else:
        msg = f"Đã xóa vĩnh viễn mã giảm giá '{outcome.code}' thành công."
    return ApiResponse(
        data=outcome,
        message=msg,
    )

