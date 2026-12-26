"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  ArrowUp,
  Check,
  CornerDownRight,
  FileText,
  Layers,
  ListPlus,
  Menu,
  Plus,
  Square,
  SquarePen,
  X,
} from "lucide-react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { useAssistant } from "@/components/assistant/assistant-context";
import { AssistantMessage, FailedMessage, ThinkingMessage, UserMessage } from "@/components/assistant/assistant-message";
import { ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { RUNTIME } from "@/lib/config/runtime"
import { getApi, useMockQuery } from "@/lib/api/api-client";
import { useT } from "@/lib/preferences";
import { ROUTES } from "@/lib/config/env";

const GENERAL_SUGGESTIONS = ["summary", "run", "folder", "retry", "review", "count", "help"] as const;
const OCR_SUGGESTIONS = ["run", "retry", "review", "failed", "summary", "help"] as const;
const DOCUMENT_SUGGESTIONS = ["fields", "total", "runThis", "number", "supplier"] as const;
const SHOWN_AT_FIRST = 3;

/** Side panel: ask a question, or ask for something to be done. */
export function AssistantPanel() {
  const t = useT();
  const { setOpen, newChat, threads, activeThreadId, openThread, sending } = useAssistant();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-1 px-3">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("assistant.conversations")} disabled={sending} />}>
            <Menu className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
            <DropdownMenuItem onClick={newChat}>
              <SquarePen className="size-4" />
              {t("assistant.newChat")}
            </DropdownMenuItem>
            {threads.length ? <DropdownMenuSeparator /> : null}
            {threads.map((thread) => (
              <DropdownMenuItem key={thread.id} onClick={() => openThread(thread.id)}>
                <span className="min-w-0 flex-1 truncate" lang="und">
                  {thread.title}
                </span>
                {thread.id === activeThreadId ? <Check className="size-4" aria-label={t("assistant.openNow")} /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <h2 className="min-w-0 flex-1 truncate px-1 text-base font-medium">{t("assistant.title")}</h2>
        <Button variant="ghost" size="icon-sm" aria-label={t("assistant.close")} onClick={() => setOpen(false)}>
          <X className="size-4" />
        </Button>
      </div>

      <Chat />
    </div>
  );
}

function Chat() {
  const t = useT();
  const {
    activeThreadId, contextDocument, draft, setDraft, messages, sending, pendingText, failed, editFailed, threadError, sendMessage,
    streamingId, finishStreaming, cancelSending,
  } = useAssistant();
  const input = React.useRef<HTMLTextAreaElement>(null);
  const empty = messages.length === 0 && !sending && !failed;

  return (
    <>
      {empty && threadError ? (
        <div className="min-h-0 flex-1 p-4">
          <ErrorState message={threadError} />
        </div>
      ) : empty && activeThreadId ? (
        <div role="status" aria-label={t("assistant.opening")} className="flex min-h-0 flex-1 flex-col gap-4 p-4">
          <Skeleton className="ml-auto h-10 w-2/3 rounded-lg" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : empty ? (
        <Welcome />
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="gap-5 p-4">
            {messages.map((message, index) =>
              message.role === "user" ? (
                <UserMessage key={message.id} text={message.text} />
              ) : (
                <AssistantMessage
                  key={message.id}
                  message={message}
                  last={index === messages.length - 1 && !sending && !failed}
                  question={messages.slice(0, index).findLast((earlier) => earlier.role === "user")?.text}
                />
              ),
            )}
            {sending ? (
              <>
                <UserMessage text={pendingText} />
                <ThinkingMessage documentName={contextDocument?.name} />
              </>
            ) : failed ? (
              <>
                <UserMessage text={failed.text} />
                <FailedMessage
                  error={failed.error}
                  onRetry={() => void sendMessage(failed.text)}
                  onEdit={() => {
                    editFailed();
                    input.current?.focus();
                  }}
                />
              </>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton aria-label={t("assistant.latest")} />
        </Conversation>
      )}

      <div className="shrink-0 p-3 pt-2">
        <PromptInput onSubmit={({ text }) => void sendMessage(text)}>
          <PromptInputTextarea
            ref={input}
            aria-label={t("assistant.input")}
            autoFocus
            value={draft}
            maxLength={2000}
            onChange={(event) => setDraft(event.currentTarget.value)}
            placeholder={t(contextDocument ? "assistant.placeholderDocument" : "assistant.placeholder")}
          />
          <PromptInputFooter>
            <PromptInputTools className="min-w-0">
              <DocumentPicker />
              <ContextChip />
            </PromptInputTools>
            {sending || (streamingId && !draft.trim()) ? (
              <Button type="button" size="icon-sm" className="rounded-full" aria-label={t(sending ? "assistant.cancel" : "assistant.stop")} title={t(sending ? "assistant.cancel" : "assistant.stop")} onClick={sending ? cancelSending : finishStreaming}>
                <Square className="size-3 fill-current" />
              </Button>
            ) : (
              <PromptInputSubmit
                className="rounded-full"
                aria-label={t("assistant.send")}
                disabled={!draft.trim()}
              >
                <ArrowUp className="size-4" />
              </PromptInputSubmit>
            )}
          </PromptInputFooter>
        </PromptInput>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          {t(RUNTIME.mode === "mock" ? "assistant.previewNote" : "assistant.checkNote")}
        </p>
      </div>
    </>
  );
}

function Welcome() {
  const t = useT();
  const { contextDocument, sendMessage } = useAssistant();
  const pathname = usePathname();
  const [all, setAll] = React.useState(false);
  const suggestions = contextDocument
    ? DOCUMENT_SUGGESTIONS
    : pathname.startsWith(ROUTES.ocr)
      ? OCR_SUGGESTIONS
      : GENERAL_SUGGESTIONS;
  const row =
    "flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-2">
      <div className="mt-auto">
        <p className="w-fit bg-linear-to-r from-blue-600 to-violet-500 bg-clip-text px-2 pb-3 text-2xl leading-tight font-medium text-transparent dark:from-blue-400 dark:to-violet-300">
          {t(contextDocument ? "assistant.placeholderDocument" : "assistant.welcome")}
        </p>
        <ul>
          {(all ? suggestions : suggestions.slice(0, SHOWN_AT_FIRST)).map((name) => t(`assistant.ask.${name}`)).map((suggestion) => (
            <li key={suggestion}>
              <button type="button" className={row} onClick={() => void sendMessage(suggestion)}>
                <CornerDownRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
        {all ? null : (
          <button type="button" className={row} onClick={() => setAll(true)}>
            <ListPlus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {t("assistant.allSuggestions")}
          </button>
        )}
      </div>
    </div>
  );
}

/** What the assistant is looking at: one document, or the whole workspace. */
function ContextChip() {
  const t = useT();
  const { contextDocument, setContextDocument } = useAssistant();
  const chip = "flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs";
  if (!contextDocument) {
    return (
      <span className={chip}>
        <Layers className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{t("assistant.wholeWorkspace")}</span>
      </span>
    );
  }
  return (
    <span className={chip} title={contextDocument.name}>
      <FileText className="size-3.5 shrink-0" aria-hidden />
      <span className="max-w-40 truncate" lang="und">
        {contextDocument.name}
      </span>
      <button
        type="button"
        aria-label={t("assistant.removeDocument")}
        className="rounded-full outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setContextDocument(null)}
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}

function DocumentPicker() {
  const t = useT();
  const { setContextDocument } = useAssistant();
  const [open, setOpen] = React.useState(false);
  const [term, setTerm] = React.useState("");
  const search = useDebouncedValue(term.trim(), 200);
  const results = useMockQuery(
    () => (search ? getApi().documents.searchAll(search, 8) : Promise.resolve([])),
    [search],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={t("assistant.addDocument")} title={t("assistant.addDocument")} />}>
        <Plus className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-72 gap-0 rounded-xl p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder={t("assistant.searchDocuments")} value={term} onValueChange={setTerm} />
          <CommandList>
            <CommandEmpty>{t(search ? "assistant.noDocuments" : "assistant.typeName")}</CommandEmpty>
            {(results.data ?? []).map((doc) => (
              <CommandItem
                key={doc.id}
                value={doc.id}
                onSelect={() => {
                  setContextDocument({ id: doc.id, name: doc.name });
                  setOpen(false);
                  setTerm("");
                }}
              >
                <FileText className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate" lang="und">
                  {doc.name}
                </span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
