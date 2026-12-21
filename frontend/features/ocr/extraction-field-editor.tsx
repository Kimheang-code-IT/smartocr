"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { checkCalculatorConsistency, fieldsForDocument, type FieldDefinition } from "@/features/ocr/field-schemas";
import { formatFieldLabel } from "@/features/documents/field-labels";
import type { Document, DocumentCategory, ExtractedFieldValue } from "@/lib/types";

/**
 * ExtractionFieldEditor (spec §6): type-specific editable fields, "Not
 * found" placeholders for missing values, and the documented calculator
 * consistency check for invoices. Edits stay local until Save.
 */
export function ExtractionFieldEditor({
  doc,
  values,
  onValuesChange,
}: {
  doc: Document;
  values: Record<string, string>;
  onValuesChange: (values: Record<string, string>) => void;
}) {
  const category: DocumentCategory = doc.category;
  const fields = fieldsForDocument(category, doc.extractedFields);
  const consistencyError = checkCalculatorConsistency(values);

  const set = (key: string, value: string) => {
    onValuesChange({ ...values, [key]: value });
  };

  return (
    <div className="flex flex-col gap-3">
      {consistencyError ? (
        <Alert variant="destructive">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-4" />
          <AlertTitle>Amounts do not add up</AlertTitle>
          <AlertDescription>{consistencyError} Fix the values before exporting.</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-2.5 sm:grid-cols-2">
        {fields.map((field) => (
          <FieldInput
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            fallback={doc.extractedFields?.[field.key]}
            onChange={(value) => set(field.key, value)}
          />
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Missing values are shown as <span className="italic">Not found</span> — the app never
        fabricates values. Saved corrections are stored separately from the raw extraction.
      </p>
    </div>
  );
}

function FieldInput({
  field,
  value,
  fallback,
  onChange,
}: {
  field: FieldDefinition;
  value: string;
  fallback: ExtractedFieldValue | undefined;
  onChange: (value: string) => void;
}) {
  const id = `field-${field.key}`;
  const notFound = value === "" && (fallback === null || fallback === undefined);
  const numeric = field.kind === "currency" || field.kind === "number";

  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {formatFieldLabel(field.label)}
        {numeric ? <Badge variant="outline" className="text-[9px] font-normal">number</Badge> : null}
      </label>
      <Input
        id={id}
        inputMode={numeric ? "decimal" : undefined}
        value={value}
        placeholder={notFound ? "Not found" : ""}
        aria-invalid={numeric && value !== "" && Number.isNaN(Number(value))}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  );
}
