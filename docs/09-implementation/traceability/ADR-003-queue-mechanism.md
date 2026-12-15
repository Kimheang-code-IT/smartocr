# ADR-003: Queue mechanism for OCR jobs (D3)

| Field | Value |
|---|---|
| Status | **Proposed**, not approved. D3 stays **Open** (`B-07`) |
| Date | 2026-12-15 |
| Proposed by | Un Vongvechika (@Ladychka); drafted by Claude Code under `DEC-23` |
| Decision owners | Kimheang + Vongvechika (technical); team and supervisor (container topology, C1/D2) |
| Register | `D1-D9_ADR_REGISTER.md` §D3 |

## 1. Context

A submitted job is committed as `queued` (`OcrSubmissionService`, D02). A worker must take exactly one queued job at a time, hold it exclusively while the GPU runs, survive crashes, retry within a budget, and never let a late worker overwrite a newer result.

What already exists (2026-12-15) and **does not depend on the choice below**:
- the attempt step `run_attempt` (D05);
- outcome recording with lease-token fencing, idempotent re-send and all-or-nothing page rows (`AttemptRecorder`, D01-T4…T6, D06 late-write refusal);
- the job schema already has `lease_owner`, `lease_token`, `lease_expires_at`, `next_retry_at`, `attempt_count`, `max_attempts`, the partial index `ix_ocr_jobs_claim (status, next_retry_at) WHERE status = 'queued'`, the partial index `ix_ocr_jobs_lease_expiry WHERE status = 'processing'`, and `ocr_job_attempts`.

What is missing is only **how a worker obtains a job** (claim, D01-T3), lease renewal, and recovery of expired leases (D01-T7).

## 2. Options (those already documented in the D1–D9 register)

| Option | New container / dependency | Fits the 5-container topology (C1) | Notes |
|---|---|---|---|
| **A. PostgreSQL `FOR UPDATE SKIP LOCKED`** | None | Yes | Uses the existing schema and indexes; job state and queue state are the same row, so they cannot disagree |
| B. `pgmq` extension | PostgreSQL extension | Yes, if the extension can be installed on the chosen PostgreSQL | Second copy of job state in queue tables; extension availability unverified |
| C. `procrastinate` | New Python dependency (`B-06`) with its own tables and worker runtime | Yes | Brings its own job model; ours would have to mirror it |
| D. External broker (Celery/RQ + Redis) | **Sixth container** + dependencies | **No** (needs approval under C1/D2) | At-least-once delivery still needs our DB fencing; two sources of truth |

## 3. Recommendation

**Option A**, PostgreSQL `SKIP LOCKED`, for the thesis MVP.

Rationale:
1. **No new container or dependency**, so no C1/D2 topology change and no `B-06` request.
2. **The schema already supports it**: no migration is needed for claiming, renewal or recovery.
3. **One source of truth.** Job status, lease and queue position are one row, so a crash cannot leave the broker and the database disagreeing.
4. **Correctness pieces already exist and are tested**: fencing, idempotent re-send and late-write refusal (`test_d05_attempt_recording_db.py`).
5. **Thesis scale**: tens of documents and a handful of workers, far below the point where polling PostgreSQL becomes a bottleneck.

Trade-offs accepted: polling latency (or `LISTEN/NOTIFY` later), more database connections per worker, no built-in scheduling UI, and no cross-account fairness unless added.

## 4. Design to implement once approved

**Claim (D01-T3), one transaction:**

```sql
UPDATE ocr_jobs
SET status = 'processing', attempt_count = attempt_count + 1,
    lease_owner = :worker_id, lease_token = :new_token,
    lease_expires_at = now() + :lease_seconds * interval '1 second',
    started_at = coalesce(started_at, now()), next_retry_at = NULL, updated_at = now()
WHERE id = (
    SELECT id FROM ocr_jobs
    WHERE status = 'queued'
      AND (next_retry_at IS NULL OR next_retry_at <= now())
      AND attempt_count < max_attempts
    ORDER BY coalesce(next_retry_at, queued_at), id
    FOR UPDATE SKIP LOCKED
    LIMIT 1)
RETURNING id, account_id, document_id, attempt_count, max_attempts, lease_token;
-- plus INSERT INTO ocr_job_attempts (…, attempt_number = attempt_count, worker_id, lease_token)
```

The result is exactly the existing `ClaimedJob`.

