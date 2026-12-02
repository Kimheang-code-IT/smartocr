"use client";

import * as React from "react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAssistant } from "@/components/assistant/assistant-context";
import { AssistantPanel } from "@/components/assistant/assistant-panel";

/**
 * The single global right-side assistant Sheet, hosted once by the app shell
 * so it is reachable from every authenticated page (spec §7). Reopening it
 * never clears the draft or the conversation.
 */
export function AiAssistantSheet() {
  const { open, setOpen } = useAssistant();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="flex flex-col gap-0 p-0 sm:max-w-sm md:w-[420px]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>AI Assistant</SheetTitle>
          <SheetDescription>
            AI assistant chat for the SmartOCR workspace.
          </SheetDescription>
        </SheetHeader>
        <AssistantPanel />
      </SheetContent>
    </Sheet>
  );
}
