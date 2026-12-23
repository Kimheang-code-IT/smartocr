import type { AssistantAction, OcrStatus } from "@/lib/types";
import { translate } from "@/lib/i18n";

/**
 * What the mock assistant says, in English and Khmer, and the Khmer requests
 * it understands. A real AI model replaces all of this.
 * The Khmer wording still needs review by a native speaker.
 */

export type Lang = "en" | "km";

/** The language of the first word, so names in the other script don't matter. */
export function languageOf(text: string): Lang {
  const first = text.replace(/\b(OCR|PDF|API)\b/gi, "").match(/[A-Za-z\u1780-\u17B3]/)?.[0] ?? "a";
  return first >= "\u1780" ? "km" : "en";
}

const documents = (count: number) => `${count} document${count === 1 ? "" : "s"}`;

const en = {
  documents,
  status: (status: OcrStatus) => translate("en", `status.${status}`).toLowerCase(),
  fieldLabel: (key: string) => key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()),
  help: [
    "**Ask about your workspace**",
    "- How many documents are there?",
    "- Which documents failed OCR, or need review?",
    "- Summarize this workspace",
    "",
    "**Ask about one document** (add it with +)",
    "- Its total, number, supplier, status or extracted fields",
    "",
    "**Ask me to do something** (I always check with you first)",
    "- Create a folder called Invoices",
    "- Run OCR on unprocessed documents",
    "- Retry failed OCR",
    "- Rename this document to …",
  ].join("\n"),
  steps: {
    question: "Read your question",
    document: (name: string) => `Opened ${name}`,
    workspace: (count: number) => `Checked ${documents(count)} in this workspace`,
    action: "Prepared the action for you to confirm",
    answer: "Wrote the answer",
  },
  unknown: "I can't answer that yet. Here's what I can do:",

  ask: {
    fields: "Show the extracted fields",
    total: "What is the total?",
    supplier: "Who is the supplier?",
    summary: "Summarize this workspace",
    review: "Which documents need review?",
    failed: "Which documents failed OCR?",
    retry: "Retry failed OCR",
    run: "Run OCR on unprocessed documents",
  },

  actionTitle: (type: AssistantAction["type"], count: number) =>
    ({
      create_folder: "Create a folder",
      rename_document: "Rename a document",
      run_ocr: `Run OCR on ${documents(count)}`,
      retry_ocr: `Retry OCR on ${documents(count)}`,
    })[type],
  confirmOcr: (count: number) => `I can do that. Check the ${count === 1 ? "document" : "list"} and confirm.`,
  confirmFolder: "I can do that. It will be created in My documents.",
  confirmRename: "I can do that.",
  folderName: "What should the folder be called? For example: **Create a folder called Invoices**.",
  renameWhich: "Add the document you want to rename with **+**, then ask me again.",
  renameTo: "What's the new name? For example: **Rename this document to October invoice**.",
  didNotFail: (name: string, status: string) => `**${name}** didn't fail OCR (status: ${status}).`,
  noneFailed: "No documents have failed OCR.",
  noneToReview: "No documents are waiting for review.",
  alreadyRunning: (name: string) => `OCR is already running for **${name}**.`,
  cannotRead: (name: string) => `OCR reads PDF, PNG and JPEG files only, so it can't read "${name}".`,
  allRead: "Every document that OCR can read has already been through OCR.",

  folderDone: "The folder is in My documents.",
  renameDone: "The document has its new name.",
  ocrStarted: (count: number) => `OCR started for ${documents(count)}. The status below updates by itself.`,
  someFailed: "These couldn't start:",
  allFailed: "OCR couldn't start:",
  wentWrong: "Something went wrong.",

  documentGone: "I can't find that document any more. It may have been deleted.",
  documentTrashed: "That document is in the trash. Restore it first, or ask about another one.",
  fieldsFound: (count: number) => `I found **${count} field${count === 1 ? "" : "s"}** in this document.`,
  noFields: "No fields have been extracted from this document yet.",
  total: (name: string, value: string) => `The total on **${name}** is **${value}**.`,
  noTotal: (name: string) => `I couldn't find a total on **${name}**.`,
  number: (name: string, value: string) => `The document number on **${name}** is **${value}**.`,
  noNumber: (name: string) => `I couldn't find a document number on **${name}**.`,
  supplier: (name: string, value: string) => `**${name}** names **${value}**.`,
  noSupplier: (name: string) => `I couldn't find a supplier or merchant on **${name}**.`,
  statusOf: (name: string, status: string) => `The OCR status of **${name}** is **${status}**.`,
  aboutDocument: (name: string) =>
    `I can tell you the total, number, supplier, status or extracted fields of **${name}**, run OCR on it, or rename it.`,

  failedList: (count: number) => `**${documents(count)}** failed OCR.`,
  reviewList: (count: number) => `**${documents(count)}** to review.`,
  empty: "This workspace has no documents yet.",
  summary: (count: number) => `This workspace has **${documents(count)}**.`,
  counts: (count: number, folders: number) =>
    `This workspace has **${documents(count)}** in **${folders} folder${folders === 1 ? "" : "s"}**. Trash isn't counted.`,
};

