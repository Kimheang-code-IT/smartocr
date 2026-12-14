"""B05-S3 static/unit checks for the document repository (no database).

Spec: docs/09-implementation/backend/B05-S3-document-repository-2026-12-14.md
AI-written under DEC-20. Covers AC-B05-02, AC-B05-03 and AC-B05-06 for this
module. The behaviour on PostgreSQL is in test_b05_s3_document_repository_db.py.
"""

from __future__ import annotations

import ast
import dataclasses
import inspect
from pathlib import Path

from app.modules.documents import repository as repo_module
from app.modules.documents.repository import (
    DocumentRepository,
    NewDocument,
    SqlDocumentRepository,
)

SOURCE_PATH = Path(repo_module.__file__)
SOURCE = SOURCE_PATH.read_text(encoding="utf-8")
TREE = ast.parse(SOURCE)

PUBLIC_METHODS = ("add", "get", "list", "rename", "trash", "restore")


def _calls_named(tree: ast.AST, names: set[str]) -> list[str]:
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            if node.func.attr in names:
                found.append(node.func.attr)
    return found


def test_s3_01_repository_never_commits_or_rolls_back():
    """AC-B05-03: the unit of work owns the transaction."""
    assert _calls_named(TREE, {"commit", "rollback", "close"}) == []


def test_s3_02_no_method_takes_a_bare_account_id():
    """AC-B05-02: the account only ever comes from a Scope."""
    for name in PUBLIC_METHODS:
        for cls in (SqlDocumentRepository, DocumentRepository):
            parameters = inspect.signature(getattr(cls, name)).parameters
            assert "account_id" not in parameters, f"{cls.__name__}.{name}"
            assert "scope" in parameters, f"{cls.__name__}.{name} must take a Scope"


def test_s3_03_new_document_has_no_account_field():
    fields = {field.name for field in dataclasses.fields(NewDocument)}
    assert "account_id" not in fields


def test_s3_04_no_import_of_another_modules_repository():
    """AC-B05-06: a module never calls another module's repository."""
    for node in ast.walk(TREE):
        if isinstance(node, ast.ImportFrom) and node.module:
            if node.module.endswith(".repository"):
                assert node.module.startswith("app.modules.documents"), node.module
        if isinstance(node, ast.Import):
            for alias in node.names:
                assert not alias.name.endswith(".repository"), alias.name


def test_s3_05_sql_repository_implements_the_protocol_methods():
    for name in PUBLIC_METHODS:
        concrete = inspect.signature(getattr(SqlDocumentRepository, name))
        declared = inspect.signature(getattr(DocumentRepository, name))
        assert list(concrete.parameters) == list(declared.parameters), name
