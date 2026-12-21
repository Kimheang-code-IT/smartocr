// Generates public/demo/sample-invoice.pdf — a minimal, valid one-page PDF
// with the fixture invoice text (matches doc-inv-001 fixtures).
const fs = require("fs");
const path = require("path");

const lines = [
  "MEKONG OFFICE SUPPLY CO.",
  "Invoice INV-2026-014",
  "Issued: 2026-10-04    Due: 2026-11-03",
  "",
  "Copy paper A4 x20 boxes .......... 120.00",
  "Toner cartridge .................... 86.00",
  "Stapler set ......................... 40.00",
  "",
  "Subtotal .......................... 246.00 USD",
  "VAT 10% ............................  24.60 USD",
  "TOTAL .............................  270.60 USD",
];

const contentLines = [
  "BT /F1 16 Tf 60 760 Td (MEKONG OFFICE SUPPLY CO.) Tj ET",
  "BT /F1 12 Tf 60 730 Td (Invoice INV-2026-014) Tj ET",
];
lines.slice(2).forEach((line, i) => {
  const y = 710 - i * 20;
  const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  contentLines.push(`BT /F1 10 Tf 60 ${y} Td (${escaped}) Tj ET`);
});
const stream = contentLines.join("\n");

const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
];

let pdf = "%PDF-1.4\n";
const offsets = [];
objects.forEach((body, index) => {
  offsets.push(pdf.length);
  pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
});
const xrefStart = pdf.length;
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const offset of offsets) {
  pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
}
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

const out = path.join(__dirname, "..", "public", "demo", "sample-invoice.pdf");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, pdf, "latin1");
console.log("Wrote", out, fs.statSync(out).size, "bytes");
