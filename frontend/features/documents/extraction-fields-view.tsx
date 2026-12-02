"use client";

import * as React from "react";

import { EmptyState } from "@/components/shared/states";
import { formatFieldLabel } from "@/features/documents/field-labels";
import { cn } from "@/lib/utils";
import type { ExtractedFieldValue } from "@/lib/types";

/**
 * Read-only view of extracted fields with raw vs corrected comparison
 * (spec §6: raw model output stays separate from user corrections).
 * Missing values render the documented "Not found" state.
 */
export function ExtractionFieldsView({
  rawFields,
  correctedFields,
  className,
}: {
  rawFields?: Record<string, ExtractedFieldValue>;
  correctedFields?: Record<string, ExtractedFieldValue>;
  className?: string;
}) {
  const keys = Object.keys(rawFields ?? {});
  if (keys.length === 0) {
    return (
      <EmptyState
        className={cn("border-dashed p-6", className)}
        title="No extracted fields yet"
        description="Run OCR on this document to populate the extracted fields."
      />
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-xl border", className)}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Field</th>
            <th className="px-3 py-2 font-medium">Extracted</th>
            {correctedFields ? <th className="px-3 py-2 font-medium">Corrected</th> : null}
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const raw = rawFields?.[key];
            const corrected = correctedFields?.[key];
            const changed =
              corrected !== undefined && String(corrected) !== String(raw ?? "");
            return (
              <tr key={key} className="border-b last:border-0">
                <td className="px-3 py-2 align-top text-muted-foreground">
                  {formatFieldLabel(key)}
                </td>
                <td className="px-3 py-2 align-top">
                  {raw === null || raw === undefined ? (
                    <span className="text-muted-foreground italic">Not found</span>
                  ) : (
                    String(raw)
                  )}
                </td>
                {correctedFields ? (
                  <td className={cn("px-3 py-2 align-top", changed && "text-primary")}>
                    {corrected === null || corrected === undefined ? (
                      <span className="text-muted-foreground italic">Not found</span>
                    ) : (
                      String(corrected)
                    )}
                    {changed ? <span className="ml-1 text-[10px]">(edited)</span> : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
