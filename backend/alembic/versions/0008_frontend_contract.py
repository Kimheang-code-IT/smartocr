"""Open workspace, password reset, shared settings and assistant actions (DEC-35)

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-25

PROVISIONAL. What the frontend of main a675d03 needs. It only adds tables and columns, so
existing rows stay as they are. Generated with autogenerate, then checked by hand.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0008'
down_revision: str | None = '0007'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('password_resets',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('code_hash', sa.Text(), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('failed_attempts', sa.SmallInteger(), server_default=sa.text('0'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='fk_password_resets_user_id_users', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', name=op.f('pk_password_resets'))
    )
    op.create_table('shared_settings',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('account_id', sa.Uuid(), nullable=True),
    sa.Column('name', sa.Text(), nullable=False),
    sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], name='fk_shared_settings_account_id_accounts', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_shared_settings')),
    sa.UniqueConstraint('account_id', 'name', name='uq_shared_settings_account_id_name', postgresql_nulls_not_distinct=True)
    )
    op.add_column('assistant_messages', sa.Column('action', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True))
    op.add_column('assistant_messages', sa.Column('extras', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True))
    op.add_column('assistant_messages', sa.Column('rating', sa.Text(), nullable=True))
    op.create_check_constraint(op.f('ck_assistant_messages_rating'), 'assistant_messages', "rating IN ('up','down')")
    op.add_column('user_sessions', sa.Column('active_account_id', sa.Uuid(), nullable=True))
    op.create_foreign_key('fk_user_sessions_active_account_id_accounts', 'user_sessions', 'accounts', ['active_account_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    op.drop_constraint('fk_user_sessions_active_account_id_accounts', 'user_sessions', type_='foreignkey')
    op.drop_column('user_sessions', 'active_account_id')
    op.drop_column('assistant_messages', 'rating')
    op.drop_column('assistant_messages', 'extras')
    op.drop_column('assistant_messages', 'action')
    op.drop_table('shared_settings')
    op.drop_table('password_resets')
