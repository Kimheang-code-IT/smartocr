"""Timing settings of the OCR worker (V2.0 D04), read from ``OCR_WORKER_*``."""

from __future__ import annotations

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="OCR_WORKER_", env_file=".env", extra="ignore", frozen=True
    )

    # Proposed by Kimheang (DEC-29), together with 120 s of inference per page
    # and 3 attempts. Those two are set elsewhere: the page timeout belongs to
    # the engine adapter, the attempts to ``JobPolicy``.
    lease_seconds: float = Field(default=180, gt=0)
    heartbeat_seconds: float = Field(default=30, gt=0)

    # Starting values chosen in DEC-32; adjust them after real measurements.
    poll_seconds: float = Field(default=2, gt=0)
    recovery_seconds: float = Field(default=30, gt=0)
    recovery_batch: int = Field(default=20, ge=1)
    # Approved starting values (AD-17), to be confirmed with large PDF files.
    #: Longest time one attempt may take.
    attempt_deadline_seconds: float = Field(default=300, gt=0)
    #: Jobs of one account that may run at the same time, over all workers.
    max_jobs_per_account: int = Field(default=2, ge=1)
    #: How long a stopping worker waits for its current job.
    shutdown_grace_seconds: float = Field(default=120, ge=0)

    # Cleaning of deleted files and old OCR runs (housekeeping.py, DEC-33).
    cleanup_seconds: float = Field(default=60, gt=0)
    cleanup_batch: int = Field(default=100, ge=1)
    cleanup_max_attempts: int = Field(default=10, ge=1)
    #: Waits for an upload whose COMMIT was still running when it gave up.
    cleanup_min_age_seconds: float = Field(default=300, ge=0)

    #: Delete documents for good after the owner's ``trashDays`` (DEC-34). Off until
    #: the team decides OD-08, which recommends emptying the trash by hand only.
    empty_trash: bool = False

    @model_validator(mode="after")
    def _lease_survives_missed_heartbeats(self) -> WorkerSettings:
        if self.lease_seconds < 3 * self.heartbeat_seconds:
            raise ValueError(
                "lease_seconds must be at least 3 x heartbeat_seconds, so that one "
                "or two failed renewals do not lose the job"
            )
        return self