export type Phrases = typeof en;

const KHMER_FIELDS: Record<string, string> = {
  document_type: "ប្រភេទឯកសារ",
  title: "ចំណងជើង",
  language: "ភាសា",
  invoice_number: "លេខវិក្កយបត្រ",
  receipt_number: "លេខបង្កាន់ដៃ",
  supplier: "អ្នកផ្គត់ផ្គង់",
  merchant: "អ្នកលក់",
  issue_date: "ថ្ងៃចេញ",
  due_date: "ថ្ងៃផុតកំណត់",
  transaction_date: "ថ្ងៃប្រតិបត្តិការ",
  subtotal: "សរុបរង",
  tax: "ពន្ធ",
  total: "សរុប",
  grand_total: "សរុបរួម",
  currency: "រូបិយប័ណ្ណ",
  payment_method: "វិធីបង់ប្រាក់",
  applicant_name: "ឈ្មោះអ្នកដាក់ពាក្យ",
};

const km: Phrases = {
  documents: (count) => `ឯកសារចំនួន ${count}`,
  status: (status) => translate("km", `status.${status}`),
  fieldLabel: (key) => KHMER_FIELDS[key] ?? en.fieldLabel(key),
  help: [
    "**សួរអំពីកន្លែងធ្វើការរបស់អ្នក**",
    "- តើមានឯកសារប៉ុន្មាន?",
    "- តើឯកសារណាខ្លះដែល OCR បរាជ័យ ឬត្រូវពិនិត្យ?",
    "- សង្ខេបកន្លែងធ្វើការនេះ",
    "",
    "**សួរអំពីឯកសារមួយ** (បន្ថែមវាដោយចុច +)",
    "- ចំនួនសរុប លេខឯកសារ អ្នកផ្គត់ផ្គង់ ស្ថានភាព ឬព័ត៌មានដែលបានទាញយក",
    "",
    "**ប្រាប់ខ្ញុំឱ្យធ្វើអ្វីមួយ** (ខ្ញុំតែងតែសួរអ្នកជាមុនសិន)",
    "- បង្កើតថតឈ្មោះ វិក្កយបត្រ",
    "- ដំណើរការ OCR លើឯកសារដែលមិនទាន់ដំណើរការ",
    "- ព្យាយាម OCR ដែលបរាជ័យម្តងទៀត",
    "- ប្តូរឈ្មោះឯកសារនេះទៅ …",
  ].join("\n"),
  steps: {
    question: "បានអានសំណួររបស់អ្នក",
    document: (name) => `បានបើក ${name}`,
    workspace: (count) => `បានពិនិត្យឯកសារចំនួន ${count} ក្នុងកន្លែងធ្វើការនេះ`,
    action: "បានរៀបចំសកម្មភាពសម្រាប់អ្នកបញ្ជាក់",
    answer: "បានសរសេរចម្លើយ",
  },
  unknown: "ខ្ញុំមិនទាន់អាចឆ្លើយសំណួរនេះបានទេ។ នេះជាអ្វីដែលខ្ញុំអាចធ្វើបាន៖",

  ask: {
    fields: "បង្ហាញព័ត៌មានដែលបានទាញយក",
    total: "តើចំនួនសរុបប៉ុន្មាន?",
    supplier: "តើអ្នកផ្គត់ផ្គង់ជានរណា?",
    summary: "សង្ខេបកន្លែងធ្វើការនេះ",
    review: "តើឯកសារណាខ្លះត្រូវពិនិត្យ?",
    failed: "តើឯកសារណាខ្លះដែល OCR បរាជ័យ?",
    retry: "ព្យាយាម OCR ដែលបរាជ័យម្តងទៀត",
    run: "ដំណើរការ OCR លើឯកសារដែលមិនទាន់ដំណើរការ",
  },

  actionTitle: (type, count) =>
    ({
      create_folder: "បង្កើតថតឯកសារ",
      rename_document: "ប្តូរឈ្មោះឯកសារ",
      run_ocr: `ដំណើរការ OCR លើឯកសារចំនួន ${count}`,
      retry_ocr: `ព្យាយាម OCR ម្តងទៀតលើឯកសារចំនួន ${count}`,
    })[type],
  confirmOcr: (count) => `ខ្ញុំអាចធ្វើបាន។ សូមពិនិត្យ${count === 1 ? "ឯកសារ" : "បញ្ជី"} រួចបញ្ជាក់។`,
  confirmFolder: "ខ្ញុំអាចធ្វើបាន។ ថតនេះនឹងត្រូវបង្កើតនៅក្នុងឯកសាររបស់ខ្ញុំ។",
  confirmRename: "ខ្ញុំអាចធ្វើបាន។",
  folderName: "តើថតនេះត្រូវដាក់ឈ្មោះអ្វី? ឧទាហរណ៍៖ **បង្កើតថតឈ្មោះ វិក្កយបត្រ**",
  renameWhich: "សូមបន្ថែមឯកសារដែលអ្នកចង់ប្តូរឈ្មោះដោយចុច **+** រួចសួរខ្ញុំម្តងទៀត។",
  renameTo: "តើឈ្មោះថ្មីជាអ្វី? ឧទាហរណ៍៖ **ប្តូរឈ្មោះឯកសារនេះទៅ វិក្កយបត្រតុលា**",
  didNotFail: (name, status) => `OCR របស់ **${name}** មិនបានបរាជ័យទេ (ស្ថានភាព៖ ${status})។`,
  noneFailed: "គ្មានឯកសារណាដែល OCR បរាជ័យទេ។",
  noneToReview: "គ្មានឯកសារណារង់ចាំការពិនិត្យទេ។",
  alreadyRunning: (name) => `OCR កំពុងដំណើរការលើ **${name}** រួចហើយ។`,
  cannotRead: (name) => `OCR អានបានតែឯកសារ PDF, PNG និង JPEG ប៉ុណ្ណោះ ដូច្នេះមិនអាចអាន "${name}" បានទេ។`,
  allRead: "ឯកសារទាំងអស់ដែល OCR អាចអានបាន ត្រូវបានដំណើរការរួចហើយ។",

  folderDone: "ថតនេះមាននៅក្នុងឯកសាររបស់ខ្ញុំហើយ។",
  renameDone: "ឯកសារនេះមានឈ្មោះថ្មីហើយ។",
  ocrStarted: (count) => `OCR បានចាប់ផ្តើមលើឯកសារចំនួន ${count}។ ស្ថានភាពខាងក្រោមផ្លាស់ប្តូរដោយស្វ័យប្រវត្តិ។`,
  someFailed: "ឯកសារទាំងនេះមិនអាចចាប់ផ្តើមបានទេ៖",
  allFailed: "OCR មិនអាចចាប់ផ្តើមបានទេ៖",
  wentWrong: "មានបញ្ហាកើតឡើង។",

  documentGone: "ខ្ញុំរកឯកសារនោះមិនឃើញទៀតទេ។ វាប្រហែលជាត្រូវបានលុប។",
  documentTrashed: "ឯកសារនោះនៅក្នុងធុងសំរាម។ សូមស្តារវាជាមុនសិន ឬសួរអំពីឯកសារផ្សេង។",
  fieldsFound: (count) => `ខ្ញុំបានរកឃើញព័ត៌មានចំនួន **${count}** នៅក្នុងឯកសារនេះ។`,
  noFields: "មិនទាន់មានព័ត៌មានណាត្រូវបានទាញយកពីឯកសារនេះទេ។",
  total: (name, value) => `ចំនួនសរុបនៅលើ **${name}** គឺ **${value}**។`,
  noTotal: (name) => `ខ្ញុំរកចំនួនសរុបនៅលើ **${name}** មិនឃើញទេ។`,
  number: (name, value) => `លេខឯកសារនៅលើ **${name}** គឺ **${value}**។`,
  noNumber: (name) => `ខ្ញុំរកលេខឯកសារនៅលើ **${name}** មិនឃើញទេ។`,
  supplier: (name, value) => `ឈ្មោះនៅលើ **${name}** គឺ **${value}**។`,
  noSupplier: (name) => `ខ្ញុំរកឈ្មោះអ្នកផ្គត់ផ្គង់ ឬអ្នកលក់នៅលើ **${name}** មិនឃើញទេ។`,
  statusOf: (name, status) => `ស្ថានភាព OCR របស់ **${name}** គឺ **${status}**។`,
  aboutDocument: (name) =>
    `ខ្ញុំអាចប្រាប់អ្នកអំពីចំនួនសរុប លេខឯកសារ អ្នកផ្គត់ផ្គង់ ស្ថានភាព ឬព័ត៌មានដែលបានទាញយកពី **${name}** ដំណើរការ OCR លើវា ឬប្តូរឈ្មោះវា។`,

  failedList: (count) => `ឯកសារចំនួន **${count}** ដែល OCR បរាជ័យ។`,
  reviewList: (count) => `ឯកសារចំនួន **${count}** ដែលត្រូវពិនិត្យ។`,
  empty: "កន្លែងធ្វើការនេះមិនទាន់មានឯកសារទេ។",
  summary: (count) => `កន្លែងធ្វើការនេះមានឯកសារចំនួន **${count}**។`,
  counts: (count, folders) => `កន្លែងធ្វើការនេះមានឯកសារចំនួន **${count}** ក្នុងថតចំនួន **${folders}**។ មិនរាប់បញ្ចូលធុងសំរាមទេ។`,
};

