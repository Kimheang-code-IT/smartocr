"""B05-S5 static/unit checks for the OCR job repository (no database).

Spec: docs/09-implementation/backend/B05-S5-ocr-job-repository-2026-12-14.md
AI-written under DEC-20. Same rules as S3/S4, plus a D3 guard: the worker
side of the queue (claim/lease/complete/fail) must not appear before D3 is
decided.
"""

from __future__ import annotations

import ast
import dataclasses
import inspect
from pathlib import Path

from app.modules.ocr import repository as repo_module
from app.modules.ocr.repository import NewOcrJob, OcrJobRepository, SqlOcrJobRepository

SOURCE = Path(repo_module.__file__).read_text(encoding="utf-8")
TREE = ast.parse(SOURCE)

PUBLIC_METHODS = ("submit", "mark_queued", "get", "list_for_document")


def test_s5_01_repository_never_commits_or_rolls_back():
    calls = {
        node.func.attr
        for node in ast.walk(TREE)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
    }
    assert not {"commit", "rollback", "close"} & calls


def test_s5_02_every_method_takes_a_scope_and_no_bare_account_id():
    for name in PUBLIC_METHODS:
        for cls in (SqlOcrJobRepository, OcrJobRepository):
            parameters = inspect.signature(getattr(cls, name)).parameters
            assert "account_id" not in parameters, f"{cls.__name__}.{name}"
            assert "scope" in parameters, f"{cls.__name__}.{name}"


def test_s5_03_new_job_has_no_account_field_and_no_policy_default():
    fields = {field.name: field for field in dataclasses.fields(NewOcrJob)}
    assert "account_id" not in fields
    assert fields["max_attempts"].default is dataclasses.MISSING  # D04 review pending


def test_s5_04_no_import_of_another_modules_repository():
    for node in ast.walk(TREE):
        if isinstance(node, ast.ImportFrom) and node.module and "repository" in node.module:
            assert node.module.startswith("app.modules.ocr."), node.module


def test_s5_05_sql_repository_implements_the_protocol_methods():
    for name in PUBLIC_METHODS:
        concrete = inspect.signature(getattr(SqlOcrJobRepository, name))
        declared = inspect.signature(getattr(OcrJobRepository, name))
        assert list(concrete.parameters) == list(declared.parameters), name


def test_s5_06_no_worker_side_queue_operations_before_d3():
    """D3 (queue mechanism) is open: no claim/lease API and no SKIP LOCKED."""
    public = {name for name in dir(SqlOcrJobRepository) if not name.startswith("_")}
    assert public == set(PUBLIC_METHODS)
    assert "skip_locked" not in SOURCE.lower()
