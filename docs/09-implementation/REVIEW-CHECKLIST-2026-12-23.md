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

## Review log

| Date | File | Result (reviewed / corrected / open question) | Notes |
|---|---|---|---|
| | | | |
