"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Ellipsis, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  getIcon,
  type ActionPayload,
} from "@/lib/data-table/registries";
import { hasPermission } from "@/lib/data-table/permissions";
import type { TableConfig } from "@/lib/data-table/schema";

/**
 * Configuration-driven page header: sidebar toggle, title, refresh,
 * more-actions dropdown, primary create button and additional buttons.
 * Every action resolves icon, variant, permission and handler from config.
 */

export type TablePageHeaderProps = {
  config: TableConfig;
  onAction: (
    handlerId: string,
    payload: Partial<Pick<ActionPayload, "row" | "rows" | "href">>,
  ) => void;
};

export function TablePageHeader({ config, onAction }: TablePageHeaderProps) {
  const router = useRouter();

  // Header-action `handler` is optional in the config schema (validation
  // enforces it per action type); no-op when absent.
  const dispatch = (handlerId: string | undefined, href?: string) => {
    if (!handlerId) return;
    if (handlerId === "navigate" && href && !href.includes("{id}")) {
      // Client-side navigation for internal links.
      if (href.startsWith("/")) {
        router.push(href);
        return;
      }
    }
    onAction(handlerId, { href });
  };

  return (
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 pt-5 pb-4 md:px-8 md:pt-6">
      <div className="flex min-w-0 items-center gap-2">
        {config.header.showSidebarToggle ? (
          <>
            <SidebarTrigger aria-label="Toggle sidebar" />
            <Separator orientation="vertical" className="mr-1 h-5" />
          </>
        ) : null}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight">{config.header.title}</h1>
          {config.header.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{config.header.description}</p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {config.header.actions.map((action) => {
          if (action.type === "dropdown") {
            const items = (action.items ?? []).filter(
              (item) => !item.permission || hasPermission(item.permission),
            );
            if (!items.length) return null;
            const Icon = action.icon ? getIcon(action.icon) : Ellipsis;
            return (
              <DropdownMenu key={action.id}>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant={action.variant}
                      size="icon"
                      aria-label={action.label ?? "More actions"}
                      disabled={action.disabled}
                    />
                  }
                >
                  <Icon className="size-4" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {items.map((item) => {
                    const ItemIcon = item.icon ? getIcon(item.icon) : undefined;
                    return (
                      <DropdownMenuItem
                        key={item.id}
                        className={item.destructive ? "text-destructive focus:text-destructive" : undefined}
                        onSelect={() => dispatch(item.handler, item.id === action.id ? action.href : undefined)}
                      >
                        {ItemIcon ? <ItemIcon className="size-4" aria-hidden="true" /> : null}
                        {item.label}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          }

          const allowed = !action.permission || hasPermission(action.permission);
          if (!allowed) return null;
          const isCreate =
            action.label != null &&
            action.variant === "default" &&
            action.href !== undefined;
          const Icon = action.icon
            ? getIcon(action.icon)
            : isCreate
              ? Plus
              : action.handler === "refresh"
                ? RefreshCw
                : undefined;
          const label = action.label ?? undefined;
          return (
            <Button
              key={action.id}
              variant={action.variant}
              size={label ? "sm" : "icon"}
              disabled={action.disabled}
              aria-label={label ?? action.id}
              title={label ?? action.id}
              onClick={() => dispatch(action.handler, action.href)}
            >
              {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
              {label ? <span>{label}</span> : null}
            </Button>
          );
        })}
      </div>
    </header>
  );
}
