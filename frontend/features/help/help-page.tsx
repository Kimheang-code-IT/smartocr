"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AppPageLayout } from "@/components/shared/app-page-layout";
import { FUTURE_API_ROUTES, ROUTES, UPLOAD_LIMITS } from "@/lib/config/env";
import { HELP_SECTIONS } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Help & Support — the documentation center (spec §6). Absorbs the former
 * /api-platform/docs content (Developer API Documentation), plus Getting
 * Started, workspace guides, FAQ and Support. One section at a time with a
 * sticky section menu, Previous/Next links, copy-able code examples and a
 * `?section=` deep link that drives the header breadcrumb. API examples are
 * labelled planned — FastAPI is not connected.
 */

type SectionId = (typeof HELP_SECTIONS)[number]["id"];

const SECTION_INTRO: Record<SectionId, string> = {
  "getting-started": "Upload a document, run OCR, review and correct the results, then export.",
  "ocr-workspace-guide": "How OCR jobs run and how to review and correct extracted data.",
  "document-management": "Organise, find, download and restore your documents.",
  "api-documentation": "Use SmartOCR from your own application with an API key.",
  faq: "Quick answers to common questions.",
  support: "Troubleshooting and how to reach the project team.",
};

const MAX_MB = Math.round(UPLOAD_LIMITS.maxFileBytes / 1024 / 1024);
const FORMATS = UPLOAD_LIMITS.acceptedExtensions.map((ext) => ext.toUpperCase()).join(", ");
const BASE_URL = "https://api.smartocr.example/api/v1";

const ENDPOINT_INFO: Record<string, string> = {
  "POST /api/v1/ocr/extract": "Upload a document and start an OCR job",
  "GET /api/v1/ocr/jobs/{id}": "Get a job's status",
  "GET /api/v1/ocr/jobs/{id}/result": "Get extracted text and fields",
  "GET /api/v1/usage": "Usage for the calling key",
  "POST /api/v1/keys": "Create an API key",
  "GET /api/v1/keys": "List API keys",
  "DELETE /api/v1/keys/{id}": "Revoke an API key",
  "GET /openapi.json": "OpenAPI schema",
};

const METHOD_TONE: Record<string, string> = {
  GET: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  POST: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  DELETE: "bg-red-500/10 text-red-700 dark:text-red-400",
};

const ERRORS: [number, string][] = [
  [400, "Malformed request or unsupported file"],
  [401, "Missing or invalid API key"],
  [403, "The key lacks the required scope"],
  [404, "Unknown job or resource"],
  [413, `File larger than ${MAX_MB} MB`],
  [429, "Rate limit or quota exceeded"],
  [500, "Unexpected server error"],
];

