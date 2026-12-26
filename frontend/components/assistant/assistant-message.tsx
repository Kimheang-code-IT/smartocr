"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleSlash,
  Copy,
  FileSearch,
  Folder,
  FolderPlus,
  MessageSquarePlus,
  MessageSquareText,
  PencilLine,
  RotateCcw,
  ScanText,
  Search,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import { ChainOfThought, ChainOfThoughtContent, ChainOfThoughtHeader, ChainOfThoughtStep } from "@/components/ai-elements/chain-of-thought";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { useAssistant } from "@/components/assistant/assistant-context";
import { AssistantIcon } from "@/components/assistant/assistant-icon";
import { DocumentStatusBadge } from "@/components/shared/document-status-badge";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCopy } from "@/hooks/use-copy";
import { useReveal } from "@/hooks/use-reveal";
import { useMediaQuery } from "@/hooks/use-mobile";
import { errorMessageOf, getApi, useMockQuery } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import { formatDateTime } from "@/lib/formatters";
import { useT } from "@/lib/preferences";
import { showProblem } from "@/lib/problem";
import type { AssistantAction, AssistantBlock, ChatMessage, OcrStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const ITEMS_SHOWN = 5;
const CARD = "w-full overflow-hidden rounded-xl border text-sm";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

export function UserMessage({ text }: { text: string }) {
  return (
    <Message from="user">
      <MessageContent>
        <p className="whitespace-pre-wrap wrap-anywhere" lang="und">
          {text}
        </p>
      </MessageContent>
    </Message>
  );
}

function AssistantFrame({ time, streaming = false, children }: { time?: string; streaming?: boolean; children: React.ReactNode }) {
  const t = useT();
  return (
    <Message from="assistant" aria-busy={streaming} data-streaming={streaming || undefined} className="max-w-full gap-2.5">
      <div className="flex items-center gap-2 text-xs">
        <AssistantIcon className="size-4 text-blue-600 dark:text-blue-400" />
        <span className="font-medium">{t("assistant.title")}</span>
        {time ? (
          <time dateTime={time} className="text-muted-foreground">
            {formatDateTime(time)}
          </time>
        ) : null}
      </div>
      {children}
    </Message>
  );
}

/** How long a card's lines take to appear (`.assistant-lines` in globals.css). */
function revealTime(block: AssistantBlock): number {
  const lines =
    block.type === "documents" ? Math.min(block.documents.length, ITEMS_SHOWN)
    : block.type === "statuses" ? block.statuses.length
    : block.type === "fields" ? block.fields.length
    : 1;
  return Math.min(lines, 12) * 80 + 250;
}

/** One answer: text, what it found, what it offers to do, and what to ask next. */
export function AssistantMessage({ message, last, question }: { message: ChatMessage; last: boolean; question?: string }) {
  const t = useT();
  const { sendMessage, sending, streamingId, finishStreaming } = useAssistant();
  const streaming = streamingId === message.id;
  const blocks = message.blocks ?? [];
  const shown = useReveal(message.text, blocks.map(revealTime), streaming, finishStreaming);
  const waiting = message.action?.status === "proposed" || message.action?.status === "running";

  return (
    <AssistantFrame time={message.createdAt} streaming={streaming}>
      {message.thinking?.steps.length ? <Thought thinking={message.thinking} /> : null}
      <MessageContent className="w-full">
        <MessageResponse isAnimating={streaming} caret={streaming ? "circle" : undefined}>{shown.text}</MessageResponse>
      </MessageContent>
      {blocks.slice(0, shown.parts).map((block, index) => <Block key={index} block={block} />)}
      {message.action && !streaming ? <ActionCard message={message} action={message.action} /> : null}
      {waiting || streaming ? null : <Toolbar message={message} question={last ? question : undefined} />}
      {last && !waiting && !streaming && !sending && message.suggestions?.length ? (
        <ul aria-label={t("assistant.askNext")} className="flex flex-wrap gap-1.5">
          {message.suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button
                type="button"
                className={cn("rounded-full border px-3 py-1.5 text-left text-xs hover:bg-muted", FOCUS)}
                onClick={() => void sendMessage(suggestion)}
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </AssistantFrame>
  );
}

/** Shown while the answer is on its way, with the time it has taken. */
export function ThinkingMessage({ documentName }: { documentName?: string }) {
  const t = useT();
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - started), 100);
    return () => clearInterval(timer);
  }, []);
  const reading = elapsed < 500;
  const seconds = Math.floor(elapsed / 1000);

  return (
    <AssistantFrame>
      <span role="status" className="sr-only">
        {t("assistant.thinking")}
      </span>
      <ChainOfThought defaultOpen>
        <ChainOfThoughtHeader>
          <Shimmer>{t("assistant.thinking")}</Shimmer>
          {seconds > 0 ? (
            <span className="text-xs tabular-nums" aria-hidden>
              {seconds}s
            </span>
          ) : null}
        </ChainOfThoughtHeader>
        <ChainOfThoughtContent>
          <ul className="pt-2.5">
            <ChainOfThoughtStep icon={MessageSquareText} label={t("assistant.stepQuestion")} status={reading ? "active" : "complete"} />
            {reading ? null : (
              <ChainOfThoughtStep
                icon={documentName ? FileSearch : Search}
                label={documentName ? t("assistant.reading", { name: documentName }) : t("assistant.looking")}
                status="active"
              />
            )}
          </ul>
        </ChainOfThoughtContent>
      </ChainOfThought>
    </AssistantFrame>
  );
}

