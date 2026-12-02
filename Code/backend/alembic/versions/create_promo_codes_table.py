"""Create promo_codes table and add promo reconciliation columns to payment_transactions

Revision ID: create_promo_codes_table
Revises: add_result_path_histories
Create Date: 2026-12-03 00:35:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'create_promo_codes_table'
down_revision: Union[str, None] = 'add_result_path_histories'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PROMO_TABLE = 'promo_codes'
TX_TABLE = 'payment_transactions'


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table(PROMO_TABLE):
        op.create_table(
            PROMO_TABLE,
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column('code', sa.String(length=50), nullable=False),
            sa.Column('description', sa.String(length=255), nullable=True),
            sa.Column('discount_type', sa.String(length=20), nullable=False, server_default='percent'),
            sa.Column('discount_value', sa.Integer(), nullable=False),
            sa.Column('max_discount_vnd', sa.Integer(), nullable=True),
            sa.Column('applicable_plan', sa.String(length=50), nullable=False, server_default='all'),
            sa.Column('max_uses', sa.Integer(), nullable=True),
            sa.Column('used_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('per_user_limit', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('starts_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index('ix_promo_codes_id', PROMO_TABLE, ['id'], unique=False)
        op.create_index('ix_promo_codes_code', PROMO_TABLE, ['code'], unique=True)
        op.create_index('ix_promo_codes_expires_at', PROMO_TABLE, ['expires_at'], unique=False)
        op.create_index('ix_promo_codes_is_active', PROMO_TABLE, ['is_active'], unique=False)
        op.create_index('idx_promo_codes_active_expires', PROMO_TABLE, ['is_active', 'expires_at'], unique=False)

    if inspector.has_table(TX_TABLE):
        existing_cols = {col['name'] for col in inspector.get_columns(TX_TABLE)}
        if 'promo_code_id' not in existing_cols:
            op.add_column(TX_TABLE, sa.Column('promo_code_id', sa.Integer(), nullable=True))
            op.create_index('ix_payment_transactions_promo_code_id', TX_TABLE, ['promo_code_id'], unique=False)
        if 'promo_code_snapshot' not in existing_cols:
            op.add_column(TX_TABLE, sa.Column('promo_code_snapshot', sa.String(length=50), nullable=True))
        if 'original_amount_vnd' not in existing_cols:
            op.add_column(TX_TABLE, sa.Column('original_amount_vnd', sa.Integer(), nullable=True))
        if 'discount_amount_vnd' not in existing_cols:
            op.add_column(
                TX_TABLE,
                sa.Column('discount_amount_vnd', sa.Integer(), nullable=False, server_default='0'),
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if inspector.has_table(TX_TABLE):
        existing_cols = {col['name'] for col in inspector.get_columns(TX_TABLE)}
        existing_indexes = {idx['name'] for idx in inspector.get_indexes(TX_TABLE)}
        if 'ix_payment_transactions_promo_code_id' in existing_indexes:
            op.drop_index('ix_payment_transactions_promo_code_id', table_name=TX_TABLE)
        for col_name in ('discount_amount_vnd', 'original_amount_vnd', 'promo_code_snapshot', 'promo_code_id'):
            if col_name in existing_cols:
                op.drop_column(TX_TABLE, col_name)

    if inspector.has_table(PROMO_TABLE):
        op.drop_table(PROMO_TABLE)
