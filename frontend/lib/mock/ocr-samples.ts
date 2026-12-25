import type { Document, OcrResult } from "@/lib/types";

/** Example OCR results for when no OCR engine is connected. Not read from any file. */

const INVOICE_TEXT = `INVOICE INV-2026-0042
Date: 18 December 2026
Bill to: [Customer name]

ប្រភេទ សេវាកម្ម ចំនួន តម្លៃរួមគ្រប់ [TIN]

Item          Qty   Unit price   Amount
Printing service   2   $15.00   $30.00
Delivery           1    $5.00    $5.00
Total                            $35.00`

const INVOICE_TABLE = `| Item             | Qty | Unit price | Amount |
| ---------------- | --- | ---------- | ------ |
| Printing service | 2   | $15.00     | $30.00 |
| Delivery         | 1   | $5.00      | $5.00  |
| **Total**        |     |            | **$35.00** |`

const RECEIPT_TEXT = `LUCKY MART
Receipt #R-88413
2026-12-20 14:32

Rice 1kg            $2.50
Water 2L            $1.00
សាច់មាន់ ១គីឡូ        $4.50
ផ្លែចំការមាន         $3.00

TOTAL               $11.00
អរគុណដែលបានទិញ!`

const RECEIPT_TABLE = `| Item       | Price  |
| ---------- | ------ |
| Rice 1kg   | $2.50  |
| Water 2L   | $1.00  |
| សាច់មាន់    | $4.50  |
| ផ្លែចំការមាន | $3.00  |
| **TOTAL**  | **$11.00** |`

const KHMER_TEXT = `បញ្ជីការផ្គត់ផ្គង់ — ក្រុមហ៊ុន ABC

កាលបរិច្ឆេទ៖ ២០ ធ្នូ ២០២៦
អាជ្ញាបណ្ណអតិថិជន៖ ០០២៣៤

លិខិតសំគាល់៖
ផលិតផលទាំងអស់ត្រូវបានត្រួតពិនិត្យគុណភាពមុនពេលបញ្ជូន។
ការដឹកជញ្ជូននឹងធ្វើឡើងវិញប្រសិនបើផលិតផលខូចខាត។

| សេវាកម្ម          | ចំនួន | តម្លៃ    |
| បោះពុម្ពឯកសារ     | ១០   | $៥០.០០  |
| ស្កេនឯកសារ        | ៥    | $២០.០០  |`

export function sampleResult(doc: Document, options: { layout: boolean; durationMs: number }): OcrResult {
  const kind = /[\u1780-\u17ff]/.test(doc.name) ? "khmer" : /receipt/i.test(doc.name) ? "receipt" : "invoice";
  const text = doc.extractedText || (kind === "receipt" ? RECEIPT_TEXT : kind === "khmer" ? KHMER_TEXT : INVOICE_TEXT);
  const table =
    kind === "receipt" ? RECEIPT_TABLE : kind === "khmer" ? KHMER_TEXT.slice(KHMER_TEXT.indexOf("|")) : INVOICE_TABLE;
  const structured = doc.extractedFields ?? {
    document: doc.name,
    kind,
    total: kind === "receipt" ? "$11.00" : kind === "khmer" ? "$70.00" : "$35.00",
    currency: "USD",
    language: kind === "khmer" ? "km" : "mixed",
  };
  return {
    text,
    markdown: options.layout ? `# ${doc.name.replace(/\.[^.]+$/, "")}\n\n${text}` : "",
    json: JSON.stringify(structured, null, 2),
    // The sample documents have no table data of their own.
    tables: options.layout && !doc.extractedText ? table : "",
    raw: text,
    pageCount: doc.pageCount ?? null,
    durationMs: options.durationMs,
  };
}
