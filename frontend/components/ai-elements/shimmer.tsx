import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** Text with a light moving across it (`.shimmer-text` in globals.css; a `text-` name would be merged away by `cn`). */
export function Shimmer({ children, className }: { children: string; className?: string }) {
  return (
    <span
      className={cn("shimmer-text relative inline-block bg-clip-text text-transparent", className)}
      style={{ "--spread": `${children.length * 2}px` } as CSSProperties}
    >
      {children}
    </span>
  );
}
