"use client";

import * as React from "react";

import { useAssistant } from "@/components/assistant/assistant-context";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

const WIDE = "(min-width: 1280px)";

function useIsWide(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * The one assistant panel, placed by the app shell. On wide screens it sits
 * beside the page, which stays usable; on smaller ones it opens over it.
 */
export function AssistantHost() {
  const { open, setOpen } = useAssistant();
  const wide = useIsWide();

  if (wide) {
    return open ? (
      <aside
        id="assistant-panel"
        aria-label="AI Assistant"
        className="my-2 mr-2 flex w-88 shrink-0 flex-col overflow-hidden rounded-[12px] bg-background shadow-sm"
      >
        <AssistantPanel />
      </aside>
    ) : null;
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent id="assistant-panel" side="right" showCloseButton={false} className="flex w-full flex-col gap-0 p-0 sm:max-w-sm">
        <SheetTitle className="sr-only">AI Assistant</SheetTitle>
        <SheetDescription className="sr-only">Ask about this workspace, or ask for something to be done.</SheetDescription>
        <AssistantPanel />
      </SheetContent>
    </Sheet>
  );
}
