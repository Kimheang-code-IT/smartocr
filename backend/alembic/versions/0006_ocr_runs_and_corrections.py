"""OCR runs, job options and corrections (DEC-33)

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-25

PROVISIONAL. A retry by the user is a new job that points to the failed one, and
a correction is stored next to the OCR result instead of over it. Existing jobs
become run number 1. Generated with autogenerate, then checked by hand: the CHECK
on ``run_number`` was added here.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0006'
down_revision: str | None = '0005'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('extraction_corrections',
    sa.Column('job_id', sa.Uuid(), nullable=False),
    sa.Column('account_id', sa.Uuid(), nullable=False),
    sa.Column('fields', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('updated_by', sa.Uuid(), nullable=True),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("jsonb_typeof(fields) = 'object'", name=op.f('ck_extraction_corrections_fields_is_object')),
    sa.ForeignKeyConstraint(['job_id', 'account_id'], ['ocr_jobs.id', 'ocr_jobs.account_id'], name='fk_extraction_corrections_job_id_account_id_ocr_jobs', ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('job_id', name=op.f('pk_extraction_corrections'))
    )
    op.add_column('ocr_jobs', sa.Column('run_number', sa.Integer(), server_default=sa.text('1'), nullable=False))
    op.add_column('ocr_jobs', sa.Column('previous_job_id', sa.Uuid(), nullable=True))
    op.add_column('ocr_jobs', sa.Column('options', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.create_foreign_key('fk_ocr_jobs_previous_job_id_ocr_jobs', 'ocr_jobs', 'ocr_jobs', ['previous_job_id'], ['id'], ondelete='SET NULL')
    op.create_index('ix_ocr_jobs_previous_job_id', 'ocr_jobs', ['previous_job_id'], unique=False)
    op.create_check_constraint('run_number_positive', 'ocr_jobs', 'run_number >= 1')


def downgrade() -> None:
    op.drop_constraint('run_number_positive', 'ocr_jobs', type_='check')
    op.drop_index('ix_ocr_jobs_previous_job_id', table_name='ocr_jobs')
    op.drop_constraint('fk_ocr_jobs_previous_job_id_ocr_jobs', 'ocr_jobs', type_='foreignkey')
    op.drop_column('ocr_jobs', 'options')
    op.drop_column('ocr_jobs', 'previous_job_id')
    op.drop_column('ocr_jobs', 'run_number')
    op.drop_table('extraction_corrections')
