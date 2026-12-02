/** Field-label formatting shared by the extraction views (single definition). */
export function formatFieldLabel(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
