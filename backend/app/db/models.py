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
    UserPreferences,
    UserProfile,
)
from app.modules.documents.models import (  # noqa: F401
    Document,
    DocumentPage,
    Folder,
    ObjectDeletion,
)
from app.modules.ocr.models import (  # noqa: F401
    ExtractionCorrection,
    OcrJob,
    OcrJobAttempt,
    PageResult,
)
from app.modules.auth.models import (  # noqa: F401
    EmailChange,
    LoginEvent,
    PasswordCredential,
    UserSession,
)
from app.modules.audit.models import AuditEvent  # noqa: F401
from app.modules.developer_api.models import ApiKey, UsageEvent  # noqa: F401
from app.modules.ai_assistant.models import AssistantMessage, AssistantThread  # noqa: F401
from app.modules.settings.models import SharedSetting  # noqa: F401
