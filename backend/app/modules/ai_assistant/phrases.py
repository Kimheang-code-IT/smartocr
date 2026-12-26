"""What the assistant says, in English and Khmer, and the Khmer requests it understands.

The wording is the frontend's (``assistant-phrases.ts``), so the sample data and the
real server answer alike. ``<name>_one`` is the sentence for a count of one.
The Khmer wording still needs review by a native speaker. A real AI model replaces
this file.
"""

from __future__ import annotations

import re
from typing import Any

PHRASES: dict[str, dict[str, str]] = {
    "en": {
        "help": (
            "**Ask about your workspace**\n"
            "- How many documents are there?\n"
            "- Which documents failed OCR, or need review?\n"
            "- Summarize this workspace\n"
            "\n"
            "**Ask about one document** (add it with +)\n"
            "- Its total, number, supplier, status or extracted fields\n"
            "\n"
            "**Ask me to do something** (I always check with you first)\n"
            "- Create a folder called Invoices\n"
            "- Run OCR on unprocessed documents\n"
            "- Retry failed OCR\n"
            "- Rename this document to …"
        ),
        "unknown": "I can't answer that yet. Here's what I can do:",
        "confirm_ocr": "I can do that. Check the list and confirm.",
        "confirm_ocr_one": "I can do that. Check the document and confirm.",
        "confirm_folder": "I can do that. It will be created in My documents.",
        "confirm_rename": "I can do that.",
        "folder_name": "What should the folder be called? For example: **Create a folder called Invoices**.",
        "rename_which": "Add the document you want to rename with **+**, then ask me again.",
        "rename_to": "What's the new name? For example: **Rename this document to October invoice**.",
        "did_not_fail": "**{name}** didn't fail OCR (status: {status}).",
        "none_failed": "No documents have failed OCR.",
        "none_to_review": "No documents are waiting for review.",
        "already_running": "OCR is already running for **{name}**.",
        "cannot_read": "OCR reads PDF, PNG and JPEG files only, so it can't read \"{name}\".",
        "all_read": "Every document that OCR can read has already been through OCR.",
        "folder_done": "The folder is in My documents.",
        "rename_done": "The document has its new name.",
        "ocr_started": "OCR started for {count} documents. The status below updates by itself.",
        "ocr_started_one": "OCR started for 1 document. The status below updates by itself.",
        "some_failed": "These couldn't start:",
        "all_failed": "OCR couldn't start:",
        "went_wrong": "Something went wrong.",
        "document_gone": "I can't find that document any more. It may have been deleted.",
        "document_trashed": "That document is in the trash. Restore it first, or ask about another one.",
        "fields_found": "I found **{count} fields** in this document.",
        "fields_found_one": "I found **1 field** in this document.",
        "no_fields": "No fields have been extracted from this document yet.",
        "total": "The total on **{name}** is **{value}**.",
        "no_total": "I couldn't find a total on **{name}**.",
        "number": "The document number on **{name}** is **{value}**.",
        "no_number": "I couldn't find a document number on **{name}**.",
        "supplier": "**{name}** names **{value}**.",
        "no_supplier": "I couldn't find a supplier or merchant on **{name}**.",
        "status_of": "The OCR status of **{name}** is **{status}**.",
        "about_document": "I can tell you the total, number, supplier, status or extracted fields of **{name}**, run OCR on it, or rename it.",
        "failed_list": "**{count} documents** failed OCR.",
        "failed_list_one": "**1 document** failed OCR.",
        "review_list": "**{count} documents** to review.",
        "review_list_one": "**1 document** to review.",
        "empty": "This workspace has no documents yet.",
        "summary": "This workspace has **{count} documents**.",
        "summary_one": "This workspace has **1 document**.",
        "step_question": "Read your question",
        "step_document": "Opened {name}",
        "step_workspace": "Checked {count} documents in this workspace",
        "step_workspace_one": "Checked 1 document in this workspace",
        "step_action": "Prepared the action for you to confirm",
        "step_answer": "Wrote the answer",
        "ask_fields": "Show the extracted fields",
        "ask_total": "What is the total?",
        "ask_supplier": "Who is the supplier?",
        "ask_summary": "Summarize this workspace",
        "ask_review": "Which documents need review?",
        "ask_failed": "Which documents failed OCR?",
        "ask_retry": "Retry failed OCR",
        "ask_run": "Run OCR on unprocessed documents",
        "title_create_folder": "Create a folder",
        "title_rename_document": "Rename a document",
        "title_run_ocr": "Run OCR on {count} documents",
        "title_run_ocr_one": "Run OCR on 1 document",
        "title_retry_ocr": "Retry OCR on {count} documents",
        "title_retry_ocr_one": "Retry OCR on 1 document",
        "status_not_processed": "not processed",
        "status_queued": "queued",
        "status_processing": "processing",
        "status_needs_review": "needs review",
        "status_completed": "completed",
        "status_failed": "failed",
        "counts": "Documents: **{count}**, folders: **{folders}**. Trash isn't counted.",
    },
    "km": {
        "help": (
            "**សួរអំពីកន្លែងធ្វើការរបស់អ្នក**\n"
            "- តើមានឯកសារប៉ុន្មាន?\n"
            "- តើឯកសារណាខ្លះដែល OCR បរាជ័យ ឬត្រូវពិនិត្យ?\n"
            "- សង្ខេបកន្លែងធ្វើការនេះ\n"
            "\n"
            "**សួរអំពីឯកសារមួយ** (បន្ថែមវាដោយចុច +)\n"
            "- ចំនួនសរុប លេខឯកសារ អ្នកផ្គត់ផ្គង់ ស្ថានភាព ឬព័ត៌មានដែលបានទាញយក\n"
            "\n"
            "**ប្រាប់ខ្ញុំឱ្យធ្វើអ្វីមួយ** (ខ្ញុំតែងតែសួរអ្នកជាមុនសិន)\n"
            "- បង្កើតថតឈ្មោះ វិក្កយបត្រ\n"
            "- ដំណើរការ OCR លើឯកសារដែលមិនទាន់ដំណើរការ\n"
            "- ព្យាយាម OCR ដែលបរាជ័យម្តងទៀត\n"
            "- ប្តូរឈ្មោះឯកសារនេះទៅ …"
        ),
        "unknown": "ខ្ញុំមិនទាន់អាចឆ្លើយសំណួរនេះបានទេ។ នេះជាអ្វីដែលខ្ញុំអាចធ្វើបាន៖",
        "confirm_ocr": "ខ្ញុំអាចធ្វើបាន។ សូមពិនិត្យបញ្ជី រួចបញ្ជាក់។",
        "confirm_ocr_one": "ខ្ញុំអាចធ្វើបាន។ សូមពិនិត្យឯកសារ រួចបញ្ជាក់។",
        "confirm_folder": "ខ្ញុំអាចធ្វើបាន។ ថតនេះនឹងត្រូវបង្កើតនៅក្នុងឯកសាររបស់ខ្ញុំ។",
        "confirm_rename": "ខ្ញុំអាចធ្វើបាន។",
        "folder_name": "តើថតនេះត្រូវដាក់ឈ្មោះអ្វី? ឧទាហរណ៍៖ **បង្កើតថតឈ្មោះ វិក្កយបត្រ**",
        "rename_which": "សូមបន្ថែមឯកសារដែលអ្នកចង់ប្តូរឈ្មោះដោយចុច **+** រួចសួរខ្ញុំម្តងទៀត។",
        "rename_to": "តើឈ្មោះថ្មីជាអ្វី? ឧទាហរណ៍៖ **ប្តូរឈ្មោះឯកសារនេះទៅ វិក្កយបត្រតុលា**",
        "did_not_fail": "OCR របស់ **{name}** មិនបានបរាជ័យទេ (ស្ថានភាព៖ {status})។",
        "none_failed": "គ្មានឯកសារណាដែល OCR បរាជ័យទេ។",
        "none_to_review": "គ្មានឯកសារណារង់ចាំការពិនិត្យទេ។",
        "already_running": "OCR កំពុងដំណើរការលើ **{name}** រួចហើយ។",
        "cannot_read": "OCR អានបានតែឯកសារ PDF, PNG និង JPEG ប៉ុណ្ណោះ ដូច្នេះមិនអាចអាន \"{name}\" បានទេ។",
        "all_read": "ឯកសារទាំងអស់ដែល OCR អាចអានបាន ត្រូវបានដំណើរការរួចហើយ។",
        "folder_done": "ថតនេះមាននៅក្នុងឯកសាររបស់ខ្ញុំហើយ។",
        "rename_done": "ឯកសារនេះមានឈ្មោះថ្មីហើយ។",
        "ocr_started": "OCR បានចាប់ផ្តើមលើឯកសារចំនួន {count}។ ស្ថានភាពខាងក្រោមផ្លាស់ប្តូរដោយស្វ័យប្រវត្តិ។",
        "some_failed": "ឯកសារទាំងនេះមិនអាចចាប់ផ្តើមបានទេ៖",
        "all_failed": "OCR មិនអាចចាប់ផ្តើមបានទេ៖",
        "went_wrong": "មានបញ្ហាកើតឡើង។",
        "document_gone": "ខ្ញុំរកឯកសារនោះមិនឃើញទៀតទេ។ វាប្រហែលជាត្រូវបានលុប។",
        "document_trashed": "ឯកសារនោះនៅក្នុងធុងសំរាម។ សូមស្តារវាជាមុនសិន ឬសួរអំពីឯកសារផ្សេង។",
        "fields_found": "ខ្ញុំបានរកឃើញព័ត៌មានចំនួន **{count}** នៅក្នុងឯកសារនេះ។",
        "no_fields": "មិនទាន់មានព័ត៌មានណាត្រូវបានទាញយកពីឯកសារនេះទេ។",
        "total": "ចំនួនសរុបនៅលើ **{name}** គឺ **{value}**។",
        "no_total": "ខ្ញុំរកចំនួនសរុបនៅលើ **{name}** មិនឃើញទេ។",
        "number": "លេខឯកសារនៅលើ **{name}** គឺ **{value}**។",
        "no_number": "ខ្ញុំរកលេខឯកសារនៅលើ **{name}** មិនឃើញទេ។",
        "supplier": "ឈ្មោះនៅលើ **{name}** គឺ **{value}**។",
        "no_supplier": "ខ្ញុំរកឈ្មោះអ្នកផ្គត់ផ្គង់ ឬអ្នកលក់នៅលើ **{name}** មិនឃើញទេ។",
        "status_of": "ស្ថានភាព OCR របស់ **{name}** គឺ **{status}**។",
        "about_document": "ខ្ញុំអាចប្រាប់អ្នកអំពីចំនួនសរុប លេខឯកសារ អ្នកផ្គត់ផ្គង់ ស្ថានភាព ឬព័ត៌មានដែលបានទាញយកពី **{name}** ដំណើរការ OCR លើវា ឬប្តូរឈ្មោះវា។",
        "failed_list": "ឯកសារចំនួន **{count}** ដែល OCR បរាជ័យ។",
        "review_list": "ឯកសារចំនួន **{count}** ដែលត្រូវពិនិត្យ។",
        "empty": "កន្លែងធ្វើការនេះមិនទាន់មានឯកសារទេ។",
        "summary": "កន្លែងធ្វើការនេះមានឯកសារចំនួន **{count}**។",
        "step_question": "បានអានសំណួររបស់អ្នក",
        "step_document": "បានបើក {name}",
        "step_workspace": "បានពិនិត្យឯកសារចំនួន {count} ក្នុងកន្លែងធ្វើការនេះ",
        "step_action": "បានរៀបចំសកម្មភាពសម្រាប់អ្នកបញ្ជាក់",
        "step_answer": "បានសរសេរចម្លើយ",
        "ask_fields": "បង្ហាញព័ត៌មានដែលបានទាញយក",
        "ask_total": "តើចំនួនសរុបប៉ុន្មាន?",
        "ask_supplier": "តើអ្នកផ្គត់ផ្គង់ជានរណា?",
        "ask_summary": "សង្ខេបកន្លែងធ្វើការនេះ",
        "ask_review": "តើឯកសារណាខ្លះត្រូវពិនិត្យ?",
        "ask_failed": "តើឯកសារណាខ្លះដែល OCR បរាជ័យ?",
        "ask_retry": "ព្យាយាម OCR ដែលបរាជ័យម្តងទៀត",
        "ask_run": "ដំណើរការ OCR លើឯកសារដែលមិនទាន់ដំណើរការ",
        "title_create_folder": "បង្កើតថតឯកសារ",
        "title_rename_document": "ប្តូរឈ្មោះឯកសារ",
        "title_run_ocr": "ដំណើរការ OCR លើឯកសារចំនួន {count}",
        "title_retry_ocr": "ព្យាយាម OCR ម្តងទៀតលើឯកសារចំនួន {count}",
        "status_not_processed": "មិនទាន់ដំណើរការ",
        "status_queued": "កំពុងរង់ចាំ",
        "status_processing": "កំពុងដំណើរការ",
        "status_needs_review": "ត្រូវពិនិត្យ",
        "status_completed": "បានបញ្ចប់",
        "status_failed": "បរាជ័យ",
        "counts": "កន្លែងធ្វើការនេះមានឯកសារចំនួន **{count}** ក្នុងថតចំនួន **{folders}**។ មិនរាប់បញ្ចូលធុងសំរាមទេ។",
    },
}

