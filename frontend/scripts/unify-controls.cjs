// Unify toolbar control heights (h-9) and make widths flexible on mobile.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

const edits = [
  ["features/extraction/extraction-queue.tsx", [
    ['<SelectTrigger size="sm" className="w-44" aria-label="Filter by status">', '<SelectTrigger className="w-full sm:w-44" aria-label="Filter by status">'],
    ['<SelectTrigger size="sm" className="w-40" aria-label="Filter by category">', '<SelectTrigger className="w-full sm:w-40" aria-label="Filter by category">'],
    ['className="h-8 w-36"', 'className="w-full sm:w-36"'],
  ]],
  ["features/api-platform/api-keys-page.tsx", [
    ['<SelectTrigger size="sm" className="w-36" aria-label="Filter by status">', '<SelectTrigger className="w-full sm:w-36" aria-label="Filter by status">'],
    ['className="h-8 w-36"', 'className="w-full sm:w-36"'],
  ]],
  ["features/api-platform/api-usage-page.tsx", [
    ['<SelectTrigger size="sm" className="w-36" aria-label="Filter by response status">', '<SelectTrigger className="w-full sm:w-36" aria-label="Filter by response status">'],
    ['className="h-8 w-36"', 'className="w-full sm:w-36"'],
  ]],
  ["features/documents/filter-menu.tsx", [
    ['<SelectTrigger size="sm" aria-label="Filter by type">', '<SelectTrigger className="w-full" aria-label="Filter by type">'],
    ['<SelectTrigger size="sm" aria-label="Filter by owner">', '<SelectTrigger className="w-full" aria-label="Filter by owner">'],
    ['<SelectTrigger size="sm" aria-label="Filter by source">', '<SelectTrigger className="w-full" aria-label="Filter by source">'],
    ['<SelectTrigger size="sm" aria-label="Filter by OCR status">', '<SelectTrigger className="w-full" aria-label="Filter by OCR status">'],
    ['<SelectTrigger size="sm" aria-label="Filter by modified date">', '<SelectTrigger className="w-full" aria-label="Filter by modified date">'],
  ]],
  ["components/shared/data-table.tsx", [
    ['<Button variant="outline" size="icon-sm" aria-label="Refresh" onClick={onRefresh} />', '<Button variant="outline" size="icon" aria-label="Refresh" onClick={onRefresh} />'],
    ['<Button variant="outline" size="icon-sm" aria-label="Toggle sort direction" onClick={toggleSortDirection} />', '<Button variant="outline" size="icon" aria-label="Toggle sort direction" onClick={toggleSortDirection} />'],
    ['<Button variant="outline" size="icon-sm" aria-label="Toggle columns" />', '<Button variant="outline" size="icon" aria-label="Toggle columns" />'],
  ]],
  ["features/documents/documents-page.tsx", [
    ['<DropdownMenuTrigger render={<Button size="sm" />}>', '<DropdownMenuTrigger render={<Button />}>'],
    ['<DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-label="Sort" />}>', '<DropdownMenuTrigger render={<Button variant="outline" aria-label="Sort" />}>'],
    ['<Button variant="outline" size="sm" onClick={() => router.push(`${ROUTES.documents}?trashed=1`)} aria-pressed={trashed}>', '<Button variant="outline" onClick={() => router.push(`${ROUTES.documents}?trashed=1`)} aria-pressed={trashed}>'],
    ['<DropdownMenuTrigger\n        render={<Button variant="outline" size="sm" aria-label={`Actions for folder ${folder.name}`} />}', '<DropdownMenuTrigger\n        render={<Button variant="outline" aria-label={`Actions for folder ${folder.name}`} />}'],
  ]],
  ["features/help/help-page.tsx", [
    ['className="h-9 pl-8"', 'className="pl-8"'],
  ]],
  ["features/reports/reports-page.tsx", [
    ['className="w-40"', 'className="w-full sm:w-40"'],
  ]],
];

let touched = 0;
for (const [file, pairs] of edits) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) { console.log("MISSING FILE:", file); continue; }
  let text = fs.readFileSync(full, "utf8");
  for (const [from, to] of pairs) {
    while (text.includes(from)) {
      text = text.replace(from, to);
      touched++;
    }
  }
  fs.writeFileSync(full, text);
}
console.log("applied:", touched);