/** What was checked before answering; closed until the user opens it. */
function Thought({ thinking }: { thinking: NonNullable<ChatMessage["thinking"]> }) {
  const t = useT();
  return (
    <ChainOfThought>
      <ChainOfThoughtHeader>{t("assistant.thought", { seconds: Math.max(1, Math.round(thinking.durationMs / 1000)) })}</ChainOfThoughtHeader>
      <ChainOfThoughtContent>
        <ul className="pt-2.5" lang="und">
          {thinking.steps.map((step, index) => (
            <ChainOfThoughtStep key={index} icon={Check} label={step} />
          ))}
        </ul>
      </ChainOfThoughtContent>
    </ChainOfThought>
  );
}

/** The question stays on screen, so it can be sent again or changed. */
export function FailedMessage({ error, onRetry, onEdit }: { error: string; onRetry: () => void; onEdit: () => void }) {
  const t = useT();
  return (
    <AssistantFrame>
      <div role="alert" className={cn(CARD, "border-red-500/30 bg-red-500/10 p-3")}>
        <p className="flex gap-2 font-medium text-red-700 dark:text-red-300">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("assistant.noAnswer")}
        </p>
        <p className="mt-1 pl-6 text-muted-foreground">{error}</p>
        <div className="mt-3 flex gap-2 pl-6">
          <Button size="sm" onClick={onRetry}>
            {t("common.retry")}
          </Button>
          <Button size="sm" variant="ghost" onClick={onEdit}>
            {t("assistant.editQuestion")}
          </Button>
        </div>
      </div>
    </AssistantFrame>
  );
}

// ── Under an answer ─────────────────────────────────────────────────────────

/** The answer as plain text, including what its cards show. */
export function messageAsText(message: Pick<ChatMessage, "text" | "blocks">, t: ReturnType<typeof useT>): string {
  const blocks = (message.blocks ?? []).map((block) => {
    switch (block.type) {
      case "documents":
        return block.documents.map((doc) => `- ${doc.name} (${t(`status.${doc.status}`)})`).join("\n");
      case "statuses":
        return block.statuses.map((item) => `- ${t(`status.${item.status}`)}: ${item.count}`).join("\n");
      case "fields":
        return block.fields.map((field) => `${field.label}: ${field.value}`).join("\n");
      case "excerpt":
        return block.text;
      case "folder":
        return block.name;
    }
  });
  return [message.text.replaceAll("**", ""), ...blocks].join("\n\n");
}

