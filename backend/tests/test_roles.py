"""Who may change whose access: the rules on their own (DEC-33). AI-written."""

import uuid

import pytest

from app.modules.users.roles import Person, member_change_denial, platform_change_denial

ACTOR, OTHER = uuid.uuid4(), uuid.uuid4()
OWNER = Person(ACTOR, role="owner")
SUPER = Person(ACTOR, platform_role="super_admin")
ADMIN = Person(ACTOR, platform_role="admin")


@pytest.mark.parametrize(
    ("actor", "target", "action", "owners", "next_role", "allowed"),
    [
        (OWNER, None, "invite", 1, None, True),
        (Person(ACTOR, role="member"), None, "invite", 1, None, False),
        (Person(ACTOR, role="owner", disabled=True), None, "invite", 1, None, False),
        (OWNER, Person(OTHER, role="member"), "change_role", 1, "owner", True),
        (OWNER, Person(ACTOR, role="owner"), "change_role", 2, "member", False),
        (OWNER, Person(OTHER, role="owner"), "change_role", 2, "member", True),
        (OWNER, Person(OTHER, role="owner"), "change_role", 1, "member", False),
        (OWNER, Person(OTHER, role="member", platform_role="admin"), "disable", 1, None, False),
        (OWNER, Person(OTHER, role="member", disabled=True), "disable", 1, None, False),
        (OWNER, Person(OTHER, role="member", disabled=True), "enable", 1, None, True),
        (OWNER, Person(OTHER, role="member"), "enable", 1, None, False),
        (OWNER, Person(OTHER, role="owner"), "remove", 2, None, False),
        (OWNER, Person(OTHER, role="viewer"), "remove", 1, None, True),
    ],
)
def test_workspace_rules(actor, target, action, owners, next_role, allowed):
    denial = member_change_denial(actor, target, action, active_owners=owners, next_role=next_role)
    assert (denial is None) == allowed, denial


@pytest.mark.parametrize(
    ("actor", "target", "action", "supers", "next_role", "allowed"),
    [
        (Person(ACTOR, role="owner"), Person(OTHER), "edit", 1, None, False),
        (ADMIN, Person(OTHER), "edit", 1, None, True),
        (ADMIN, Person(OTHER, platform_role="admin"), "edit", 1, None, False),
        (ADMIN, Person(ACTOR, platform_role="admin"), "edit", 1, None, True),
        (ADMIN, Person(OTHER), "suspend", 1, None, True),
        (ADMIN, Person(OTHER, platform_role="super_admin"), "suspend", 2, None, False),
        (SUPER, Person(ACTOR, platform_role="super_admin"), "suspend", 2, None, False),
        (SUPER, Person(OTHER, platform_role="super_admin"), "suspend", 1, None, False),
        (SUPER, Person(OTHER, platform_role="super_admin"), "suspend", 2, None, True),
        (ADMIN, Person(OTHER, disabled=True), "reactivate", 1, None, True),
        (ADMIN, Person(OTHER), "reactivate", 1, None, False),
        (ADMIN, Person(OTHER), "set_role", 1, "admin", False),
        (SUPER, Person(OTHER), "set_role", 1, "admin", True),
        (SUPER, Person(OTHER, disabled=True), "set_role", 1, "admin", False),
        (SUPER, Person(OTHER, platform_role="super_admin"), "set_role", 1, None, False),
    ],
)
def test_platform_rules(actor, target, action, supers, next_role, allowed):
    denial = platform_change_denial(actor, target, action, active_super_admins=supers, next_role=next_role)
    assert (denial is None) == allowed, denial
