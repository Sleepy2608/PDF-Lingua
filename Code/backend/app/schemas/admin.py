"""
Admin Pydantic Schemas
----------------------
Defines data transfer objects (DTOs) for system administration:
- System overview metrics and statistics
- User list query and paginated responses
- User status update and role mutation payloads
"""

import re
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.feedback import FeedbackStatus, FeedbackTopic
from app.models.promo_code import PromoDiscountType, PromoPlanScope
from app.models.user import UserRole

# ── System Overview Stats ─────────────────────────────────────────

class AdminServiceUsageStats(BaseModel):
    """Breakdown of successful document processing actions across system services."""

    extract_count: int = Field(default=0, description="Total successful text extraction operations.")
    translate_count: int = Field(default=0, description="Total successful document translation operations.")
    summarize_count: int = Field(default=0, description="Total successful AI summary operations.")
    chat_count: int = Field(default=0, description="Total successful AI copilot chat interactions.")
    total_actions: int = Field(default=0, description="Total successful processing actions across all services.")

    model_config = ConfigDict(from_attributes=True)


class AdminStatsResponse(BaseModel):
    """Aggregated system metrics for the administrative dashboard."""

    total_users: int = Field(..., description="Total registered accounts in the system.")
    active_users: int = Field(..., description="Number of currently active/unlocked accounts.")
    locked_users: int = Field(..., description="Number of locked/suspended accounts.")
    free_users: int = Field(..., description="Number of Free tier accounts.")
    pro_users: int = Field(..., description="Number of Pro VIP tier accounts.")
    ultra_users: int = Field(default=0, description="Number of Ultra VIP tier accounts.")
    admin_users: int = Field(..., description="Number of Administrator tier accounts.")
    total_documents: int = Field(..., description="Total document records stored in database.")
    total_storage_bytes: int = Field(..., description="Total storage consumed by uploaded PDFs.")
    services: AdminServiceUsageStats = Field(
        default_factory=AdminServiceUsageStats,
        description="Aggregated usage metrics categorized by service type.",
    )

    model_config = ConfigDict(from_attributes=True)


# ── User Management Table ──────────────────────────────────────────

class AdminUserListItem(BaseModel):
    """User account summary item displayed in the admin management table."""

    id: int = Field(..., description="Unique account identifier.")
    email: EmailStr = Field(..., description="Account email address.")
    full_name: Optional[str] = Field(None, description="User's display name.")
    role: UserRole = Field(..., description="Privilege role: free | pro | admin.")
    is_active: bool = Field(..., description="Account status: True (Active), False (Locked).")
    document_count: int = Field(default=0, description="Total documents uploaded by this user.")
    last_ip: Optional[str] = Field(None, description="Most recent client IP recorded during login/register.")
    last_device: Optional[str] = Field(None, description="Most recent browser/OS summary.")
    last_login_at: Optional[datetime] = Field(None, description="Timestamp of the most recent recorded access.")
    distinct_ip_count_24h: int = Field(default=0, description="Distinct IP addresses seen in the last 24 hours.")
    multi_ip_warning: bool = Field(default=False, description="True if account accessed from >= 3 distinct IPs in 24h.")
    created_at: datetime = Field(..., description="Timestamp when the account was registered.")
    updated_at: datetime = Field(..., description="Timestamp of the last profile or role update.")

    model_config = ConfigDict(from_attributes=True)


class AdminUserListResponse(BaseModel):
    """Paginated list of user accounts with pagination metadata."""

    items: list[AdminUserListItem] = Field(..., description="Current page of user items.")
    total_count: int = Field(..., description="Total number of matching users across all pages.")
    page: int = Field(..., description="Current page number (1-based).")
    limit: int = Field(..., description="Number of items per page.")
    total_pages: int = Field(..., description="Total number of pages available.")


# ── Status & Role Mutations ─────────────────────────────

class UserStatusUpdateRequest(BaseModel):
    """Payload to lock or unlock a user account."""

    is_active: bool = Field(..., description="True to activate/unlock; False to suspend/lock.")


class UserRoleUpdateRequest(BaseModel):
    """Payload to elevate or demote a user role."""

    role: UserRole = Field(..., description="Target role to assign: free | pro | admin.")


# ── Payment & VietQR Transaction Management ───────────────────────