function Toolbar({ message, question }: { message: ChatMessage; question?: string }) {
  const t = useT();
  const { sendMessage, sending } = useAssistant();
  const { copied, copy } = useCopy();
  const [busy, setBusy] = React.useState(false);

  const rate = async (rating: "up" | "down") => {
    setBusy(true);
    try {
      await getApi().assistant.rateMessage(message.id, message.rating === rating ? null : rating);
    } catch (error) {
      showProblem(errorMessageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const button = "text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground";

  return (
    <div role="group" aria-label={t("assistant.answerOptions")} className="-ml-1.5 flex items-center gap-0.5">
      <Button variant="ghost" size="icon-sm" className={button} aria-label={copied ? t("assistant.copied") : t("assistant.copy")} title={t("assistant.copy")} onClick={() => void copy(messageAsText(message, t))}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
      <Button variant="ghost" size="icon-sm" className={button} aria-label={t("assistant.good")} title={t("assistant.good")} aria-pressed={message.rating === "up"} disabled={busy} onClick={() => void rate("up")}>
        <ThumbsUp className="size-3.5" />
      </Button>
      <Button variant="ghost" size="icon-sm" className={button} aria-label={t("assistant.bad")} title={t("assistant.bad")} aria-pressed={message.rating === "down"} disabled={busy} onClick={() => void rate("down")}>
        <ThumbsDown className="size-3.5" />
      </Button>
      {question ? (
        <Button variant="ghost" size="icon-sm" className={button} aria-label={t("assistant.again")} title={t("assistant.again")} disabled={sending} onClick={() => void sendMessage(question)}>
          <RotateCcw className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

// ── What an answer found ────────────────────────────────────────────────────

function Block({ block }: { block: AssistantBlock }) {
  switch (block.type) {
    case "documents":
      return <DocumentsBlock documents={block.documents} />;
    case "statuses":
      return <StatusesBlock statuses={block.statuses} />;
    case "fields":
      return <FieldsBlock fields={block.fields} />;
    case "excerpt":
      return (
        <blockquote className="max-h-40 w-full overflow-y-auto border-l-2 pl-3 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground" lang="und">
          {block.text}
        </blockquote>
      );
    case "folder":
      return (
        <div className={CARD}>
          <OpenLink href={`${ROUTES.documents}?folderId=${block.id}`} className="p-3">
            <Folder className="size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium" lang="und">
              {block.name}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </OpenLink>
        </div>
      );
    default:
      // A newer server may send a kind this version doesn't know.
      return null;
  }
}

/** Opens a page. On smaller screens the assistant covers it, so it closes first. */
function OpenLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const { setOpen } = useAssistant();
  const wide = useMediaQuery("(min-width: 1280px)");
  return (
    <Link href={href} className={cn("flex min-w-0 items-center gap-2.5 hover:bg-muted/50", FOCUS, className)} onClick={() => !wide && setOpen(false)}>
      {children}
    </Link>
  );
}

type DocumentRef = Extract<AssistantBlock, { type: "documents" }>["documents"][number];

function DocumentsBlock({ documents }: { documents: DocumentRef[] }) {
  const t = useT();
  const [all, setAll] = React.useState(false);
  return (
    <div className={CARD}>
      <ul className="assistant-lines divide-y">
        {(all ? documents : documents.slice(0, ITEMS_SHOWN)).map((doc) => (
          <DocumentRow key={doc.id} doc={doc} />
        ))}
      </ul>
      {!all && documents.length > ITEMS_SHOWN ? (
        <button type="button" className={cn("w-full border-t px-3 py-2 text-xs font-medium hover:bg-muted/50", FOCUS)} onClick={() => setAll(true)}>
          {t("assistant.showAll", { count: documents.length })}
        </button>
      ) : null}
    </div>
  );
}

/** Shows the document as it is now, not as it was when the answer was written. */
function DocumentRow({ doc }: { doc: DocumentRef }) {
  const t = useT();
  const { setContextDocument, contextDocument } = useAssistant();
  const query = useMockQuery(() => getApi().documents.get(doc.id), [doc.id]);
  const now = query.data?.kind === "file" ? query.data : null;
  const name = now?.name ?? doc.name;

  if (query.error || now?.trashedAt) {
    return (
      <li className="px-3 py-2.5 text-muted-foreground">
        <span className="line-through wrap-anywhere" lang="und">
          {name}
        </span>
        <span className="block text-xs">{now?.trashedAt ? t("assistant.inTrash") : t("common.notAvailable")}</span>
      </li>
    );
  }
  return (
    <li className="flex items-center pr-2">
      <OpenLink href={ROUTES.documentDetail(doc.id)} className="flex-1 py-2.5 pr-1 pl-3">
        <FileTypeIcon mimeType={doc.mimeType} name={name} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium" lang="und" title={name}>
            {name}
          </span>
          <DocumentStatusBadge status={now?.ocrStatus ?? doc.status} className="mt-1 text-[10px]" />
        </span>
      </OpenLink>
      {contextDocument?.id === doc.id ? null : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground"
          aria-label={t("assistant.askAbout", { name })}
          title={t("assistant.placeholderDocument")}
          onClick={() => setContextDocument({ id: doc.id, name })}
        >
          <MessageSquarePlus className="size-4" />
        </Button>
      )}
    </li>
  );
}

const STATUS_BAR: Record<OcrStatus, string> = {
  not_processed: "bg-muted-foreground/40",
  queued: "bg-blue-400",
  processing: "bg-blue-500",
  needs_review: "bg-amber-500",
  completed: "bg-emerald-500",
  failed: "bg-red-500",
};

function StatusesBlock({ statuses }: { statuses: { status: OcrStatus; count: number }[] }) {
  const t = useT();
  return (
    <div className={cn(CARD, "p-3")}>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {statuses.map(({ status, count }) => (
          <span key={status} className={STATUS_BAR[status]} style={{ flexGrow: count }} />
        ))}
      </div>
      <dl className="assistant-lines mt-3 grid gap-1.5">
        {statuses.map(({ status, count }) => (
          <div key={status} className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", STATUS_BAR[status])} aria-hidden />
            <dt className="flex-1 text-muted-foreground">{t(`status.${status}`)}</dt>
            <dd className="font-medium tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function FieldsBlock({ fields }: { fields: { label: string; value: string }[] }) {
  return (
    <dl className={cn(CARD, "assistant-lines divide-y")}>
      {fields.map((field, index) => (
        <div key={index} className="grid grid-cols-[2fr_3fr] gap-3 px-3 py-2">
          <dt className="text-muted-foreground wrap-anywhere">{field.label}</dt>
          <dd className="font-medium wrap-anywhere" lang="und">
            {field.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ── What it offers to do ────────────────────────────────────────────────────

const ACTION_ICON: Record<AssistantAction["type"], typeof ScanText> = {
  create_folder: FolderPlus,
  rename_document: PencilLine,
  run_ocr: ScanText,
  retry_ocr: RotateCcw,
};
const ACTION_RESULT: Record<Exclude<AssistantAction["status"], "proposed">, React.ReactNode> = {
  running: <Spinner className="size-3.5" />,
  done: <Check className="size-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />,
  cancelled: <CircleSlash className="size-3.5" aria-hidden />,
  failed: <CircleAlert className="size-3.5 text-red-600 dark:text-red-400" aria-hidden />,
};

/** Something the assistant offers to do. Nothing happens until it's confirmed. */
function ActionCard({ message, action }: { message: ChatMessage; action: AssistantAction }) {
  const t = useT();
  const [busy, setBusy] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const Icon = ACTION_ICON[action.type];

  const answer = async (confirm: boolean) => {
    setBusy(true);
    try {
      const { assistant } = getApi();
      await (confirm ? assistant.runAction(message.id) : assistant.cancelAction(message.id));
    } catch (error) {
      showProblem(errorMessageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label={action.title} className={CARD}>
      <div className="flex items-center gap-2.5 border-b bg-muted/40 px-3 py-2.5 font-medium">
        <Icon className="size-4 shrink-0" aria-hidden />
        {action.title}
      </div>
      <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto px-3 py-2.5">
        {(all ? action.items : action.items.slice(0, ITEMS_SHOWN)).map((item, index) => (
          <li key={index} className="flex gap-2">
            {action.type === "create_folder" ? (
              <FileTypeIcon folder className="mt-0.5 shrink-0" />
            ) : (
              <FileTypeIcon name={item} className="mt-0.5 shrink-0" />
            )}
            <span className="min-w-0 wrap-anywhere" lang="und">
              {item}
            </span>
          </li>
        ))}
        {!all && action.items.length > ITEMS_SHOWN ? (
          <li>
            <button type="button" className={cn("rounded text-xs font-medium underline-offset-2 hover:underline", FOCUS)} onClick={() => setAll(true)}>
              {t("assistant.showAll", { count: action.items.length })}
            </button>
          </li>
        ) : null}
      </ul>
      {action.status === "proposed" ? (
        <div className="flex gap-2 border-t px-3 py-2.5">
          <Button size="sm" disabled={busy} onClick={() => void answer(true)}>
            {t("assistant.confirm")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void answer(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <p role="status" className="flex items-center gap-1.5 border-t px-3 py-2.5 text-xs text-muted-foreground">
          {ACTION_RESULT[action.status]}
          {t(`assistant.${action.status}`)}
        </p>
      )}
    </div>
  );
}
