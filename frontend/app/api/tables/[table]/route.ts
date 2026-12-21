import { NextRequest, NextResponse } from "next/server";
import quotationsConfig from "@/configs/tables/quotations.json";
import auditLogsConfig from "@/configs/tables/audit-logs.json";
import { ensureDataTableSetup } from "@/lib/data-table/demo-setup";
import { parseTableQuery } from "@/lib/data-table/adapters";
import { applyTableQuery } from "@/lib/data-table/query-engine";
import { getDataset } from "@/lib/data-table/datasets";
import { parseTableConfig, type TableConfig } from "@/lib/data-table/schema";

/**
 * Server-side table endpoint (server mode demo).
 *
 * Serves any registered table configuration through the shared query engine:
 * search, filters, sorting, pagination and summary aggregates are all applied
 * server-side and returned in the normalized response shape
 * { data, pagination, summary }. Replace `getDataset` with the real data
 * layer later — the endpoint contract stays the same.
 */

const CONFIGS: Record<string, TableConfig> = {
  quotations: parseTableConfig(quotationsConfig),
  "audit-logs": parseTableConfig(auditLogsConfig),
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ table: string }> },
) {
  const { table } = await context.params;
  const config = CONFIGS[table];
  if (!config) {
    return NextResponse.json(
      { error: `Unknown table "${table}". Registered: ${Object.keys(CONFIGS).join(", ")}` },
      { status: 404 },
    );
  }

  if (config.dataSource.mode !== "server" || !config.dataSource.dataset) {
    return NextResponse.json(
      { error: `Table "${table}" is not configured for server mode.` },
      { status: 400 },
    );
  }

  ensureDataTableSetup();

  const url = new URL(request.url);
  const query = parseTableQuery(url.searchParams, config);
  const rows = getDataset(config.dataSource.dataset);
  const result = applyTableQuery(rows, query, config);

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
