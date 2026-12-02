import type { FilterOption } from "@/lib/data-table/registries";

/**
 * Isolated demo datasets for the JSON DataTable system.
 *
 * Fully deterministic (stable hash rounding, no randomness) and clearly
 * labelled demo data. The mock adapter can be replaced by a real REST
 * adapter later without touching any table UI.
 */

export type QuotationRow = {
  id: string;
  quotationNo: string;
  businessParty: string;
  revision: string;
  tradeDirection: "IMPORT" | "EXPORT";
  grandTotal: number;
  currency: string;
  createdBy: string;
  createdAt: string;
};

export type UserRow = {
  id: string;
  name: string;
  email: string;
  position: string;
  role: "owner" | "member" | "viewer";
  status: "active" | "disabled";
  lastLoginAt: string | null;
};

export type AuditRow = {
  id: string;
  at: string;
  userName: string;
  action: string;
  doctype: string;
  details: string;
  severity: "info" | "warning" | "critical";
};

function stableNumber(seed: number, mod: number): number {
  return Math.abs(Math.imul(seed, 2654435761) % mod);
}

function minutesAgoIso(minutes: number): string {
  const base = Date.parse("2026-11-27T15:00:00.000Z");
  return new Date(base - minutes * 60_000).toISOString();
}

// ── Quotations (screenshot-like data, 200 records) ──────────────────────────

const CREATORS = ["Moeng Kimheang", "Sokha Chan", "Vida Pich"];

function createQuotationDataset(): QuotationRow[] {
  const rows: QuotationRow[] = [];
  let minutes = 0;
  for (let i = 0; i < 200; i++) {
    const no = `Q2026-${String(600 - i).padStart(6, "0")}`;
    const customerGroup = i < 6 ? 0 : stableNumber(i, 4);
    const businessParty =
      customerGroup === 0
        ? "Demo Customer One Co., Ltd."
        : `E2E Customer 6${2800 + customerGroup}${String(stableNumber(i * 7, 100000)).padStart(5, "0")}`;
    const tradeDirection = stableNumber(i * 3, 10) < 7 ? "IMPORT" : "EXPORT";
    const grandTotal = customerGroup === 0 ? 0 : 100 + stableNumber(i * 13, 900);
    minutes += stableNumber(i + 1, 4) + 1;
    rows.push({
      id: `quo-${String(600 - i).padStart(6, "0")}`,
      quotationNo: no,
      businessParty,
      revision: "R01",
      tradeDirection: tradeDirection as QuotationRow["tradeDirection"],
      grandTotal,
      currency: "USD",
      createdBy: CREATORS[i % CREATORS.length],
      createdAt: minutesAgoIso(minutes),
    });
  }
  return rows;
}

// ── Users (client-mode table) ───────────────────────────────────────────────

const FIRST = ["Dara", "Sokha", "Vida", "Ratana", "Sophy", "Nita", "Malis", "Bopha", "Chan", "Sopheak"];
const LAST = ["Chen", "Pich", "Lim", "Nhep", "Kim", "Sou", "Tep", "Long"];
const POSITIONS = ["Operations Manager", "Data Analyst", "Finance Officer", "OCR Reviewer", "External Auditor", "Support Agent"];

function createUserDataset(): UserRow[] {
  return Array.from({ length: 24 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}`;
    const role = i === 0 ? "owner" : i % 5 === 0 ? "viewer" : "member";
    return {
      id: `usr-${String(i + 1).padStart(3, "0")}`,
      name,
      email: `${FIRST[i % FIRST.length].toLowerCase()}${i}@smartocr.local`,
      position: POSITIONS[i % POSITIONS.length],
      role: role as UserRow["role"],
      status: i % 7 === 3 ? "disabled" : "active",
      lastLoginAt: i % 7 === 3 ? null : minutesAgoIso(i * 37 + 5),
    };
  });
}

// ── Audit logs (server-mode table) ─────────────────────────────────────────

const AUDIT_ACTIONS = ["Create", "Update", "Delete", "Submit", "Cancel", "Review", "Start", "Fail"];
const DOCTYPES = ["Quotation", "Document", "OCR Job", "User", "Role", "API Key", "Payment"];
const DETAILS = [
  "Record changed via demo workspace action",
  "Bulk archive of expired records",
  "Permission matrix updated for role",
  "Failed OCR retried after review",
  "Session signed in from demo console",
];

function createAuditDataset(): AuditRow[] {
  return Array.from({ length: 150 }, (_, i) => {
    const severityRoll = stableNumber(i * 11, 10);
    return {
      id: `aud-${String(150 - i).padStart(4, "0")}`,
      at: minutesAgoIso(i * 19 + 2),
      userName: CREATORS[i % CREATORS.length],
      action: AUDIT_ACTIONS[stableNumber(i * 5, AUDIT_ACTIONS.length)],
      doctype: DOCTYPES[stableNumber(i * 3, DOCTYPES.length)],
      details: `${DETAILS[stableNumber(i * 7, DETAILS.length)]} (#${150 - i})`,
      severity: (severityRoll < 6 ? "info" : severityRoll < 9 ? "warning" : "critical") as AuditRow["severity"],
    };
  });
}

// ── Dataset registry ───────────────────────────────────────────────────────

type Row = Record<string, unknown>;

const datasetRegistry = new Map<string, () => Row[]>([
  ["quotations", () => createQuotationDataset() as unknown as Row[]],
  ["users", () => createUserDataset() as unknown as Row[]],
  ["audit", () => createAuditDataset() as unknown as Row[]],
]);

export function registerDataset(id: string, factory: () => Row[]): void {
  datasetRegistry.set(id, factory);
}

export function getDataset(id: string): Row[] {
  const factory = datasetRegistry.get(id);
  if (!factory) {
    throw new Error(`[DataTable] Unknown dataset "${id}". Register it via registerDataset().`);
  }
  // Fresh copy per request so in-memory mutations cannot leak between calls.
  return structuredClone(factory());
}

/** Async option sources (async-select filters). */
export const DEMO_OPTION_SOURCES = {
  businessParties: async (): Promise<FilterOption[]> =>
    createQuotationDataset()
      .map((row) => row.businessParty)
      .filter((party, index, all) => all.indexOf(party) === index)
      .slice(0, 50)
      .map((party) => ({ label: party, value: party })),
  auditDoctypes: async (): Promise<FilterOption[]> =>
    [...new Set(createAuditDataset().map((row) => row.doctype))]
      .sort()
      .map((doctype) => ({ label: doctype, value: doctype })),
};
