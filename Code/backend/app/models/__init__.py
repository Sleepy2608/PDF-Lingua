"""
PDF-Lingua ORM Models Package
------------------------------
Import all models here so that SQLAlchemy's Base.metadata
can discover them during create_all() at application startup.
"""

from app.models.access_log import UserAccessLog  # noqa: F401
from app.models.document import Document  # noqa: F401
from app.models.feedback import (  # noqa: F401
    Feedback,
    FeedbackStatus,
    FeedbackTopic,
)
from app.models.processing_history import (  # noqa: F401
    ActionType,
    ProcessingHistory,
    ProcessingStatus,
)
from app.models.promo_code import (  # noqa: F401
    PromoCode,
    PromoDiscountType,
    PromoPlanScope,
)
from app.models.subscription import (  # noqa: F401
    PaymentTransaction,
    PricingPlan,
    Subscription,
    seed_pricing_plans,
)
from app.models.user import User, UserRole, seed_default_admin  # noqa: F401

__all__ = [
    "User",
    "UserRole",
    "UserAccessLog",
    "Document",
    "Feedback",
    "FeedbackTopic",
    "FeedbackStatus",
    "ProcessingHistory",
    "ActionType",
    "ProcessingStatus",
    "PricingPlan",
    "Subscription",
    "PaymentTransaction",
    "PromoCode",
    "PromoDiscountType",
    "PromoPlanScope",
    "seed_pricing_plans",
    "seed_default_admin",
]
