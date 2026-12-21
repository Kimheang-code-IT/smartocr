import { Suspense } from "react";

import { ExtractionQueuePage } from "@/features/extraction/extraction-queue";
import { LoadingState } from "@/components/shared/states";

export default function Page() {
  return (
    <Suspense fallback={<LoadingState label="Loading jobs…" />}>
      <ExtractionQueuePage />
    </Suspense>
  );
}