KHMER_FIELDS = {
    "document_type": "ប្រភេទឯកសារ",
    "title": "ចំណងជើង",
    "language": "ភាសា",
    "invoice_number": "លេខវិក្កយបត្រ",
    "receipt_number": "លេខបង្កាន់ដៃ",
    "supplier": "អ្នកផ្គត់ផ្គង់",
    "merchant": "អ្នកលក់",
    "issue_date": "ថ្ងៃចេញ",
    "due_date": "ថ្ងៃផុតកំណត់",
    "transaction_date": "ថ្ងៃប្រតិបត្តិការ",
    "subtotal": "សរុបរង",
    "tax": "ពន្ធ",
    "total": "សរុប",
    "grand_total": "សរុបរួម",
    "currency": "រូបិយប័ណ្ណ",
    "payment_method": "វិធីបង់ប្រាក់",
    "applicant_name": "ឈ្មោះអ្នកដាក់ពាក្យ",
}

#: The English request that a Khmer one means, so both follow the same rules. Khmer
#: has no spaces between words, and one sound (្ត) is written in two ways.
_CREATE = re.compile(
    r"(?:បង្កើត|បន្ថែម).*?ថត(?:ឯកសារ)?(?:ថ្មី)?\s*(?:ដែល)?(?:មាន)?(?:ឈ្មោះ|ហៅ)?(?:ថា)?\s*[៖:]?\s*(.*)$"
)
_RENAME = re.compile(r"(?:ប្[តដ]ូរ|ដូរ|កែ)ឈ្មោះ(?:.*?(?:ទៅជា|ទៅ|ជា)\s*(.*))?")
_REQUESTS = (
    (r"ម្[តដ]ងទៀត|ឡើងវិញ", "Retry failed OCR"),
    (r"បរាជ័យ", "Which documents failed OCR?"),
    (r"(ដំណើរការ|ចាប់ផ្[តដ]ើម|ធ្វើ|រត់|អាន).*(OCR|ឯកសារ)", "Run OCR on documents"),
    (r"ពិនិត្យ", "Which documents need review?"),
)
_DOCUMENT_REQUESTS = (
    (r"សរុប|ទឹកប្រាក់|តម្លៃ|ប៉ុន្មាន", "What is the total?"),
    (r"ផ្គត់ផ្គង់|អ្នកលក់|ក្រុមហ៊ុន|នរណា|អ្នកណា", "Who is the supplier?"),
    (r"លេខ", "What is the number?"),
    (r"ស្ថានភាព", "Status?"),
    (r"ព័ត៌មាន|បង្ហាញ|សង្ខេប|ខ្លឹមសារ|អ្វី", "Show the extracted fields"),
)
_WORKSPACE_REQUESTS = (
    (r"សង្ខេប", "Summarize this workspace"),
    (r"ប៉ុន្មាន|ចំនួន", "How many documents are there?"),
)


