"""B05-S4 static/unit checks for the folder repository (no database).

Spec: docs/09-implementation/backend/B05-S4-folder-repository-2026-12-14.md
AI-written under DEC-20. Same rules as the S3 checks (AC-B05-02/03/06).
"""

from __future__ import annotations

import ast
import dataclasses
import inspect
from pathlib import Path

from app.modules.documents import folder_repository as repo_module
from app.modules.documents.folder_repository import (
    FolderRepository,
    NewFolder,
    SqlFolderRepository,
)

TREE = ast.parse(Path(repo_module.__file__).read_text(encoding="utf-8"))

PUBLIC_METHODS = ("add", "get", "list", "path", "rename", "move", "trash", "restore")


def test_s4_01_repository_never_commits_or_rolls_back():
    """AC-B05-03: the unit of work owns the transaction."""
    calls = [
        node.func.attr
        for node in ast.walk(TREE)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
    ]
    assert not {"commit", "rollback", "close"} & set(calls)


def test_s4_02_every_method_takes_a_scope_and_no_bare_account_id():
    """AC-B05-02."""
    for name in PUBLIC_METHODS:
        for cls in (SqlFolderRepository, FolderRepository):
            parameters = inspect.signature(getattr(cls, name)).parameters
            assert "account_id" not in parameters, f"{cls.__name__}.{name}"
            assert "scope" in parameters, f"{cls.__name__}.{name} must take a Scope"


def test_s4_03_new_folder_has_no_account_field():
    assert "account_id" not in {field.name for field in dataclasses.fields(NewFolder)}


def test_s4_04_no_import_of_another_modules_repository():
    """AC-B05-06: only the documents module's own repositories may be imported."""
    for node in ast.walk(TREE):
        if isinstance(node, ast.ImportFrom) and node.module and "repository" in node.module:
            assert node.module.startswith("app.modules.documents."), node.module
        if isinstance(node, ast.Import):
            for alias in node.names:
                assert "repository" not in alias.name, alias.name


def test_s4_05_sql_repository_implements_the_protocol_methods():
    for name in PUBLIC_METHODS:
        concrete = inspect.signature(getattr(SqlFolderRepository, name))
        declared = inspect.signature(getattr(FolderRepository, name))
        assert list(concrete.parameters) == list(declared.parameters), name


def test_s4_06_tree_changing_writes_take_the_account_lock():
    """Rule 2 of the module docstring: add/move/trash/restore serialize per account."""
    for name in ("add", "move", "trash", "restore"):
        source = inspect.getsource(getattr(SqlFolderRepository, name))
        assert "self._lock_tree(scope)" in source, name
