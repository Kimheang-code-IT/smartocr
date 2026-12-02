"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Search01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { FUTURE_API_ROUTES, ROUTES, UPLOAD_LIMITS } from "@/lib/config/env";
import { HELP_SECTIONS } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Help & Support — the documentation center (spec §6). Absorbs the former
 * /api-platform/docs content (Developer API Documentation), plus Getting
 * Started, workspace guides, FAQ and Support. Searchable, with a section
 * TOC, copy-able code examples, and a `?section=` deep link that drives the
 * header breadcrumb. API examples are labelled workspace/planned — FastAPI is
 * not connected.
 */

export function HelpPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const section = searchParams.get("section") ?? "getting-started";
  const [query, setQuery] = React.useState("");

  const selectSection = (id: string) => {
    router.replace(id === "getting-started" ? ROUTES.help : `${ROUTES.help}?section=${id}`, {
      scroll: false,
    });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Example copied");
    } catch {
      toast.error("Copy failed — select the text manually.");
    }
  };

  const q = query.trim().toLowerCase();
  const visible = (id: string): boolean =>
    !q || SECTION_TEXT[id]?.toLowerCase().includes(q) === true;

  return (
    <AppPageLayout>
      <div className="flex min-h-0 flex-1 flex-col gap-4 pb-2 lg:flex-row">
        {/* Documentation search */}
        <div className="relative w-full sm:w-64">
          <HugeiconsIcon
            icon={Search01Icon}
            strokeWidth={2}
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            placeholder="Search documentation…"
            aria-label="Search documentation"
            className="pl-8"
          />
        </div>
        {/* Section navigation (TOC) */}
        <nav
          aria-label="Documentation sections"
          className="flex shrink-0 gap-1 overflow-x-auto lg:h-fit lg:w-56 lg:flex-col lg:overflow-visible lg:sticky lg:top-14"
        >
          {HELP_SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectSection(item.id)}
              aria-current={section === item.id ? "true" : undefined}
              className={cn(
                "shrink-0 rounded-md px-3 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                section === item.id
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground",
                !visible(item.id) && "hidden",
              )}
            >
              {item.title}
            </button>
          ))}
        </nav>

        <div className="min-w-0 flex-1 flex-col gap-4">
          {visible("getting-started") ? (
            <DocCard id="getting-started" active={section === "getting-started"}>
              <h2 className="text-base font-semibold">Getting Started</h2>
              <p className="text-sm text-muted-foreground">
                <strong>SmartOCR</strong> is an AI-powered document processing platform: upload a
                document, run OCR (simulated in this workspace), review the extracted text and fields,
                correct them, and export the results.
              </p>
              <ol className="list-inside list-decimal space-y-1 text-sm">
                <li>
                  <strong>Upload</strong> — use the Upload button in the header (or Documents →
                  New → Upload files). Accepted formats: {UPLOAD_LIMITS.acceptedExtensions.join(", ")} up
                  to 10 MB.
                </li>
                <li>
                  <strong>Process</strong> — open a document and choose <em>Run OCR</em>. The job moves
                  queued → processing → completed/needs review/failed (workspace simulation).
                </li>
                <li>
                  <strong>Review</strong> — extracted text appears in the document preview; fields
                  appear in the OCR Workspace with a “Not found” state for missing values.
                </li>
                <li>
                  <strong>Correct</strong> — edit the fields in the OCR Workspace and choose{" "}
                  <em>Save corrections</em>. Raw extraction is preserved separately.
                </li>
                <li>
                  <strong>Save</strong> — corrections update the document for every module
                  (Documents, Dashboard, Reports).
                </li>
                <li>
                  <strong>Export</strong> — JSON/CSV buttons in the OCR Workspace and document
                  detail page download workspace exports.
                </li>
              </ol>
            </DocCard>
          ) : null}

          {visible("ocr-workspace-guide") ? (
            <DocCard id="ocr-workspace-guide" active={section === "ocr-workspace-guide"}>
              <h2 className="text-base font-semibold">OCR Workspace Guide</h2>
              <ul className="list-inside list-disc space-y-1 text-sm">
                <li><strong>Supported formats:</strong> PDF and images (PNG, JPG, WEBP, SVG) plus text/CSV; 10 MB workspace limit.</li>
                <li><strong>Upload:</strong> from the workspace sidebar (Upload new) or drag-and-drop in Documents.</li>
                <li><strong>Processing status:</strong> Not processed → Queued → Processing → Completed / Needs review / Failed, shown everywhere via status badges.</li>
                <li><strong>Text extraction:</strong> the full recognized text is shown in the preview column.</li>
                <li><strong>Structured extraction:</strong> type-specific fields (invoice totals, receipt merchants, form applicants…). Missing values show “Not found” — the app never fabricates values.</li>
                <li><strong>Manual correction:</strong> editable fields with an invoice calculator consistency check (subtotal + tax must equal total).</li>
                <li><strong>Exporting:</strong> JSON and CSV exports include both extracted and corrected values.</li>
                <li><strong>Failures:</strong> uploads named “unreadable…” intentionally fail to workspace the failure/retry flow; retry recovers on attempt 2.</li>
              </ul>
            </DocCard>
          ) : null}

          {visible("document-management") ? (
            <DocCard id="document-management" active={section === "document-management"}>
              <h2 className="text-base font-semibold">Document Management</h2>
              <ul className="list-inside list-disc space-y-1 text-sm">
                <li><strong>Folders:</strong> create nested folders from New → New folder; names must be unique per folder.</li>
                <li><strong>Uploading:</strong> drag-and-drop or file picker with per-file validation and progress.</li>
                <li><strong>Renaming:</strong> kebab menu → Rename (files may repeat names; folders may not).</li>
                <li><strong>Moving:</strong> kebab menu → Move… with a folder picker that prevents moving a folder into itself.</li>
                <li><strong>Searching:</strong> the table search looks at names and extracted text; the sidebar search searches the whole workspace.</li>
                <li><strong>Filtering &amp; sorting:</strong> type, owner, source, OCR status and modified date compose together; headers sort.</li>
                <li><strong>Downloading:</strong> per-file download from the preview sheet or row menu.</li>
                <li><strong>Deleting &amp; restoring:</strong> trash keeps records recoverable; Delete forever is a separate confirmed action.</li>
                <li><strong>Planned:</strong> sharing, per-folder permissions and cloud storage sync are not implemented in the app.</li>
              </ul>
            </DocCard>
          ) : null}

          {visible("api-documentation") ? (
            <DocCard id="api-documentation" active={section === "api-documentation"}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">Developer API Documentation</h2>
                <Badge variant="outline" className="font-normal">Planned — FastAPI not connected yet</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Reference for the planned OCR API — contract-first, ready for FastAPI
                implementation. Examples use the placeholder <code className="font-mono text-xs">YOUR_API_KEY</code> and cannot
                execute against a real service.
              </p>

              <h3 className="pt-1 text-sm font-semibold">Overview &amp; authentication</h3>
              <p className="text-sm text-muted-foreground">
                Requests authenticate with a developer API key sent as{" "}
                <code className="font-mono text-xs">Authorization: Bearer &lt;key&gt;</code>. Keys are created in{" "}
                <a className="underline underline-offset-2" href={ROUTES.apiKeys}>API Keys</a> (workspace tokens shown once).
                Production backends hash keys, enforce scopes, quotas and HTTPS.
              </p>

              <h3 className="pt-1 text-sm font-semibold">Endpoints</h3>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Method</th>
                      <th className="px-3 py-2 font-medium">Path</th>
                      <th className="px-3 py-2 font-medium">Auth</th>
                    </tr>
                  </thead>
                  <tbody>
                    {FUTURE_API_ROUTES.map((route) => (
                      <tr key={`${route.method} ${route.path}`} className="border-b last:border-0">
                        <td className="px-3 py-1.5 font-mono text-xs">{route.method}</td>
                        <td className="px-3 py-1.5 font-mono text-xs">{route.path}</td>
                        <td className="px-3 py-1.5 text-xs text-muted-foreground">{route.auth}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 className="pt-1 text-sm font-semibold">Request example</h3>
              <CodeExample
                code={`curl -X POST https://api.smartocr.example/api/v1/ocr/extract \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -F "file=@invoice.pdf" \\
  -F "language=en"`}
                onCopy={copy}
              />

              <h3 className="pt-1 text-sm font-semibold">Response example</h3>
              <CodeExample
                code={`{
  "job_id": "job_01HXYZ...",
  "status": "queued",
  "document": { "id": "doc_01HXYZ...", "filename": "invoice.pdf", "pages": 1 },
  "links": {
    "self": "/api/v1/ocr/jobs/job_01HXYZ...",
    "result": "/api/v1/ocr/jobs/job_01HXYZ.../result"
  }
}`}
                onCopy={copy}
              />

              <h3 className="pt-1 text-sm font-semibold">Job status &amp; errors</h3>
              <ul className="list-inside list-disc space-y-1 text-sm">
                <li>Job states mirror the app: queued → processing → completed / needs_review / failed.</li>
                <li>Errors: 400 malformed request, 401 missing/invalid key, 403 scope missing, 404 unknown job, 413 file too large, 429 rate limit/quota exceeded, 500 unexpected error.</li>
                <li><strong>Rate limits/quotas:</strong> enforced per key in production; the Usage page shows the app accounting.</li>
                <li><strong>OpenAPI reference:</strong> <code className="font-mono text-xs">/openapi.json</code> will be served by FastAPI later.</li>
              </ul>

              <h3 className="pt-1 text-sm font-semibold">Integration example (planned)</h3>
              <CodeExample
                code={`// Poll until the job finishes (planned backend)
const job = await fetch(\`/api/v1/ocr/jobs/\${jobId}\`, {
  headers: { Authorization: \`Bearer \${process.env.SMARTOCR_API_KEY}\` },
}).then((r) => r.json());

if (job.status === "completed") {
  const result = await fetch(job.links.result, {
    headers: { Authorization: \`Bearer \${process.env.SMARTOCR_API_KEY}\` },
  }).then((r) => r.json());
  console.log(result.extracted_fields);
}`}
                onCopy={copy}
              />
            </DocCard>
          ) : null}

          {visible("faq") ? (
            <DocCard id="faq" active={section === "faq"}>
              <h2 className="text-base font-semibold">Frequently Asked Questions</h2>
              <FaqItem question="Which file formats are supported?">
                PDF, PNG, JPG/JPEG, WEBP, SVG, TXT and CSV up to 10 MB per file in the app.
              </FaqItem>
              <FaqItem question="Does the system support Khmer OCR?">
                Architecturally yes — Khmer/Unicode filenames render and sort correctly. Full Khmer
                OCR quality arrives with the dots.mOCR integration on the planned backend.
              </FaqItem>
              <FaqItem question="How do I correct extracted text?">
                Open the OCR Workspace, edit the fields, then Save corrections. The raw extraction
                is kept separately and shown under “Raw extraction”.
              </FaqItem>
              <FaqItem question="How do I generate an API key?">
                Open API Keys → Create key. The workspace token is shown exactly once, then only its
                prefix is stored.
              </FaqItem>
              <FaqItem question="Why did OCR processing fail?">
                Demo scans named “unreadable…” intentionally fail so the failure and retry flows
                are visible. Retry recovers with “needs review” from attempt 2.
              </FaqItem>
              <FaqItem question="How can I download extracted data?">
                Use Export JSON / Export CSV on the document detail page or the OCR Workspace;
                both include extracted and corrected values.
              </FaqItem>
            </DocCard>
          ) : null}

          {visible("support") ? (
            <DocCard id="support" active={section === "support"}>
              <h2 className="text-base font-semibold">Support</h2>
              <ul className="list-inside list-disc space-y-1 text-sm">
                <li><strong>Troubleshooting:</strong> if the app looks stuck, use Settings → Developer &amp; API → Reset workspace data, then reload.</li>
                <li><strong>Report an issue:</strong> describe the page, the action and the expected result to the project team (thesis repository issue tracker).</li>
                <li><strong>Application version:</strong> SmartOCR workspace frontend, milestone: frontend-only (mock API).</li>
                <li><strong>System information:</strong> Next.js App Router + React + TypeScript, shadcn/ui (Base UI preset), TanStack Table, AI Elements; all data in-memory mock.</li>
              </ul>
            </DocCard>
          ) : null}

          {q && HELP_SECTIONS.every((s) => !visible(s.id)) ? (
            <Card className="py-6">
              <CardContent className="text-center text-sm text-muted-foreground">
                No documentation matches “{query}”.
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </AppPageLayout>
  );
}

function DocCard({
  id,
  active,
  children,
}: {
  id: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card
      id={id}
      className={cn(
        "gap-3 py-4 scroll-mt-16 transition-colors",
        active && "border-primary/40",
      )}
    >
      <CardHeader className="px-4">
        <CardTitle className="sr-only">{id}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-4">{children}</CardContent>
    </Card>
  );
}

function CodeExample({ code, onCopy }: { code: string; onCopy: (text: string) => void }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg bg-muted/60 p-3 pr-10 font-mono text-[11px] leading-relaxed">
        {code}
      </pre>
      <Button
        size="icon-xs"
        variant="ghost"
        className="absolute top-2 right-2"
        aria-label="Copy example"
        onClick={() => {
          void onCopy(code);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }}
      >
        <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} strokeWidth={2} className="size-3.5" />
      </Button>
    </div>
  );
}

function FaqItem({
  question,
  children,
}: {
  question: string;
  children: React.ReactNode;
}) {
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer select-none font-medium">{question}</summary>
      <p className="mt-1 text-muted-foreground">{children}</p>
    </details>
  );
}

/** Section text index for documentation search. */
const SECTION_TEXT: Record<string, string> = {
  "getting-started":
    "upload process review correct save export ocr simulated json csv workspace",
  "ocr-workspace-guide":
    "formats pdf image upload processing status extraction structured correction export failure retry",
  "document-management":
    "folders upload rename move search filter sort download trash restore sharing planned",
  "api-documentation":
    "api authentication key endpoints extract jobs usage openapi rate limits quota curl example YOUR_API_KEY",
  faq: "formats khmer correct api key failed download faq",
  support: "troubleshooting report issue version system information",
};
