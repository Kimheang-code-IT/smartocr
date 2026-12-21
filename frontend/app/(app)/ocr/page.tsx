import { Suspense } from "react";
import { OcrWorkspace } from "@/features/ocr/ocr-workspace";
import { LoadingState } from "@/components/shared/states";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ documentId?: string }>;
}) {
  const { documentId } = await searchParams;
  return (
    <Suspense fallback={<LoadingState label="Loading OCR workspace…" />}>
      <OcrWorkspace initialDocumentId={documentId} />
    </Suspense>
  );
}
