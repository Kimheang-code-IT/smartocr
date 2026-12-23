"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  ArrowUp,
  Check,
  CornerDownRight,
  FileText,
  FolderPlus,
  Layers,
  ListPlus,
  Menu,
  PencilLine,
  Plus,
  RotateCcw,
  ScanText,
  SquarePen,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { useAssistant } from "@/components/assistant/assistant-context";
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
import { Spinner } from "@/components/ui/spinner";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { errorMessageOf, getApi, useMockQuery } from "@/lib/api/api-client";
import { ROUTES } from "@/lib/config/env";
import type { AssistantAction, ChatMessage } from "@/lib/types";

const GENERAL_SUGGESTIONS = [
  "Summarize this workspace",
  "Run OCR on unprocessed documents",
  "Create a folder called Invoices",
  "Retry failed OCR",
  "Which documents need review?",
  "How many documents are there?",
  "What can you do?",
];
const OCR_SUGGESTIONS = [
  "Run OCR on unprocessed documents",
  "Retry failed OCR",
  "Which documents need review?",
  "Which documents failed OCR?",
  "Summarize this workspace",
  "What can you do?",
];
const DOCUMENT_SUGGESTIONS = [
  "Show the extracted fields",
  "What is the total?",
  "Run OCR on this document",
  "What is the document number?",
  "Who is the supplier?",
];
const SHOWN_AT_FIRST = 3;

/** Side panel: ask a question, or ask for something to be done. */
export function AssistantPanel() {
  const { setOpen, newChat, threads, activeThreadId, openThread, sending } = useAssistant();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-1 px-3">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Conversations" disabled={sending} />}>
            <Menu className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
            <DropdownMenuItem onClick={newChat}>
              <SquarePen className="size-4" />
              New chat
            </DropdownMenuItem>
            {threads.length ? <DropdownMenuSeparator /> : null}
            {threads.map((thread) => (
              <DropdownMenuItem key={thread.id} onClick={() => openThread(thread.id)}>
                <span className="min-w-0 flex-1 truncate" lang="und">
                  {thread.title}
                </span>
                {thread.id === activeThreadId ? <Check className="size-4" aria-label="Open now" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <h2 className="min-w-0 flex-1 truncate px-1 text-base font-medium">AI Assistant</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close AI Assistant" onClick={() => setOpen(false)}>
          <X className="size-4" />
        </Button>
      </div>

      <Chat />
    </div>
  );
}

function Chat() {
  const { contextDocument, draft, setDraft, messages, sending, pendingText, sendMessage } = useAssistant();
  const empty = messages.length === 0 && !sending;

  return (
    <>
      {empty ? (
        <Welcome />
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="gap-5 p-4">
            {messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  {message.role === "assistant" ? (
                    <MessageResponse>{message.text}</MessageResponse>
                  ) : (
                    <p className="whitespace-pre-wrap">{message.text}</p>
                  )}
                </MessageContent>
                {message.action ? <ActionCard message={message} action={message.action} /> : null}
              </Message>
            ))}
            {sending ? (
              <>
                <Message from="user">
                  <MessageContent>
                    <p className="whitespace-pre-wrap">{pendingText}</p>
                  </MessageContent>
                </Message>
                <Message from="assistant">
                  <MessageContent>
                    <Shimmer className="text-sm text-muted-foreground">Working on it…</Shimmer>
                  </MessageContent>
                </Message>
              </>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      )}

      <div className="shrink-0 p-3 pt-2">
        <PromptInput onSubmit={({ text }) => void sendMessage(text)}>
          <PromptInputTextarea
            aria-label="Message the AI assistant"
            autoFocus
            value={draft}
            maxLength={2000}
            onChange={(event) => setDraft(event.currentTarget.value)}
            placeholder={contextDocument ? "Ask about this document" : "Ask, or tell me what to do"}
          />
          <PromptInputFooter>
            <PromptInputTools className="min-w-0">
              <DocumentPicker />
              <ContextChip />
            </PromptInputTools>
            <PromptInputSubmit
              className="rounded-full"
              aria-label="Send"
              status={sending ? "submitted" : undefined}
              disabled={!draft.trim() || sending}
            >
              {sending ? undefined : <ArrowUp className="size-4" />}
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Preview: follows set commands, no AI model is connected yet.
        </p>
      </div>
    </>
  );
}

function Welcome() {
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
          {contextDocument ? "Ask about this document" : "What can I do for you?"}
        </p>
        <ul>
          {(all ? suggestions : suggestions.slice(0, SHOWN_AT_FIRST)).map((suggestion) => (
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
            View all suggestions
          </button>
        )}
      </div>
    </div>
  );
}

/** What the assistant is looking at: one document, or the whole workspace. */
function ContextChip() {
  const { contextDocument, setContextDocument } = useAssistant();
  const chip = "flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs";
  if (!contextDocument) {
    return (
      <span className={chip}>
        <Layers className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">Whole workspace</span>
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
        aria-label="Remove document"
        className="rounded-full outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setContextDocument(null)}
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}

function DocumentPicker() {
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
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Add a document" title="Add a document" />}>
        <Plus className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-72 gap-0 rounded-xl p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search documents…" value={term} onValueChange={setTerm} />
          <CommandList>
            <CommandEmpty>{search ? "No documents found." : "Type a document name."}</CommandEmpty>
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

const ACTION_ICON: Record<AssistantAction["type"], typeof ScanText> = {
  create_folder: FolderPlus,
  rename_document: PencilLine,
  run_ocr: ScanText,
  retry_ocr: RotateCcw,
};
const ACTION_RESULT: Record<Exclude<AssistantAction["status"], "proposed">, string> = {
  running: "Working…",
  done: "Done",
  cancelled: "Cancelled",
  failed: "Couldn't finish",
};
const ITEMS_SHOWN = 5;

/** Something the assistant offers to do. Nothing happens until it's confirmed. */
function ActionCard({ message, action }: { message: ChatMessage; action: AssistantAction }) {
  const [busy, setBusy] = React.useState(false);
  const Icon = ACTION_ICON[action.type];

  const answer = async (confirm: boolean) => {
    setBusy(true);
    try {
      const { assistant } = getApi();
      await (confirm ? assistant.runAction(message.id) : assistant.cancelAction(message.id));
    } catch (error) {
      toast.error(errorMessageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label={action.title} className="w-full rounded-xl border p-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0" aria-hidden />
        {action.title}
      </div>
      <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
        {action.items.slice(0, ITEMS_SHOWN).map((item, index) => (
          <li key={index} className="wrap-anywhere" lang="und">
            {item}
          </li>
        ))}
        {action.items.length > ITEMS_SHOWN ? <li>and {action.items.length - ITEMS_SHOWN} more</li> : null}
      </ul>
      {action.status === "proposed" ? (
        <div className="mt-3 flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => void answer(true)}>
            Confirm
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void answer(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          {action.status === "running" ? <Spinner className="size-3.5" /> : null}
          {action.status === "done" ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : null}
          {ACTION_RESULT[action.status]}
        </p>
      )}
    </div>
  );
}
