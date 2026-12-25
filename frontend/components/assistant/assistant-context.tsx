"use client";

import * as React from "react";

import { getApi, errorMessageOf, useDataVersion } from "@/lib/api/api-client";
import type { ChatMessage, ChatThread, Id } from "@/lib/types";

/**
 * State of the one assistant panel (spec §7). Draft, active thread and document context live here so closing
 * the drawer never loses unsent content; messages are durable in the shared
 * mock repository across navigation.
 */

export type AssistantContextDocument = {
  id: Id;
  name: string;
} | null;

interface AssistantContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  activeThreadId: Id | null;
  openThread: (id: Id) => void;
  newChat: () => void;
  contextDocument: AssistantContextDocument;
  setContextDocument: (doc: AssistantContextDocument) => void;
  draft: string;
  setDraft: (draft: string) => void;
  threads: ChatThread[];
  messages: ChatMessage[];
  sending: boolean;
  /** The message being sent, shown until the reply arrives. */
  pendingText: string;
  /** The last message that got no answer. */
  failed: { text: string; error: string } | null;
  editFailed: () => void;
  /** Stops waiting for the answer and puts the question back in the box. */
  cancelSending: () => void;
  /** Why the open conversation can't be shown. */
  threadError: string;
  /** The new answer being shown bit by bit. */
  streamingId: Id | null;
  /** Shows all of it at once. */
  finishStreaming: () => void;
  sendMessage: (text: string) => Promise<void>;
  openAssistant: (options?: { documentId?: Id; documentName?: string }) => void;
}

const AssistantContext = React.createContext<AssistantContextValue | null>(null);
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = React.useState(false);
  const [streamingId, setStreamingId] = React.useState<Id | null>(null);
  /** Messages already on screen, to tell a new answer from an old one. */
  const known = React.useRef<{ threadId: Id | null; ids: Set<Id> }>({ threadId: null, ids: new Set() });
  const [activeThreadId, setActiveThreadId] = React.useState<Id | null>(null);
  const [contextDocument, setContextDocument] = React.useState<AssistantContextDocument>(null);
  const [draft, setDraft] = React.useState("");
  const [pendingText, setPendingText] = React.useState("");
  const sending = pendingText !== "";
  const waiting = React.useRef<AbortController | null>(null);
  const [failed, setFailed] = React.useState<{ text: string; error: string } | null>(null);
  const [threadError, setThreadError] = React.useState("");
  const [threads, setThreads] = React.useState<ChatThread[]>([]);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const version = useDataVersion();
  const api = getApi();

  // Threads and messages reload whenever the shared repository changes or
  // the active thread switches.
  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    api.assistant
      .listThreads()
      .then((next) => {
        if (alive) setThreads(next);
      })
      .catch(() => {
        if (alive) setThreads([]);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, open]);

  React.useEffect(() => {
    if (!open || !activeThreadId) return;
    let alive = true;
    api.assistant
      .getThread(activeThreadId)
      .then((result) => {
        if (!alive) return;
        const newest = result.messages.at(-1);
        if (known.current.threadId === activeThreadId && newest?.role === "assistant" && !known.current.ids.has(newest.id)) {
          setStreamingId(newest.id);
        }
        known.current = { threadId: activeThreadId, ids: new Set(result.messages.map((message) => message.id)) };
        setMessages(result.messages);
        setThreadError("");
      })
      .catch((error) => {
        if (!alive) return;
        setMessages([]);
        setThreadError(errorMessageOf(error));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, activeThreadId, open]);

  const finishStreaming = () => setStreamingId(null);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) finishStreaming();
  };

  const newChat = () => {
    finishStreaming();
    // Resets the active conversation; past conversations remain in history.
    setActiveThreadId(null);
    setContextDocument(null);
    setFailed(null);
    setThreadError("");
  };

  const openThread = (id: Id) => {
    if (id === activeThreadId) return;
    finishStreaming();
    setMessages([]);
    setFailed(null);
    setThreadError("");
    setActiveThreadId(id);
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    const controller = new AbortController();
    waiting.current = controller;
    setPendingText(trimmed);
    setFailed(null);
    setDraft("");
    try {
      const result = await api.assistant.send({
        threadId: activeThreadId,
        documentId: contextDocument?.id ?? null,
        text: trimmed,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setActiveThreadId(result.threadId);
      const added = [result.userMessage, result.assistantMessage];
      const before = known.current.threadId === result.threadId ? [...known.current.ids] : [];
      known.current = { threadId: result.threadId, ids: new Set([...before, ...added.map((message) => message.id)]) };
      setStreamingId(result.assistantMessage.id);
      // They may be here already, if the conversation was reloaded meanwhile.
      setMessages((prev) => [
        ...(activeThreadId ? prev.filter((message) => added.every((item) => item.id !== message.id)) : []),
        ...added,
      ]);
      setThreads((prev) => {
        const existing = prev.find((t) => t.id === result.threadId);
        const updated: ChatThread = existing
          ? { ...existing, updatedAt: new Date().toISOString() }
          : {
              id: result.threadId,
              title: trimmed.length > 42 ? `${trimmed.slice(0, 42)}…` : trimmed,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              documentId: contextDocument?.id ?? null,
            };
        return [updated, ...prev.filter((t) => t.id !== result.threadId)];
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailed({ text: trimmed, error: errorMessageOf(error) });
    } finally {
      if (waiting.current === controller) {
        waiting.current = null;
        setPendingText("");
      }
    }
  };

  const cancelSending = () => {
    waiting.current?.abort();
    waiting.current = null;
    setDraft(pendingText);
    setPendingText("");
  };

  const editFailed = () => {
    if (failed) setDraft(failed.text);
    setFailed(null);
  };

  const openAssistant = (options?: { documentId?: Id; documentName?: string }) => {
    if (options?.documentId) {
      setContextDocument({ id: options.documentId, name: options.documentName ?? options.documentId });
    }
    setOpen(true);
  };

  const value: AssistantContextValue = {
    open,
    setOpen,
    activeThreadId,
    openThread,
    newChat,
    contextDocument,
    setContextDocument,
    draft,
    setDraft,
    threads,
    messages: activeThreadId ? messages : [],
    sending,
    pendingText,
    failed,
    editFailed,
    cancelSending,
    threadError,
    streamingId,
    finishStreaming,
    sendMessage,
    openAssistant,
  };

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

/** For shared shells (e.g. settings) that also render outside the workspace, like /admin. */
export function useOptionalAssistant(): AssistantContextValue | null {
  return React.useContext(AssistantContext);
}

export function useAssistant(): AssistantContextValue {
  const ctx = React.useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant must be used inside AssistantProvider");
  return ctx;
}