- **Renewal (heartbeat):** `UPDATE … SET lease_expires_at = now() + :lease WHERE id = :job AND lease_token = :token AND status = 'processing'`. No row matched means the lease is lost: stop and discard.
- **Recovery (D01-T7):** a periodic sweep over `ix_ocr_jobs_lease_expiry`: `processing` with `lease_expires_at < now()` → `queued`, lease cleared, attempt row `outcome = 'lease_expired'`. Clearing the token is what makes the old worker's later write fail fencing.
- **Budget on recovery (gap `F-D06-01`):** if `attempt_count >= max_attempts`, recovery must go to `failed`, not `queued`. Otherwise the job is never claimable again. The drafted D01 table has no lease-expiry → `failed` row; **the table needs this transition added** (or an equivalent rule) when D3 is approved.
- **Times:** always the database clock (`now()`), never the worker's.
- **Lease length** must exceed the inference timeout plus a renewal margin. Both values are pending (Kimheang's inference adapter timeouts; D04).

## 5. Risks

| Risk | Mitigation |
|---|---|
| Inference longer than the lease → two workers on one job | Renewal heartbeat; fencing already rejects the loser's write |
| Worker crash after commit, before acknowledgement | Idempotent re-send (tested) |
| A tenant floods the queue (no fairness) | Accept for MVP, or add per-account ordering later |
| Polling load | Back-off polling interval; `LISTEN/NOTIFY` optional |
| Long transaction across inference | None by design: claim and record are separate short transactions (tested: no transaction during `run_attempt`) |

## 6. Acceptance criteria (evidence to close D3)

1. N concurrent workers × M jobs: each job claimed **exactly once per attempt**, all completed (two-connection and multi-thread tests on PostgreSQL).
2. Killing a worker mid-attempt: after lease expiry the job is reclaimed, the old worker's late write is refused, and only one result set exists.
3. Retry: the delay is honoured (`next_retry_at`); budget exhaustion ends in `failed`, including via recovery (`F-D06-01`).
4. No claim while `next_retry_at` is in the future.
5. Supervisor/team approval recorded in the register; ADR status changed to **Approved** by its owners, not by the agent.

## 7. Consequences

When approved, the remaining work is one small module (claim, renew, recover) plus a worker loop. Upload → job → claim → `run_attempt` → `AttemptRecorder` then runs end to end. If a broker (D) is chosen instead, the claim module changes, but `ClaimedJob`, `run_attempt`, `AttemptRecorder` and their tests stay.

## 8. Owner's preference and evaluation (added 2026-12-15, `DEC-24`)

**Recorded preference (Vongvechika, session brief, 2026-12-15):** a PostgreSQL-backed durable queue using row-level locking, lease tokens, attempt numbers, heartbeat renewal and expired-lease recovery, put to the team as a recommendation. This is the student's **technical preference, not a team or supervisor approval**. The status stays **Proposed**.

The preference was checked against this ADR, item by item:

| Element of the preference | Where in this ADR | Already built (no D3 needed) |
|---|---|---|
| Durable queue in PostgreSQL | §3, option A (`ocr_jobs` is the queue) | Jobs, attempts and results tables (rev. 0003) |
| Row-level locking | §4 claim: `FOR UPDATE SKIP LOCKED` | Recording locks the job row `FOR UPDATE` |
| Lease tokens | §4 claim issues a fresh `lease_token` | Fencing on write (`attempts.py`, tests d05_db_10/11) |
| Attempt numbers | §4 claim increments `attempt_count`, opens the attempt row | Recorder requires `attempt_count == attempt_number` |
| Heartbeat renewal | §4 renewal | Not built (D3) |
| Expired-lease recovery | §4 recovery (D01-T7) | Not built (D3) |

**Result:** the preference matches option A as written. No part of it needs a broker, a new dependency or a sixth container.

### 8.1 Proposed rule for `F-D06-01` (a final attempt whose lease expires)

An expired final attempt needs a defined end state. Without one, a job that reaches its budget through recovery stays `queued` and can never be claimed. Proposed rule, for the D3 decision:

| Case | Job | Attempt row | Proposed `error_code` |
|---|---|---|---|
| `processing`, lease expired, `attempt_count < max_attempts` | → `queued` (D01-T7), lease cleared, `next_retry_at` per backoff | `outcome='lease_expired'`, `finished_at=now()` | `lease_expired` |
| `processing`, lease expired, `attempt_count >= max_attempts` | → **`failed`** (new drafted row "T7b", trigger `lease_expired_exhausted`), lease cleared, `finished_at=now()` | `outcome='lease_expired'`, `finished_at=now()` | `lease_expired` |

Both run in one short transaction per job, guarded by `status='processing' AND lease_expires_at < now()` under `FOR UPDATE SKIP LOCKED`. A worker that wakes up late then fails fencing (token cleared) and gets `StaleAttempt`.

**Not done before approval:** T7b is not added to `lifecycle.py`, and no claim/renew/recover code exists. The `outcome` value `lease_expired` also needs the attempt-outcome vocabulary review (`ocr_job_attempts.outcome` has no CHECK yet).
