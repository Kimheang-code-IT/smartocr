"""Metadata registry: importing this module registers every ORM model.

Alembic uses this module as the single metadata source. Import order follows
foreign-key dependency order so that table creation can be ordered without
guessing (B03 plan §4).
"""

from app.modules.users.models import (  # noqa: F401
    Account,
    Membership,
    Role,
    RolePermission,
    User,
)
from app.modules.documents.models import (  # noqa: F401
    Document,
    DocumentPage,
    Folder,
    ObjectDeletion,
)
from app.modules.ocr.models import (  # noqa: F401
    OcrJob,
    OcrJobAttempt,
    PageResult,
)
