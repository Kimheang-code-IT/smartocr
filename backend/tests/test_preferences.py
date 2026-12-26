"""Preference rules, without a database (DEC-33). AI-written."""

import pytest

from app.modules.users.preferences import default_preferences, merge_preferences, stored_or_default


def test_a_partial_update_keeps_every_other_value():
    value, rejected = merge_preferences(default_preferences(), {"appearance": {"theme": "dark"}})
    expected = default_preferences()
    expected["appearance"]["theme"] = "dark"
    assert (value, rejected) == (expected, [])


@pytest.mark.parametrize(
    ("patch", "field"),
    [
        ({"appearance": {"theme": "pink"}}, "appearance.theme"),
        ({"appearance": {"reduceMotion": 1}}, "appearance.reduceMotion"),
        ({"region": {"timezone": "Mars/Base"}}, "region.timezone"),
        ({"region": {"timezone": "../etc"}}, "region.timezone"),
        ({"documents": {"namingTemplate": "{date}"}}, "documents.namingTemplate"),
        ({"documents": {"namingTemplate": "{name}/{x}"}}, "documents.namingTemplate"),
        ({"documents": {"modelId": "mistral-ocr"}}, "documents.modelId"),
        ({"privacy": {"ocrHistoryDays": False}}, "privacy.ocrHistoryDays"),
        ({"privacy": {"trashDays": 0}}, "privacy.trashDays"),
        ({"notifications": {"security": {"email": False}}}, "notifications.security.email"),
        ({"notifications": {"nothing": {}}}, "notifications.nothing"),
        ({"unknown": {}}, "unknown"),
        ({"documents": "x"}, "documents"),
    ],
)
def test_invalid_values_are_named(patch, field):
    assert merge_preferences(default_preferences(), patch)[1] == [field]


def test_an_older_saved_document_is_completed_with_defaults():
    value = stored_or_default({"appearance": {"theme": "dark", "gone": 1}})
    assert value["appearance"]["theme"] == "dark" and "gone" not in value["appearance"]
    assert value["privacy"]["trashDays"] == 30


def test_defaults_are_not_shared_between_users():
    default_preferences()["appearance"]["theme"] = "dark"
    assert default_preferences()["appearance"]["theme"] == "system"