export const PHRASES: Record<Lang, Phrases> = { en, km };

/**
 * The English request a Khmer one means, so both languages follow the same
 * rules. Khmer has no spaces between words, and one sound (្ត) is written in
 * two ways.
 */
export function khmerToRequest(text: string, hasDocument: boolean): string {
  const folder = text.match(/(?:បង្កើត|បន្ថែម).*?ថត(?:ឯកសារ)?(?:ថ្មី)?\s*(?:ដែល)?(?:មាន)?(?:ឈ្មោះ|ហៅ)?(?:ថា)?\s*[៖:]?\s*(.*)$/);
  const rename = text.match(/(?:ប្[តដ]ូរ|ដូរ|កែ)ឈ្មោះ(?:.*?(?:ទៅជា|ទៅ|ជា)\s*(.*))?/);

  if (/ដូចម្[តដ]េច|យ៉ាងណា|យ៉ាងដូច|អាចធ្វើអ្វី|ជំនួយ/.test(text)) return "What can you do?";
  if (folder) return `Create a folder called ${folder[1]}`;
  if (rename) return `Rename this document to ${rename[1] ?? ""}`;
  if (/ម្[តដ]ងទៀត|ឡើងវិញ/.test(text)) return "Retry failed OCR";
  if (/បរាជ័យ/.test(text)) return "Which documents failed OCR?";
  if (/(ដំណើរការ|ចាប់ផ្[តដ]ើម|ធ្វើ|រត់|អាន).*(OCR|ឯកសារ)/i.test(text)) return "Run OCR on documents";
  if (/ពិនិត្យ/.test(text)) return "Which documents need review?";
  if (hasDocument) {
    if (/សរុប|ទឹកប្រាក់|តម្លៃ|ប៉ុន្មាន/.test(text)) return "What is the total?";
    if (/ផ្គត់ផ្គង់|អ្នកលក់|ក្រុមហ៊ុន|នរណា|អ្នកណា/.test(text)) return "Who is the supplier?";
    if (/លេខ/.test(text)) return "What is the number?";
    if (/ស្ថានភាព/.test(text)) return "Status?";
    if (/ព័ត៌មាន|បង្ហាញ|សង្ខេប|ខ្លឹមសារ|អ្វី/.test(text)) return "Show the extracted fields";
  }
  if (/សង្ខេប/.test(text)) return "Summarize this workspace";
  if (/ប៉ុន្មាន|ចំនួន/.test(text)) return "How many documents are there?";
  return "";
}
