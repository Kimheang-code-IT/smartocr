# Development log: 2026-12-25, trash retention and OCR limits

**Owner:** Un Vongvechika (@Ladychka)
**AI assistance:** Claude Opus 5.6 wrote the code, tests and records under `DEC-34`. **The owner has not reviewed this code yet.**

## Actions
1. Compared the approved decisions with the worker. The trash setting had no effect, and two limits of `AD-17` were not enforced.
2. Built the emptying of the trash, switched off, because `OD-08` is open.
3. Added the limit of two processing jobs per account and changed the attempt limit to 300 seconds.

## Result
681 tests passed on a Linux copy (`EV-2026-12-25-LIMITS`). Local commit, not pushed.

## Next
Team: decide `OD-08`. Owner: section H of the review checklist.
