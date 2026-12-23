"use client";

import dynamic from "next/dynamic";

import { useAssistant } from "@/components/assistant/assistant-context";
import { LoadingState } from "@/components/shared/states";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/lib/preferences";
import { useMediaQuery } from "@/hooks/use-mobile";

function PanelLoading() {
  return <LoadingState label={useT()("assistant.loadingPanel")} />;
}

// Loaded on first use: its Markdown renderer is the largest script in the app.
const AssistantPanel = dynamic(
  () => import("@/components/assistant/assistant-panel").then((module) => module.AssistantPanel),
  { ssr: false, loading: PanelLoading },
);

/**
 * The one assistant panel, placed by the app shell. On wide screens it sits
 * beside the page, which stays usable; on smaller ones it opens over it.
 */
export function AssistantHost() {
  const t = useT();
  const { open, setOpen } = useAssistant();
  const wide = useMediaQuery("(min-width: 1280px)");

  if (wide) {
    return open ? (
      <aside
        id="assistant-panel"
        aria-label={t("assistant.title")}
        className="my-2 mr-2 flex w-88 shrink-0 flex-col overflow-hidden rounded-[12px] bg-background shadow-sm"
      >
        <AssistantPanel />
      </aside>
    ) : null;
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent id="assistant-panel" side="right" showCloseButton={false} className="flex w-full flex-col gap-0 p-0 sm:max-w-sm">
        <SheetTitle className="sr-only">{t("assistant.title")}</SheetTitle>
        <SheetDescription className="sr-only">{t("assistant.description")}</SheetDescription>
        <AssistantPanel />
      </SheetContent>
    </Sheet>
  );
}
