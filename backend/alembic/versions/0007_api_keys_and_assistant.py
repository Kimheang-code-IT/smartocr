"""API keys, API usage and assistant conversations (DEC-33)

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-25

PROVISIONAL. Tables behind the frontend's API and Assistant screens. A key is
stored as a hash only. Generated with autogenerate, then checked by hand.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0007'
down_revision: str | None = '0006'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('api_keys',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('account_id', sa.Uuid(), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=False),
    sa.Column('label', sa.Text(), nullable=False),
    sa.Column('prefix', sa.Text(), nullable=False),
    sa.Column('secret_sha256', sa.String(length=64), nullable=False),
    sa.Column('scopes', postgresql.ARRAY(sa.Text()), nullable=False),
    sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('length(btrim(label)) > 0', name=op.f('ck_api_keys_label_not_blank')),
    sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], name='fk_api_keys_account_id_accounts', ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name='fk_api_keys_created_by_users', ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_api_keys')),
    sa.UniqueConstraint('id', 'account_id', name='uq_api_keys_id_account_id'),
    sa.UniqueConstraint('secret_sha256', name='uq_api_keys_secret_sha256')
    )
    op.create_index('ix_api_keys_account_id', 'api_keys', ['account_id'], unique=False)
    op.create_index('ix_api_keys_created_by', 'api_keys', ['created_by'], unique=False)
    op.create_table('assistant_threads',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('account_id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('document_id', sa.Uuid(), nullable=True),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], name='fk_assistant_threads_account_id_accounts', ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='fk_assistant_threads_user_id_users', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_assistant_threads'))
    )
    op.create_index('ix_assistant_threads_user_id_updated_at', 'assistant_threads', ['user_id', 'updated_at'], unique=False)
    op.create_table('assistant_messages',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('thread_id', sa.Uuid(), nullable=False),
    sa.Column('role', sa.Text(), nullable=False),
    sa.Column('text', sa.Text(), nullable=False),
    sa.Column('document_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('clock_timestamp()'), nullable=False),
    sa.CheckConstraint("role IN ('user','assistant')", name=op.f('ck_assistant_messages_role')),
    sa.ForeignKeyConstraint(['thread_id'], ['assistant_threads.id'], name='fk_assistant_messages_thread_id_assistant_threads', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_assistant_messages'))
    )
    op.create_index('ix_assistant_messages_thread_id_created_at', 'assistant_messages', ['thread_id', 'created_at'], unique=False)
    op.create_table('usage_events',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('account_id', sa.Uuid(), nullable=False),
    sa.Column('api_key_id', sa.Uuid(), nullable=False),
    sa.Column('at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('method', sa.Text(), nullable=False),
    sa.Column('endpoint', sa.Text(), nullable=False),
    sa.Column('response_status', sa.Integer(), nullable=True),
    sa.Column('latency_ms', sa.Integer(), nullable=True),
    sa.ForeignKeyConstraint(['api_key_id', 'account_id'], ['api_keys.id', 'api_keys.account_id'], name='fk_usage_events_api_key_id_account_id_api_keys', ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_usage_events'))
    )
    op.create_index('ix_usage_events_account_id_at', 'usage_events', ['account_id', 'at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_usage_events_account_id_at', table_name='usage_events')
    op.drop_table('usage_events')
    op.drop_index('ix_assistant_messages_thread_id_created_at', table_name='assistant_messages')
    op.drop_table('assistant_messages')
    op.drop_index('ix_assistant_threads_user_id_updated_at', table_name='assistant_threads')
    op.drop_table('assistant_threads')
    op.drop_index('ix_api_keys_created_by', table_name='api_keys')
    op.drop_index('ix_api_keys_account_id', table_name='api_keys')
    op.drop_table('api_keys')
