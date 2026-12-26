# Code review checklist — student line-by-line review (2026-12-23)

Owner: Un Vongvechika (@Ladychka). This is **your** review, not an AI summary.
For each file: read it top to bottom, then answer the questions out loud without
the code. If an answer is "because the AI wrote it", that line is not reviewed
yet. Record anything you had to fix in the slice's record.

## A. Shared foundation

`app/shared/context.py`, `app/shared/errors.py`, `app/shared/pagination.py`
1. Why can a repository not take a bare `account_id`? What does `Scope` prevent at the type level?
2. Why is `ContextError` not a `DomainError`? What would go wrong if the route mapped it to 400?
3. Show where one error carries `details`, and explain who consumes it (route) and why the message never contains an id.
4. Why is `max_page_size` required instead of defaulted? Which decision is still open?

`app/db/session.py`, `app/db/uow.py`
5. Trace what commits in `with UnitOfWork(...)`, and what happens on an exception.
6. Why does the test suite run `alembic downgrade base` before each DB test? Which guard decides the target is safe?

## B. Documents and folders (your layer)

`app/modules/documents/service.py`, `folder_service.py`
7. Walk through `trash_folders`: authorization, transaction, rollback path, and the return value.
8. Why is the owner of a new folder `actor.user_id`, and why is an API-key actor refused?
9. In `move_folders`, what is checked before the transaction, and what makes a batch all-or-nothing?
10. `folder_service.py` does not roll back manually — explain why it does not need to.
11. Folder `restore` refuses instead of renaming on a name clash. Which layer raises it, and which error type reaches the caller?
12. Why is folder rename last-write-wins? What column would fix it, and who must approve that?

`app/modules/documents/folder_repository.py`
13. Why does `move` check the *target's ancestors* rather than the moved folder's descendants?
14. What does the per-account advisory lock stop, and what does it *not* guarantee (hash collisions)?
15. Trace the trash/restore timestamp rule: what does it protect that "restore everything" would break?

`app/modules/documents/upload_service.py`, `app/shared/storage/upload.py`
16. Why is the storage key built from `actor.account_id` and not from the file name?
17. What is the crash window between `put` and commit, and why is it not fixed here?
18. Why can uploads with an API key not be created yet?

## C. OCR

`app/modules/ocr/processing.py`, `app/modules/ocr/attempts.py`
19. Where is the attempt fenced (lease token + attempt number), and what happens on a stale attempt?
20. Why is a conflicting re-send of a finished attempt refused rather than overwriting?
21. Classify: timeout, unreadable PDF, object missing, 503 from R2 — final or retry, and why.
22. Which field is still missing from `ClaimedJob` for a real worker, and who must decide it?

`app/modules/ocr/result_reader.py`
23. Why does it show the newest *completed* job while a re-run is pending?
24. Where does `derive_status` decide the six statuses, and which decision (Q10) is still open?

## D. Evidence and claims

25. Open each `evidence-index` file for your slices and confirm you can reproduce the command it names.
26. Find one place where a record says "implemented" but not "verified", and explain the difference.
27. The supervisor asked you to verify the FST wording before further AI-assisted work. Write down what you read and where.

## E. Job queue and worker (added 2026-12-23, `DEC-32`)

Read in this order: `app/modules/ocr/queue.py`, `worker/loop.py`, `worker/main.py`, `worker/settings.py`.
28. Two workers call `claim_next` at the same moment. Which line stops them from getting the same job, and what does the second worker get?
29. Why does every claim create a new `lease_token`? Follow a late worker from recovery to `StaleAttempt`.
30. Why does the lease use the database's `now()` and not the worker's clock?
31. Why does the heartbeat run in a second thread with its own transaction?
32. A worker is killed on attempt 3 of 3. Which function changes the job, to which state, and why not `queued`?
33. What would happen to a stuck engine if the heartbeat had no deadline?
34. The claim is not limited to one account. Why is that acceptable here and not in a repository?
35. Why was a PostgreSQL table chosen instead of Redis and Celery? Name one disadvantage of that choice.

## F. Storage delete and clean-up (added 2026-12-25)

Read `app/modules/documents/object_cleanup.py`, then the end of `upload_service.py`.
36. Why can the file and the database row not be saved or deleted in one transaction?
37. Why is the attempt counted before the file is deleted, and not after?
38. Two clean-up runs see the same row. Which condition lets only one of them continue?
39. When could a file in this list still belong to a document, and what happens then?

## G. HTTP API (added 2026-12-25, `DEC-33`)

Read in this order: `app/main.py`, `app/api/deps.py`, `app/modules/auth/service.py`, `app/api/documents.py`, `documents/item_service.py`, `ocr/job_service.py`, `developer_api/key_service.py`.
40. Follow one upload from `POST /documents` to the finished OCR text. Which steps are separate transactions?
41. Why is the session token stored as a hash, and why is the cookie `HttpOnly`?
42. What does the `Origin` check stop that the cookie alone does not?
43. Why is a document of another workspace answered with 404 and not 403?
44. A person is suspended. Which three things stop working at once, and where is that written?
45. Six programs use one API key when three requests are left. What makes exactly three succeed?
46. Where does the original OCR text stay when a person corrects it?
47. Which three parts are stand-ins, and what stops them from running in production?

## H. Trash and OCR limits (added 2026-12-25, changed 2026-12-26, `DEC-34`, `DEC-37`)

Read `purge`, `empty_trash` and `_trashed_with` in `documents/item_service.py`, then `claim_next` and `_within_account_limit` in `ocr/queue.py`.
48. A file was trashed on Monday and its folder on Tuesday. The folder is deleted for good. What happens to the file, and which column decides it?
49. Who may empty the trash, and what happens to the stored files afterwards?
50. Why does `_within_account_limit` count again after it has the lock?

## I. The frontend of main (added 2026-12-25, `DEC-35`)

Read `app/shared/signed_links.py`, `auth/password_reset.py`, `users/workspace_service.py` and `settings/service.py`.
51. A file link works without a login. What limits the damage when somebody copies it?
52. Why does the answer to "forgot password" not say whether the address has an account?
53. A person loses access to the workspace they have open. What do they see next?
54. Two administrators save the same settings. What happens to the second one?
55. `app/shared/file_types.py`: why is an HTML file sent as a download, although the screen shows a preview?

## Review log

| Date | File | Result (reviewed / corrected / open question) | Notes |
|---|---|---|---|
| | | | |
