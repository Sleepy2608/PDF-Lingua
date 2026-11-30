"""
Feedback ORM Model
------------------
Defines the `feedbacks` table schema for storing user bug reports, feature
requests, support inquiries, and general feedback submitted in PDF-Lingua.

Columns
-------
id          : Integer primary key (auto-increment).
user_id     : Optional foreign key to `users.id` (NULL for guest submissions).
name        : Sender's display or contact name.
email       : Sender's contact email address.
topic       : Enum(bug | feature | support | other) - feedback category.
message     : Detailed feedback or bug report content.
status      : Enum(pending | in_progress | resolved | rejected) - moderation status.
admin_notes : Optional internal notes recorded by administrators.
created_at  : UTC timestamp when the feedback was submitted.
updated_at  : UTC timestamp when the feedback was last updated.
"""

import enum
from datetime import datetime, timezone

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.core.database import Base


class FeedbackTopic(str, enum.Enum):
    """Supported categories for user feedback and bug reports."""

    BUG = "bug"
    FEATURE = "feature"
    SUPPORT = "support"
    OTHER = "other"


class FeedbackStatus(str, enum.Enum):
    """Lifecycle states for administrative feedback processing."""

    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    REJECTED = "rejected"


class Feedback(Base):
    """SQLAlchemy ORM model for the `feedbacks` table."""

    __tablename__ = "feedbacks"

    # ── Primary Key ─────────────────────────────────────────────────────────
    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True, autoincrement=True)

    # ── Optional Authenticated Sender ───────────────────────────────────────
    user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        default=None,
        index=True,
        comment="Authenticated user ID if submitted while logged in; NULL for guests.",
    )

    # ── Sender & Content Details ────────────────────────────────────────────
    name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
        comment="Sender's display or contact name.",
    )
    email: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        index=True,
        comment="Sender's contact email address (stored lower-cased).",
    )
    topic: Mapped[FeedbackTopic] = mapped_column(
        Enum(
            FeedbackTopic,
            name="feedback_topic",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=FeedbackTopic.SUPPORT,
        server_default=FeedbackTopic.SUPPORT.value,
        index=True,
        comment="Feedback topic: bug | feature | support | other.",
    )
    message: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        comment="Detailed feedback or bug report message.",
    )

    # ── Moderation Lifecycle ────────────────────────────────────────────────
    status: Mapped[FeedbackStatus] = mapped_column(
        Enum(
            FeedbackStatus,
            name="feedback_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=FeedbackStatus.PENDING,
        server_default=FeedbackStatus.PENDING.value,
        index=True,
        comment="Processing status: pending | in_progress | resolved | rejected.",
    )
    admin_notes: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
        default=None,
        comment="Internal moderation notes recorded by administrators.",
    )

    # ── Audit Timestamps ────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
        comment="UTC timestamp when the feedback was submitted.",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        comment="UTC timestamp when the feedback record was last updated.",
    )

    # ── Validators & Relationships ──────────────────────────────────────────
    @validates("email")
    def normalise_email(self, _key: str, email: str) -> str:
        """Fold contact email to lowercase and strip surrounding whitespace."""
        return email.strip().lower()

    user = relationship("User")

    def __repr__(self) -> str:
        topic_val = self.topic.value if isinstance(self.topic, FeedbackTopic) else self.topic
        status_val = self.status.value if isinstance(self.status, FeedbackStatus) else self.status
        return (
            f"<Feedback id={self.id} user_id={self.user_id} "
            f"topic={topic_val!r} status={status_val!r}>"
        )
