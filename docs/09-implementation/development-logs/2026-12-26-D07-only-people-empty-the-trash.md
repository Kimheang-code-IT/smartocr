# Development log: 2026-12-26, only people empty the trash

**Owner:** Un Vongvechika (@Ladychka)
**AI assistance:** Claude Opus 5.6 wrote the code, tests and records under `DEC-37`. **The owner has not reviewed this code yet.**

## Actions
1. Compared the owner's rule with the application. Three things did not match: a trashed folder with content could not be deleted, there was no "Empty trash", and Settings promised automatic deletion.
2. Changed the backend and removed the automatic emptying of 2026-12-25.
3. Changed four places in Kimheang's frontend: the Trash page, Settings, the API contract with both adapters, and their tests.

## Result
734 backend tests and 295 frontend tests passed on a Linux copy, and the flow works in Chrome (`EV-2026-12-26-TRASH`). Local commit, not pushed.

## Next
Kimheang: review the frontend changes. Owner: section H of the review checklist.
