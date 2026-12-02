"""
Promo Code ORM Model
--------------------
Defines the `promo_codes` table used for discount campaigns on Pro and Ultra
subscription plans, together with discount type and plan scope enums.
"""

import enum
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class PromoDiscountType(str, enum.Enum):
    """Supported discount calculation modes for promo codes."""

    PERCENT = "percent"
    FIXED_VND = "fixed_vnd"


class PromoPlanScope(str, enum.Enum):
    """Subscription plan scopes eligible for a promo code."""

    ALL = "all"
    PRO = "pro"
    ULTRA = "ultra"
    PRO_MONTHLY = "pro_monthly"
    PRO_YEARLY = "pro_yearly"
    ULTRA_MONTHLY = "ultra_monthly"
    ULTRA_YEARLY = "ultra_yearly"


class PromoCode(Base):
    """SQLAlchemy ORM model for the `promo_codes` table."""

    __tablename__ = "promo_codes"
    __table_args__ = (
        Index("idx_promo_codes_active_expires", "is_active", "expires_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, autoincrement=True)
    code: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
        comment="Normalized uppercase promotional code (e.g. SALE25).",
    )
    description: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
        default=None,
        comment="Optional campaign description shown to administrators.",
    )
    discount_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=PromoDiscountType.PERCENT.value,
        server_default=PromoDiscountType.PERCENT.value,
        comment="Discount calculation type: percent | fixed_vnd.",
    )
    discount_value: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        comment="Discount magnitude: 1-100 for percent, or amount in VND for fixed_vnd.",
    )
    max_discount_vnd: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
        default=None,
        comment="Optional maximum discount cap in VND for percentage promo codes.",
    )
    applicable_plan: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default=PromoPlanScope.ALL.value,
        server_default=PromoPlanScope.ALL.value,
        comment="Target plan scope: all | pro | ultra | pro_monthly | pro_yearly | ultra_monthly | ultra_yearly.",
    )
    max_uses: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
        default=None,
        comment="Maximum total redemptions allowed across all users (None = unlimited).",
    )
    used_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
        comment="Number of times this promo code has been redeemed.",
    )
    per_user_limit: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default="1",
        comment="Maximum redemptions permitted per individual user account.",
    )
    starts_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
        comment="Optional UTC timestamp when the promo code becomes valid.",
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
        index=True,
        comment="Optional UTC timestamp after which the promo code is expired.",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="1",
        index=True,
        comment="Administrative on/off toggle for the promo code.",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        comment="UTC timestamp when the promo code was created.",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        comment="UTC timestamp of the last modification.",
    )

    transactions = relationship("PaymentTransaction", back_populates="promo_code")

    @staticmethod
    def _ensure_utc(dt: datetime | None) -> datetime | None:
        """Normalize naive datetimes (such as SQLite round-trips) to UTC."""
        if dt is None:
            return None
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)

    def applies_to_plan(self, plan_code: str) -> bool:
        """Return True when this promo code is eligible for the given pricing plan code."""
        normalized_plan = (plan_code or "").strip().lower()
        scope = (self.applicable_plan or PromoPlanScope.ALL.value).strip().lower()
        if scope == PromoPlanScope.ALL.value:
            return True
        if scope == PromoPlanScope.PRO.value:
            return normalized_plan.startswith("pro_")
        if scope == PromoPlanScope.ULTRA.value:
            return normalized_plan.startswith("ultra_")
        return normalized_plan == scope

    def compute_effective_status(self, now: datetime | None = None) -> str:
        """
        Derive the operational lifecycle status for administrative display and filtering.

        Precedence: disabled -> expired -> exhausted -> scheduled -> active.
        """
        if not self.is_active:
            return "disabled"

        ref_now = self._ensure_utc(now) or datetime.now(timezone.utc)
        expires_utc = self._ensure_utc(self.expires_at)
        if expires_utc is not None and ref_now > expires_utc:
            return "expired"

        if self.max_uses is not None and int(self.used_count or 0) >= int(self.max_uses):
            return "exhausted"

        starts_utc = self._ensure_utc(self.starts_at)
        if starts_utc is not None and ref_now < starts_utc:
            return "scheduled"

        return "active"

    def __repr__(self) -> str:
        return (
            f"<PromoCode id={self.id} code={self.code!r} "
            f"type={self.discount_type!r} value={self.discount_value} active={self.is_active}>"
        )