class AdminTransactionItem(BaseModel):
    """Payment transaction summary item displayed in the admin billing table."""

    id: int = Field(..., description="Unique transaction database ID.")
    transaction_code: str = Field(..., description="Unique VietQR reference code.")
    user_id: int = Field(..., description="ID of user who initiated the payment.")
    user_email: str = Field(..., description="Email of the user.")
    user_name: Optional[str] = Field(None, description="Display name of the user.")
    plan_code: str = Field(..., description="Target plan code (pro_monthly / pro_yearly).")
    plan_name: str = Field(..., description="Human-readable plan name.")
    amount_vnd: int = Field(..., description="Final payable amount in VND.")
    amount_display: str = Field(..., description="Formatted final VND string.")
    original_amount_vnd: Optional[int] = Field(None, description="Original plan price in VND before promo discount.")
    original_amount_display: Optional[str] = Field(None, description="Formatted original price string.")
    discount_amount_vnd: int = Field(default=0, description="Discount amount deducted in VND.")
    discount_amount_display: Optional[str] = Field(None, description="Formatted discount string.")
    promo_code: Optional[str] = Field(None, description="Applied promo code snapshot for reconciliation.")
    payment_method: str = Field(..., description="Payment method (vietqr, etc.).")
    payment_status: str = Field(..., description="Status: pending | completed | failed | expired.")
    payment_note: Optional[str] = Field(None, description="Transfer memo / description.")
    paid_at: Optional[datetime] = Field(None, description="Timestamp when confirmed.")
    created_at: datetime = Field(..., description="Timestamp when created.")

    model_config = ConfigDict(from_attributes=True)


class AdminRevenueDayPoint(BaseModel):
    """Single day bucket in the 14-day completed revenue time series."""

    date: str = Field(..., description="UTC date string in YYYY-MM-DD format.")
    revenue_vnd: int = Field(default=0, description="Completed revenue in VND for this day.")
    transactions_count: int = Field(default=0, description="Completed transactions count for this day.")


class AdminRevenueChartSummary(BaseModel):
    """14-day completed revenue time series summary for the transactions tab."""

    window_days: int = Field(default=14, description="Number of trailing days included in the window.")
    total_revenue_vnd: int = Field(default=0, description="Total completed revenue across the window.")
    daily: list[AdminRevenueDayPoint] = Field(default_factory=list, description="Chronological daily revenue series.")


class AdminTransactionListResponse(BaseModel):
    """Paginated list of payment transactions with revenue & status summary."""

    items: list[AdminTransactionItem] = Field(..., description="Current page of transaction items.")
    total_count: int = Field(..., description="Total matching transactions.")
    page: int = Field(..., description="Current page number.")
    limit: int = Field(..., description="Items per page.")
    total_pages: int = Field(..., description="Total pages available.")
    total_revenue_vnd: int = Field(default=0, description="Total completed revenue in VND.")
    total_revenue_display: str = Field(default="0đ", description="Formatted total revenue.")
    pending_count: int = Field(default=0, description="Total pending transactions waiting for approval.")
    completed_count: int = Field(default=0, description="Total completed transactions.")
    revenue_chart: Optional[AdminRevenueChartSummary] = Field(
        default=None,
        description="14-day completed revenue chart series.",
    )


# ── User Access & IP Audit Logs ───────────────────────────────────

class AdminAccessLogItem(BaseModel):
    """Single user access audit record showing IP, device, and action timestamp."""

    id: int = Field(..., description="Unique log record ID.")
    user_id: int = Field(..., description="Authenticated user ID.")
    user_email: str = Field(..., description="User account email.")
    user_name: Optional[str] = Field(None, description="User display name.")
    user_role: UserRole = Field(..., description="User role tier.")
    ip_address: str = Field(..., description="Client IP address resolved behind reverse proxy.")
    device_summary: Optional[str] = Field(None, description="Human-readable browser/OS label.")
    user_agent: Optional[str] = Field(None, description="Raw User-Agent header.")
    action: str = Field(..., description="Auth action type: login | register.")
    created_at: datetime = Field(..., description="Timestamp of access event.")

    model_config = ConfigDict(from_attributes=True)


class AdminTrafficDayPoint(BaseModel):
    """Daily access traffic metric with total visits and distinct-IP unique visitors."""

    date: str = Field(..., description="Calendar date in YYYY-MM-DD (UTC).")
    total_visits: int = Field(default=0, description="Total login/register access events on this day.")
    unique_visitors: int = Field(default=0, description="Distinct client IP addresses on this day.")


