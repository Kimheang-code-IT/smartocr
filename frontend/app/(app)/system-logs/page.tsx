import { Suspense } from "react";
import { DataTable } from "@/components/shared/json-data-table";
import config from "@/configs/tables/audit-logs.json";

export default function SystemLogsPage() {
  // Suspense: the DataTable reads/writes URL search params (URL sync).
  return (
    <Suspense fallback={null}>
      <DataTable config={config} />
    </Suspense>
  );
}
