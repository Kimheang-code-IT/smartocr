# ADR-003: Queue mechanism for OCR jobs (D3)

| Field | Value |
|---|---|
| Status | **Proposed.** Implemented on the owner's approval (`DEC-32`, 2026-12-23, see §10). No team or supervisor approval is recorded, so D3 stays **Open** (`B-07`) |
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

## 9. Readiness review and implementation guide (added 2026-12-17, `DEC-27`)

**Status unchanged: Proposed.** No D3 approval is recorded, and `B-09` is open, so nothing below is implemented. This section is the material the student needs to build the queue **after** approval. It was checked against the live code at `5d30398`.

### 9.1 Review of §4 against the code

| # | Finding | Recommendation |
|---|---|---|
| Q-01 | The claim is the **only statement that is not account-scoped**: a worker serves every account. It is not covered by the E05 audit's "every statement is scoped" rule | Make it an explicit, reviewed exception: it runs only under the worker identity (A02 `get_document_for_worker` row), and everything after the claim is scoped by `ClaimedJob.account_id` (already true in `attempts.py`) |
| Q-02 | `ClaimedJob` has no `storage_key` or `mime_type`, so `pages_for(claimed)` cannot find the file without another read. A02 §10 drafted `storage_key` and `page_count` in `ClaimedJob` | Have the claim `JOIN documents` (same transaction, `d.account_id = j.account_id`) and return `storage_key` and `mime_type`; add them to `ClaimedJob` then. The recorder already checks the document id (`F-ISO-01`) |
| Q-03 | A job whose document was **trashed** after submission is still claimable | Decide: (a) process anyway (trash is reversible; recommended, simplest), or (b) end as `failed` with `document_trashed` at claim time. Needs the owner and Kimheang |
| Q-04 | §4 renewal checks `id`, `lease_token` and `status` only | Also check `account_id` and `attempt_count = :attempt_number`, the same fence as recording |
| Q-05 | §4 recovery says "→ `queued`" but does not set `next_retry_at` | Use the same backoff as T5 (`lifecycle.retry_backoff_seconds`) so a crashing document does not loop at full speed; T7b (§8.1) when the budget is spent |
| Q-06 | `ix_ocr_jobs_claim (status, next_retry_at) WHERE status='queued'` does not cover `ORDER BY coalesce(next_retry_at, queued_at), id` | Fine at thesis scale (a sort over queued rows); capture `EXPLAIN ANALYZE` on synthetic volume before claiming anything about performance |
| Q-07 | Worker shutdown and interruption are not covered in §4 | See §9.3. No new state is needed: an interrupted attempt is recovered through lease expiry |
| Q-08 | `ocr_job_attempts.outcome` has no CHECK; values in use are `completed`, `retry`, `failed`, plus `lease_expired` proposed | Add the vocabulary to the schema review (`B-04`) |

### 9.2 Code to write after approval (student-authored)

All new code goes in `app/modules/ocr/queue.py` and `backend/worker/main.py`.

| Function | Transaction | Notes |
|---|---|---|
| `claim_next(session, *, worker_id, lease_seconds) -> ClaimedJob \| None` | One short unit of work: §4 `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED LIMIT 1)` + `INSERT` attempt row; `validate_transition("queued", "processing", trigger="claim_acquired_lease")` | `gen_random_uuid()` is built into PostgreSQL 13+; returns the fields of `ClaimedJob` (+ Q-02) |
| `renew(session, claimed, *, lease_seconds) -> bool` | Own short unit of work; `False` = lease lost | Q-04 guards |
| `recover_expired(session, *, limit, policy) -> int` | One unit of work per batch; `FOR UPDATE SKIP LOCKED` over `ix_ocr_jobs_lease_expiry` | T7 (requeue with backoff) or T7b (fail, `lease_expired`); attempt row `finished_at`, `outcome='lease_expired'`. Add T7b to `lifecycle.ALLOWED_TRANSITIONS` and its test |
| Worker loop (`worker/main.py`) | No transaction across inference (unchanged rule) | Below |

Worker loop, step by step:

1. Every `recovery_interval`: `recover_expired`.
2. `claim_next`. If none: sleep `poll_interval` (with jitter), then go to step 1.
3. Start a heartbeat that calls `renew` every `lease_seconds / 3`, on **its own** connection and unit of work. If `renew` returns `False`, set an "abandon" flag.
4. `process_claimed_job(claimed, pages_for=…, engine=…, policy=…, uow_factory=…)`. That step and the recorder already exist and are tested.
5. `StaleAttempt` / `ConflictingReplay`: log the job id and the code only, then continue. Anything else: log and continue. The lease expires and recovery takes over.
6. Stop the heartbeat; go to step 1.

### 9.3 Shutdown and interruption

| Event | Behaviour (no new state) |
|---|---|
| SIGTERM / SIGINT | Stop claiming; let the current attempt finish up to a grace period; exit. Past the grace period, exit anyway: the lease expires and recovery requeues the job (or fails it, T7b) |
| Process killed or crashed mid-inference | Nothing was written; recovery handles it after the lease expires |
| Crash after the recording commit, before acknowledging | The job is already final; a re-send is idempotent or `ConflictingReplay` (tested) |
| Database down while recording | The unit of work rolls back; the lease expires; recovery |
| Heartbeat lost (network) | `renew` fails → abandon flag → the result is discarded; if it is recorded anyway, fencing refuses it (tested) |

### 9.4 Tests to write with it (on `scripts/run_db_tests.py`)

1. Two connections claim concurrently: each gets a different job, never the same one (SKIP LOCKED).
2. A job with `next_retry_at` in the future is not claimed.
3. A job at its budget is not claimed.
4. `renew` with a wrong token or attempt returns `False` and changes nothing.
5. An expired lease under budget → `queued` with backoff; at budget → `failed`, `lease_expired` (T7b).
6. A late worker after recovery → `StaleAttempt` (reuse `d05_db_11`'s shape).
7. A claim returns `storage_key` and `mime_type` from the same account (Q-02).
8. A trashed document follows the Q-03 decision.
9. The loop stops claiming on a shutdown signal (unit test with a fake clock/engine).

### 9.5 Values still pending (D04, Kimheang)

`lease_seconds`, the heartbeat interval, `poll_interval`, `recovery_interval`, the shutdown grace period, and the engine timeout per page. The lease must exceed the per-page engine timeout plus a renewal margin.

## 10. Implementation (added 2026-12-23, `DEC-32`)

Option A is built. Record: `backend/D03-D04-D06-queue-worker-2026-12-23.md`. Sections 1 to 9 are kept as written, including their "not built" wording.

**Who approved what**

| Person | Position | Source |
|---|---|---|
| Vongvechika (owner) | Approved building it, not as a draft | `DEC-32` |
| Kimheang | Supports a PostgreSQL queue and proposed the lease values; says the ADR must still be finalized with the team and supervisor. Has not reviewed this code | `DEC-29` |
| Team | No approval recorded | |
| Supervisor | No approval recorded | |

**Answers to §9.1:** Q-01 accepted as an exception. Q-02 done. Q-03 option (a), process anyway. Q-04 done. Q-05 done. Q-06 not measured. Q-07 done as in §9.3. Q-08 open (needs a migration).

**Differences from §4 and §9:** the claim locks and then updates, in one transaction, instead of one combined statement. An attempt also has a deadline, because a heartbeat alone would keep a stuck job alive forever.

**Acceptance criteria (§6):** 1 to 4 passed for the stated tests (`evidence-index/2026-12-23-D03-D06-queue-pytest.md`). 5, approval by the team and supervisor, is open.