class AdminAccessTrafficSummary(BaseModel):
    """Rolling 14-day traffic time series mirroring GitHub Visitors & Unique Visitors."""

    window_days: int = Field(default=14, description="Number of rolling calendar days in window.")
    total_visits: int = Field(default=0, description="Total access events across the window.")
    unique_visitors: int = Field(default=0, description="Distinct client IP addresses across the entire window.")
    daily: list[AdminTrafficDayPoint] = Field(
        default_factory=list,
        description="Continuous daily data points sorted ascending by date.",
    )


class AdminAccessLogListResponse(BaseModel):
    """Paginated user access log list with 24-hour IP anomaly metrics."""

    items: list[AdminAccessLogItem] = Field(..., description="Current page of access log items.")
    total_count: int = Field(..., description="Total matching log records.")
    page: int = Field(..., description="Current page number.")
    limit: int = Field(..., description="Items per page.")
    total_pages: int = Field(..., description="Total available pages.")
    unique_ips_24h: int = Field(default=0, description="Total distinct IPs recorded system-wide in last 24h.")
    multi_ip_users_count: int = Field(default=0, description="Number of users with >= 3 distinct IPs in last 24h.")
    traffic: AdminAccessTrafficSummary = Field(
        default_factory=AdminAccessTrafficSummary,
        description="14-day daily total visits and distinct-IP unique visitors summary.",
    )


# ── User Feedback & Bug Report Moderation ─────────────────────────

class AdminFeedbackItem(BaseModel):
    """Compact feedback summary item for administrative list views (omits full text blobs)."""

    id: int = Field(..., description="Unique feedback identifier.")
    user_id: Optional[int] = Field(None, description="Authenticated sender user ID, or None for guests.")
    user_role: Optional[UserRole] = Field(None, description="Role of linked user account if authenticated.")
    name: str = Field(..., description="Sender's display or contact name.")
    email: str = Field(..., description="Sender's contact email address.")
    topic: FeedbackTopic = Field(..., description="Feedback category: bug | feature | support | other.")
    message_preview: str = Field(..., description="Truncated preview excerpt of the feedback message.")
    status: FeedbackStatus = Field(..., description="Moderation status: pending | in_progress | resolved | rejected.")
    has_admin_notes: bool = Field(default=False, description="True if internal administrator notes exist.")
    created_at: datetime = Field(..., description="UTC timestamp when feedback was submitted.")
    updated_at: datetime = Field(..., description="UTC timestamp when feedback was last modified.")

    model_config = ConfigDict(from_attributes=True)


class AdminFeedbackListResponse(BaseModel):
    """Paginated list of user feedback records with status breakdown counts."""

    items: list[AdminFeedbackItem] = Field(..., description="Current page of feedback summary items.")
    total_count: int = Field(..., description="Total matching feedback records across all pages.")
    page: int = Field(..., description="Current page number (1-based).")
    limit: int = Field(..., description="Maximum items per page.")
    total_pages: int = Field(..., description="Total pages available.")
    pending_count: int = Field(default=0, description="System-wide count of pending feedbacks.")
    in_progress_count: int = Field(default=0, description="System-wide count of in-progress feedbacks.")
    resolved_count: int = Field(default=0, description="System-wide count of resolved feedbacks.")
    rejected_count: int = Field(default=0, description="System-wide count of rejected feedbacks.")


class AdminFeedbackDetailResponse(BaseModel):
    """Full feedback detail record including complete message and internal admin notes."""

    id: int = Field(..., description="Unique feedback identifier.")
    user_id: Optional[int] = Field(None, description="Authenticated sender user ID, or None for guests.")
    user_email: Optional[str] = Field(None, description="Registered account email if linked to a user.")
    user_full_name: Optional[str] = Field(None, description="Registered account full name if linked to a user.")
    user_role: Optional[UserRole] = Field(None, description="Role tier of linked user account if authenticated.")
    name: str = Field(..., description="Sender's submitted contact name.")
    email: str = Field(..., description="Sender's submitted contact email.")
    topic: FeedbackTopic = Field(..., description="Feedback category: bug | feature | support | other.")
    message: str = Field(..., description="Full feedback or bug report content.")
    status: FeedbackStatus = Field(..., description="Moderation status: pending | in_progress | resolved | rejected.")
    admin_notes: Optional[str] = Field(None, description="Internal processing notes recorded by administrators.")
    created_at: datetime = Field(..., description="UTC timestamp when feedback was submitted.")
    updated_at: datetime = Field(..., description="UTC timestamp when feedback was last modified.")

    model_config = ConfigDict(from_attributes=True)