def language_of(text: str) -> str:
    """"en" or "km", from the first word, so names in the other script don't matter."""
    first = re.search(r"[A-Za-z\u1780-\u17B3]", re.sub(r"\b(OCR|PDF|API)\b", "", text, flags=re.IGNORECASE))
    return "km" if first and first.group() >= "\u1780" else "en"


def khmer_to_request(text: str, *, has_document: bool) -> str:
    if re.search(r"ដូចម្[តដ]េច|យ៉ាងណា|យ៉ាងដូច|អាចធ្វើអ្វី|ជំនួយ", text):
        return "What can you do?"
    if folder := _CREATE.search(text):
        return f"Create a folder called {folder[1]}"
    if rename := _RENAME.search(text):
        return f"Rename this document to {rename[1] or ''}"
    rules = _REQUESTS + (_DOCUMENT_REQUESTS if has_document else ()) + _WORKSPACE_REQUESTS
    return next((request for pattern, request in rules if re.search(pattern, text, re.IGNORECASE)), "")


class Speaker:
    """Says a phrase in one language: ``Speaker("en")("total", name="a.pdf", value="5")``."""

    def __init__(self, language: str) -> None:
        self.language = language
        self._phrases = PHRASES[language]

    def __call__(self, key: str, /, **values: Any) -> str:
        phrase = self._phrases.get(f"{key}_one") if values.get("count") == 1 else None
        # Not str.format: a document name may contain braces.
        return re.sub(
            r"\{(\w+)\}", lambda found: str(values.get(found[1], found[0])), phrase or self._phrases[key]
        )

    def field(self, key: str) -> str:
        if self.language == "km" and key in KHMER_FIELDS:
            return KHMER_FIELDS[key]
        return key.replace("_", " ").title()
