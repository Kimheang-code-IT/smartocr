import { Suspense } from "react";

import { HelpPage } from "@/features/help/help-page";
import { LoadingState } from "@/components/shared/states";

export default function Page() {
  return (
    <Suspense fallback={<LoadingState label="Loading documentation…" />}>
      <HelpPage />
    </Suspense>
  );
}