class FeedbackStatusUpdateRequest(BaseModel):
    """Payload to update moderation status and optional internal notes of a feedback record."""

    status: FeedbackStatus = Field(
        ...,
        description="Target processing status: pending | in_progress | resolved | rejected.",
    )
    admin_notes: Optional[str] = Field(
        default=None,
        max_length=2000,
        description="Optional internal processing notes recorded by the administrator.",
    )

    model_config = ConfigDict(extra="forbid")


# ── Promo Code & Discount Campaign Management ──────────────────────

_PROMO_CODE_PATTERN = re.compile(r"^[A-Z0-9_-]{3,50}$")


def _normalize_utc_dt(value: Optional[datetime]) -> Optional[datetime]:
    """Normalize naive datetimes to UTC for consistent start/expiry comparison."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class AdminPromoCodeCreateRequest(BaseModel):
    """Payload for creating a new promotional discount code."""

    code: str = Field(
        ...,
        min_length=3,
        max_length=50,
        description="Unique promo code string (3-50 chars, A-Z, 0-9, _, -).",
    )
    description: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Optional campaign note visible to administrators.",
    )
    discount_type: PromoDiscountType = Field(
        default=PromoDiscountType.PERCENT,
        description="Discount calculation mode: percent | fixed_vnd.",
    )
    discount_value: int = Field(
        ...,
        ge=1,
        description="Discount amount: 1-100 for percent, or >= 1000 VND for fixed_vnd.",
    )
    max_discount_vnd: Optional[int] = Field(
        default=None,
        ge=1000,
        description="Optional maximum discount cap in VND for percentage promo codes.",
    )
    applicable_plan: PromoPlanScope = Field(
        default=PromoPlanScope.ALL,
        description="Eligible plan scope: all | pro | ultra | pro_monthly | pro_yearly | ultra_monthly | ultra_yearly.",
    )
    max_uses: Optional[int] = Field(
        default=None,
        ge=1,
        description="Optional maximum total redemptions (None = unlimited).",
    )
    per_user_limit: int = Field(
        default=1,
        ge=1,
        le=100,
        description="Maximum redemptions allowed per individual user.",
    )
    starts_at: Optional[datetime] = Field(
        default=None,
        description="Optional UTC start timestamp when the code becomes active.",
    )
    expires_at: Optional[datetime] = Field(
        default=None,
        description="Optional UTC expiration timestamp.",
    )
    is_active: bool = Field(
        default=True,
        description="Initial active toggle state.",
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("code")
    @classmethod
    def validate_and_normalize_code(cls, value: str) -> str:
        normalized = (value or "").strip().upper()
        if not _PROMO_CODE_PATTERN.match(normalized):
            raise ValueError(
                "Mã giảm giá phải dài 3-50 ký tự và chỉ chứa chữ in hoa, số, dấu gạch ngang (-) hoặc gạch dưới (_)."
            )
        return normalized

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @model_validator(mode="after")
    def validate_business_rules(self) -> "AdminPromoCodeCreateRequest":
        if self.discount_type == PromoDiscountType.PERCENT:
            if self.discount_value < 1 or self.discount_value > 100:
                raise ValueError("Mức giảm theo phần trăm phải nằm trong khoảng 1 đến 100.")
        elif self.discount_type == PromoDiscountType.FIXED_VND:
            if self.discount_value < 1000:
                raise ValueError("Mức giảm cố định theo VNĐ phải tối thiểu 1.000đ.")
            self.max_discount_vnd = None

        starts_utc = _normalize_utc_dt(self.starts_at)
        expires_utc = _normalize_utc_dt(self.expires_at)
        if starts_utc is not None and expires_utc is not None and expires_utc <= starts_utc:
            raise ValueError("Thời điểm hết hạn phải lớn hơn thời điểm bắt đầu.")
        return self


class AdminPromoCodeUpdateRequest(BaseModel):
    """Partial update payload for modifying an existing promotional code."""

    description: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Updated campaign description (None clears description).",
    )
    discount_type: Optional[PromoDiscountType] = Field(
        default=None,
        description="Updated discount calculation mode: percent | fixed_vnd.",
    )
    discount_value: Optional[int] = Field(
        default=None,
        ge=1,
        description="Updated discount magnitude.",
    )
    max_discount_vnd: Optional[int] = Field(
        default=None,
        ge=1000,
        description="Updated maximum discount cap in VND (None removes cap).",
    )
    applicable_plan: Optional[PromoPlanScope] = Field(
        default=None,
        description="Updated eligible plan scope.",
    )
    max_uses: Optional[int] = Field(
        default=None,
        ge=1,
        description="Updated total redemption limit (None = unlimited).",
    )
    per_user_limit: Optional[int] = Field(
        default=None,
        ge=1,
        le=100,
        description="Updated per-user redemption limit.",
    )
    starts_at: Optional[datetime] = Field(
        default=None,
        description="Updated start timestamp (None removes start boundary).",
    )
    expires_at: Optional[datetime] = Field(
        default=None,
        description="Updated expiration timestamp (None removes expiry).",
    )
    is_active: Optional[bool] = Field(
        default=None,
        description="Enable or disable this promo code.",
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class AdminPromoCodeItem(BaseModel):
    """Detailed promotional code item returned in administrative listing and mutations."""

    id: int = Field(..., description="Unique promo code ID.")
    code: str = Field(..., description="Normalized uppercase promo code string.")
    description: Optional[str] = Field(None, description="Campaign description.")
    discount_type: PromoDiscountType = Field(..., description="Discount type: percent | fixed_vnd.")
    discount_value: int = Field(..., description="Discount value (% or VND).")
    max_discount_vnd: Optional[int] = Field(None, description="Optional cap in VND for percent codes.")
    applicable_plan: PromoPlanScope = Field(..., description="Target plan scope.")
    max_uses: Optional[int] = Field(None, description="Total redemption cap (None = unlimited).")
    used_count: int = Field(default=0, description="Current redemption count.")
    per_user_limit: int = Field(default=1, description="Max redemptions per user.")
    starts_at: Optional[datetime] = Field(None, description="Optional start timestamp (UTC).")
    expires_at: Optional[datetime] = Field(None, description="Optional expiration timestamp (UTC).")
    is_active: bool = Field(..., description="Administrative active flag.")
    effective_status: Literal["active", "disabled", "scheduled", "expired", "exhausted"] = Field(
        ...,
        description="Computed operational lifecycle status.",
    )
    transactions_count: int = Field(default=0, description="Total payment transactions linked to this code.")
    created_at: datetime = Field(..., description="Creation timestamp (UTC).")
    updated_at: datetime = Field(..., description="Last update timestamp (UTC).")

    model_config = ConfigDict(from_attributes=True)


class AdminPromoCodeListResponse(BaseModel):
    """Paginated promotional code list with global lifecycle summary counters."""

    items: list[AdminPromoCodeItem] = Field(..., description="Current page of promo code items.")
    total_count: int = Field(..., description="Total matching promo codes across all pages.")
    page: int = Field(..., description="Current page number (1-based).")
    limit: int = Field(..., description="Items per page.")
    total_pages: int = Field(..., description="Total available pages.")
    active_count: int = Field(default=0, description="System-wide count of currently active promo codes.")
    disabled_count: int = Field(default=0, description="System-wide count of manually disabled promo codes.")
    scheduled_count: int = Field(default=0, description="System-wide count of scheduled future promo codes.")
    expired_count: int = Field(default=0, description="System-wide count of expired promo codes.")
    exhausted_count: int = Field(default=0, description="System-wide count of exhausted promo codes.")


class AdminPromoCodeDeleteResponse(BaseModel):
    """Outcome of deleting or soft-deactivating a promotional code."""

    id: int = Field(..., description="Target promo code ID.")
    code: str = Field(..., description="Target promo code string.")
    action: Literal["deleted", "deactivated"] = Field(
        ...,
        description="'deleted' when unused, or 'deactivated' when already referenced by transactions.",
    )
    is_active: bool = Field(..., description="Resulting active state (False after deactivation/deletion).")
    transactions_count: int = Field(default=0, description="Number of linked payment transactions.")
