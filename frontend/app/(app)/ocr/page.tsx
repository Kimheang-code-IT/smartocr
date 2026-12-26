import { Suspense } from "react";

import { LoadingState } from "@/components/shared/states";
import { OcrPage } from "@/features/ocr/ocr-page";

export default function OcrRoute() {
  return (
    <Suspense fallback={<LoadingState />}>
      <OcrPage />
    </Suspense>
  );
}
