"use client";

// AI Elements "chain-of-thought" (registry.ai-sdk.dev), on this app's Base UI
// Collapsible, so the Radix state helper isn't needed.

import { ChevronDownIcon, DotIcon, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export const ChainOfThought = ({ className, ...props }: ComponentProps<typeof Collapsible>) => (
  <Collapsible className={cn("not-prose w-full", className)} {...props} />
);

export const ChainOfThoughtHeader = ({ className, children, ...props }: ComponentProps<typeof CollapsibleTrigger>) => (
  <CollapsibleTrigger
    className={cn(
      "group/thought flex max-w-full items-center gap-1.5 rounded-md text-left text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    {...props}
  >
    {children}
    <ChevronDownIcon className="size-4 shrink-0 transition-transform group-data-panel-open/thought:rotate-180" aria-hidden />
  </CollapsibleTrigger>
);

export const ChainOfThoughtContent = ({ className, ...props }: ComponentProps<typeof CollapsibleContent>) => (
  <CollapsibleContent
    className={cn(
      "h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0",
      className,
    )}
    {...props}
  />
);

export type ChainOfThoughtStepProps = ComponentProps<"li"> & {
  icon?: LucideIcon;
  label: ReactNode;
  status?: "complete" | "active";
};

export const ChainOfThoughtStep = ({ className, icon: Icon = DotIcon, label, status = "complete", ...props }: ChainOfThoughtStepProps) => (
  <li
    className={cn(
      "group/step relative flex gap-2 pb-2.5 text-sm duration-300 last:pb-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2",
      status === "active" ? "text-foreground" : "text-muted-foreground",
      className,
    )}
    {...props}
  >
    <span className="relative mt-0.5 shrink-0">
      <Icon className={cn("size-4", status === "active" && "motion-safe:animate-pulse")} aria-hidden />
      <span className="absolute top-5 -bottom-2 left-1/2 w-px bg-border group-last/step:hidden" aria-hidden />
    </span>
    <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
  </li>
);