export function HelpPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get("section");
  const index = Math.max(
    0,
    HELP_SECTIONS.findIndex((s) => s.id === requested),
  );
  const current = HELP_SECTIONS[index];
  const prev = HELP_SECTIONS[index - 1];
  const next = HELP_SECTIONS[index + 1];
  const articleRef = React.useRef<HTMLElement>(null);

  const selectSection = (id: SectionId) => {
    router.replace(id === "getting-started" ? ROUTES.help : `${ROUTES.help}?section=${id}`, {
      scroll: false,
    });
    articleRef.current?.scrollIntoView({ block: "start" });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to the clipboard");
      return true;
    } catch {
      toast.error("Copy failed — select the text manually.");
      return false;
    }
  };

  return (
    <AppPageLayout>
      <div className="grid w-full gap-6 pb-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
        {/* Section menu: horizontal on small screens, sticky column on desktop */}
        <nav aria-label="Documentation sections" className="lg:sticky lg:top-0 lg:self-start">
          <p className="mb-2 hidden px-3 text-xs font-medium text-muted-foreground lg:block">
            Help &amp; Support
          </p>
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {HELP_SECTIONS.map((item) => {
              const active = item.id === current.id;
              return (
                <li key={item.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => selectSection(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "w-full rounded-lg px-3 py-1.5 text-left text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {item.title}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <article
          ref={articleRef}
          aria-labelledby="doc-title"
          className="max-w-3xl min-w-0 scroll-mt-6"
        >
          <header className="border-b pb-5">
            <h1 id="doc-title" className="text-lg font-semibold tracking-tight">
              {current.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{SECTION_INTRO[current.id]}</p>
          </header>

          <div className="flex flex-col gap-8 pt-6 text-sm leading-relaxed">
            {current.id === "getting-started" ? <GettingStarted /> : null}
            {current.id === "ocr-workspace-guide" ? <OcrGuide /> : null}
            {current.id === "document-management" ? <DocumentGuide /> : null}
            {current.id === "api-documentation" ? <ApiDocs onCopy={copy} /> : null}
            {current.id === "faq" ? <Faq /> : null}
            {current.id === "support" ? <Support /> : null}
          </div>

          {/* Previous / next */}
          <footer className="mt-10 grid grid-cols-2 gap-3 border-t pt-6">
            {prev ? (
              <button
                type="button"
                onClick={() => selectSection(prev.id)}
                className="group rounded-xl border p-4 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ArrowLeft className="size-3.5" /> Previous
                </span>
                <span className="mt-1 block font-medium">{prev.title}</span>
              </button>
            ) : (
              <span />
            )}
            {next ? (
              <button
                type="button"
                onClick={() => selectSection(next.id)}
                className="group rounded-xl border p-4 text-right outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                  Next <ArrowRight className="size-3.5" />
                </span>
                <span className="mt-1 block font-medium">{next.title}</span>
              </button>
            ) : null}
          </footer>
        </article>
      </div>
    </AppPageLayout>
  );
}

// ── Building blocks ────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

/** Term + explanation list — easier to scan than bold-prefixed bullets. */
function Definitions({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y rounded-xl border">
      {items.map(([term, text]) => (
        <div key={term} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="font-medium">{term}</dt>
          <dd className="text-muted-foreground">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.8125rem]">{children}</code>;
}

function CodeExample({
  label,
  code,
  onCopy,
}: {
  label: string;
  code: string;
  onCopy: (text: string) => Promise<boolean>;
}) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-1.5">
        <span className="text-xs text-muted-foreground">{label}</span>
        <Button
          size="xs"
          variant="ghost"
          aria-label={`Copy ${label} example`}
          onClick={async () => {
            if (await onCopy(code)) {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto bg-muted/20 p-4 font-mono text-xs leading-relaxed">{code}</pre>
    </div>
  );
}

function Steps({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <ol className="flex flex-col gap-4">
      {items.map(([title, text], i) => (
        <li key={title} className="flex gap-4">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted/50 text-xs font-medium tabular-nums">
            {i + 1}
          </span>
          <div className="pt-0.5">
            <p className="font-medium">{title}</p>
            <p className="text-muted-foreground">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

// ── Sections ───────────────────────────────────────────────────────────────

function GettingStarted() {
  return (
    <>
      <p className="text-muted-foreground">
        <strong className="text-foreground">SmartOCR</strong> is an AI-powered document processing
        platform. In this workspace OCR is simulated with demo data.
      </p>
      <Steps
        items={[
          [
            "Upload",
            <>
              Use the Upload button in the header, or Documents → New → Upload files. Accepted
              formats: {FORMATS}, up to {MAX_MB} MB per file and {UPLOAD_LIMITS.maxFilesPerBatch}{" "}
              files at a time.
            </>,
          ],
          [
            "Process",
            "Open a document and choose Run OCR. The job moves queued → processing → completed, needs review or failed.",
          ],
          [
            "Review",
            "Extracted text appears in the document preview; fields appear in the OCR workspace, with “Not found” for missing values.",
          ],
          [
            "Correct",
            "Edit the fields in the OCR workspace and choose Save corrections. The raw extraction is kept separately.",
          ],
          ["Export", "Download JSON or CSV from the OCR workspace or the document page."],
        ]}
      />
    </>
  );
}

function OcrGuide() {
  return (
    <Definitions
      items={[
        ["Supported formats", `${FORMATS} up to ${MAX_MB} MB per file.`],
        [
          "Processing status",
          "Not processed → Queued → Processing → Completed, Needs review or Failed — shown everywhere with the same status labels.",
        ],
        ["Text extraction", "The full recognised text is shown in the preview column."],
        [
          "Structured fields",
          "Type-specific fields such as invoice totals or receipt merchants. Missing values show “Not found” — values are never made up.",
        ],
        [
          "Manual correction",
          "Edit any field. Invoices get a consistency check: subtotal + tax must equal the total.",
        ],
        ["Exporting", "JSON and CSV exports include both extracted and corrected values."],
        [
          "Failures",
          "Demo files named “unreadable…” fail on purpose so you can try the retry flow; retry recovers on attempt 2.",
        ],
      ]}
    />
  );
}

function DocumentGuide() {
  return (
    <>
      <Definitions
        items={[
          ["Folders", "New → New folder. Folder names must be unique inside the same folder."],
          ["Uploading", "Drag and drop or use the file picker; each file is checked and shows progress."],
          ["Renaming", "Row menu → Rename. Files may share a name; folders may not."],
          ["Moving", "Row menu → Move…, with a folder picker that stops a folder moving into itself."],
          ["Searching", "The table search matches names and extracted text."],
          ["Filtering & sorting", "Combine type, owner, source, OCR status and date filters; click headers to sort."],
          ["Downloading", "From the preview panel or the row menu."],
          ["Deleting & restoring", "Deleted items go to the trash and can be restored; Delete forever asks to confirm."],
        ]}
      />
      <p className="text-muted-foreground">
        Not available yet: sharing, per-folder permissions and cloud storage sync.
      </p>
    </>
  );
}

function ApiDocs({ onCopy }: { onCopy: (text: string) => Promise<boolean> }) {
  return (
    <>
      <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <p className="text-amber-900 dark:text-amber-200">
          <strong>Planned API.</strong> This is the contract for the upcoming FastAPI backend. It is
          not connected yet, so these examples can&apos;t be run.
        </p>
      </div>

      <Section title="Base URL">
        <div className="flex items-center gap-2 rounded-xl border bg-muted/30 py-1.5 pr-1.5 pl-4">
          <code className="min-w-0 flex-1 truncate font-mono text-xs">{BASE_URL}</code>
          <Button size="sm" variant="ghost" onClick={() => void onCopy(BASE_URL)}>
            <Copy className="size-3.5" />
            Copy
          </Button>
        </div>
      </Section>

      <Section title="Authentication">
        <p className="text-muted-foreground">
          Send your API key in the <Code>Authorization</Code> header as{" "}
          <Code>Bearer YOUR_API_KEY</Code>. Create keys on the{" "}
          <Link href={ROUTES.apiKeys} className="text-foreground underline underline-offset-4">
            API keys
          </Link>{" "}
          page — the full key is shown only once. Always use HTTPS and keep keys out of client-side
          code.
        </p>
      </Section>

      <Section title="Endpoints">
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className="w-24 px-4 py-2.5 font-normal">Method</th>
                <th className="px-4 py-2.5 font-normal">Path</th>
                <th className="hidden px-4 py-2.5 font-normal md:table-cell">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {FUTURE_API_ROUTES.map((route) => {
                const key = `${route.method} ${route.path}`;
                return (
                  <tr key={key}>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium",
                          METHOD_TONE[route.method],
                        )}
                      >
                        {route.method}
                      </span>
                    </td>
                    <td className="truncate px-4 py-2.5 font-mono text-xs" title={route.path}>
                      {route.path}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">
                      {ENDPOINT_INFO[key]}
                      <span className="block text-xs">Auth: {route.auth}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Start an OCR job">
        <CodeExample
          label="cURL"
          onCopy={onCopy}
          code={`curl -X POST ${BASE_URL}/ocr/extract \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -F "file=@invoice.pdf" \\
  -F "language=en"`}
        />
        <CodeExample
          label="Response · JSON"
          onCopy={onCopy}
          code={`{
  "job_id": "job_01HXYZ...",
  "status": "queued",
  "document": { "id": "doc_01HXYZ...", "filename": "invoice.pdf", "pages": 1 },
  "links": {
    "self": "/api/v1/ocr/jobs/job_01HXYZ...",
    "result": "/api/v1/ocr/jobs/job_01HXYZ.../result"
  }
}`}
        />
      </Section>

      <Section title="Wait for the result">
        <p className="text-muted-foreground">
          Jobs move <Code>queued</Code> → <Code>processing</Code> → <Code>completed</Code>,{" "}
          <Code>needs_review</Code> or <Code>failed</Code>. Poll the job, then fetch the result.
        </p>
        <CodeExample
          label="JavaScript"
          onCopy={onCopy}
          code={`const headers = { Authorization: \`Bearer \${process.env.SMARTOCR_API_KEY}\` };

const job = await fetch(\`${BASE_URL}/ocr/jobs/\${jobId}\`, { headers })
  .then((r) => r.json());

if (job.status === "completed") {
  const result = await fetch(job.links.result, { headers }).then((r) => r.json());
  console.log(result.extracted_fields);
}`}
        />
      </Section>

      <Section title="Errors">
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {ERRORS.map(([status, meaning]) => (
                <tr key={status}>
                  <td className="w-20 px-4 py-2.5 font-mono text-xs tabular-nums">{status}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground">
          Rate limits and quotas will be enforced per key; the{" "}
          <Link href={ROUTES.apiUsage} className="text-foreground underline underline-offset-4">
            Usage
          </Link>{" "}
          page shows current usage. The FastAPI backend will publish the full schema at{" "}
          <Code>/openapi.json</Code>.
        </p>
      </Section>
    </>
  );
}

function Faq() {
  return (
    <div className="divide-y rounded-xl border">
      <FaqItem question="Which file formats are supported?">
        {FORMATS}, up to {MAX_MB} MB per file and {UPLOAD_LIMITS.maxFilesPerBatch} files per upload.
      </FaqItem>
      <FaqItem question="Does the system support Khmer OCR?">
        Khmer filenames and text display and sort correctly. Khmer OCR quality will be measured once
        the dots.mOCR backend is connected — it is not verified yet.
      </FaqItem>
      <FaqItem question="How do I correct extracted text?">
        Open the OCR workspace, edit the fields, then choose Save corrections. The raw extraction is
        kept separately.
      </FaqItem>
      <FaqItem question="How do I create an API key?">
        Go to API → API keys → Create API key. The full key is shown once; afterwards only its prefix
        is stored.
      </FaqItem>
      <FaqItem question="Why did OCR processing fail?">
        Demo files named “unreadable…” fail on purpose so the failure and retry flows are visible.
        Retry succeeds with “needs review” on attempt 2.
      </FaqItem>
      <FaqItem question="How can I download extracted data?">
        Use Export JSON or Export CSV on the document page or in the OCR workspace. Both include
        extracted and corrected values.
      </FaqItem>
    </div>
  );
}

function Support() {
  return (
    <Definitions
      items={[
        [
          "Troubleshooting",
          "If the app looks stuck, open Settings → Developer & API → Reset workspace data, then reload.",
        ],
        [
          "Report an issue",
          "Tell the project team which page you were on, what you did and what you expected (thesis repository issue tracker).",
        ],
        ["Version", "SmartOCR frontend — frontend-only milestone with a mock API."],
        [
          "System",
          "Next.js App Router, React, TypeScript, shadcn/ui (Base UI), TanStack Table; all data is in-memory demo data.",
        ],
      ]}
    />
  );
}

function FaqItem({ question, children }: { question: string; children: React.ReactNode }) {
  return (
    <details className="group px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium select-none [&::-webkit-details-marker]:hidden">
        {question}
        <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
      </summary>
      <p className="mt-2 text-muted-foreground">{children}</p>
    </details>
  );
}
