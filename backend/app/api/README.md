# app/api — HTTP layer

FastAPI routers only: request parsing, response wiring, dependency injection.
Business rules belong in modules. Owner: Kimheang. **Development draft (`DEC-33`), pending his
review.** One file per group of routes; `deps.py` has sign-in, API keys and
paging, `errors.py` the one error format.
