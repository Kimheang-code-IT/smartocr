"use client";

import * as React from "react";

import { showProblem } from "@/lib/problem";

/** Copies text; `copied` is true for a moment so the button can show a tick. */
export function useCopy(): { copied: boolean; copy: (text: string) => Promise<boolean> } {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const copy = React.useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      showProblem("Couldn't copy. Select the text and copy it yourself.");
      return false;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
    return true;
  }, []);

  return { copied, copy };
}
