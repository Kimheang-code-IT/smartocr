import type { DocumentCategory } from "@/lib/types";

/**
 * Type-specific extraction schemas (spec §6). Missing values show
 * "Not found" — never fabricated. Numeric keys drive the consistency check.
 */

export type FieldDefinition = {
  key: string;
  label: string;
  kind: "text" | "date" | "currency" | "number";
};

export const COMMON_FIELDS: FieldDefinition[] = [
  { key: "document_type", label: "Document type", kind: "text" },
  { key: "title", label: "Title", kind: "text" },
  { key: "language", label: "Language", kind: "text" },
  { key: "date", label: "Date", kind: "date" },
];

export const CATEGORY_FIELDS: Record<DocumentCategory, FieldDefinition[]> = {
  invoice: [
    { key: "invoice_number", label: "Invoice number", kind: "text" },
    { key: "supplier", label: "Supplier", kind: "text" },
    { key: "customer", label: "Customer", kind: "text" },
    { key: "issue_date", label: "Issue date", kind: "date" },
    { key: "due_date", label: "Due date", kind: "date" },
    { key: "currency", label: "Currency", kind: "text" },
    { key: "subtotal", label: "Subtotal", kind: "currency" },
    { key: "tax", label: "Tax", kind: "currency" },
    { key: "total", label: "Total", kind: "currency" },
  ],
  receipt: [
    { key: "merchant", label: "Merchant", kind: "text" },
    { key: "transaction_date", label: "Transaction date", kind: "date" },
    { key: "currency", label: "Currency", kind: "text" },
    { key: "total", label: "Total", kind: "currency" },
    { key: "payment_method", label: "Payment method", kind: "text" },
  ],
  form: [
    { key: "form_type", label: "Form type", kind: "text" },
    { key: "applicant_name", label: "Applicant name", kind: "text" },
    { key: "program", label: "Program", kind: "text" },
    { key: "submission_date", label: "Submission date", kind: "date" },
  ],
  report: [
    { key: "report_name", label: "Report name", kind: "text" },
    { key: "period", label: "Period", kind: "text" },
  ],
  other: [],
};

/** Fields to show for a document: common + category-specific, merged with
 * whatever the model actually extracted so unknown-but-present fields are
 * still visible. */
export function fieldsForDocument(
  category: DocumentCategory,
  extracted?: Record<string, unknown>,
): FieldDefinition[] {
  const known = [...COMMON_FIELDS, ...(CATEGORY_FIELDS[category] ?? [])];
  const knownKeys = new Set(known.map((f) => f.key));
  const extra = Object.keys(extracted ?? {})
    .filter((key) => !knownKeys.has(key))
    .map((key) => ({ key, label: key.replaceAll("_", " "), kind: "text" as const }));
  return [...known, ...extra];
}

/** Invoice calculator consistency (spec §6): subtotal + tax must equal total. */
export function checkCalculatorConsistency(
  values: Record<string, string>,
): string | null {
  const num = (key: string) => {
    const raw = values[key];
    if (raw === undefined || raw === "") return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const subtotal = num("subtotal");
  const tax = num("tax");
  const total = num("total");
  if (subtotal === null || tax === null || total === null) return null;
  const sum = Math.round((subtotal + tax) * 100) / 100;
  if (Math.abs(sum - total) > 0.005) {
    return `Inconsistent amounts: subtotal (${subtotal}) + tax (${tax}) = ${sum}, but total is ${total}.`;
  }
  return null;
}
