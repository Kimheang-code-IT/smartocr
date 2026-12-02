import { Suspense } from "react";
import { DataTable } from "@/components/shared/json-data-table";
import config from "@/configs/tables/quotations.json";

export default function QuotationsPage() {
  // Suspense: the DataTable reads/writes URL search params (URL sync).
  return (
    <Suspense fallback={null}>
      <DataTable config={config} />
    </Suspense>
  );
}
