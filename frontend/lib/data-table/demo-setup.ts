import { ensureDataAdaptersRegistered } from "@/lib/data-table/adapters";
import { registerOptionSources } from "@/lib/data-table/registries";
import { DEMO_OPTION_SOURCES } from "@/lib/data-table/datasets";

/**
 * Demo bootstrap: registers the isolated demo datasets' option sources and
 * the built-in data adapters once per app instance. The production path
 * would register real option sources / adapters here instead.
 */

let done = false;

export function ensureDataTableSetup(): void {
  if (done) return;
  done = true;
  ensureDataAdaptersRegistered();
  registerOptionSources(DEMO_OPTION_SOURCES);
}
