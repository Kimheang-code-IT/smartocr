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
  sendMessage: (text: string) => Promise<void>;
  openAssistant: (options?: { documentId?: Id; documentName?: string }) => void;
}

const AssistantContext = React.createContext<AssistantContextValue | null>(null);
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [activeThreadId, setActiveThreadId] = React.useState<Id | null>(null);
  const [contextDocument, setContextDocument] = React.useState<AssistantContextDocument>(null);
  const [draft, setDraft] = React.useState("");
  const [pendingText, setPendingText] = React.useState("");
  const sending = pendingText !== "";
  const [threads, setThreads] = React.useState<ChatThread[]>([]);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const version = useDataVersion();
  const api = getApi();

  // Threads and messages reload whenever the shared repository changes or
  // the active thread switches.
  React.useEffect(() => {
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
  }, [version]);

  React.useEffect(() => {
    if (!activeThreadId) return;
    let alive = true;
    api.assistant
      .getThread(activeThreadId)
      .then((result) => {
        if (alive) setMessages(result.messages);
      })
      .catch(() => {
        if (alive) setMessages([]);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, activeThreadId]);

  const newChat = () => {
    // Resets the active conversation; past conversations remain in history.
    setActiveThreadId(null);
    setContextDocument(null);
  };

  const openThread = (id: Id) => {
    if (id === activeThreadId) return;
    setMessages([]);
    setActiveThreadId(id);
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setPendingText(trimmed);
    setDraft("");
    try {
      const result = await api.assistant.send({
        threadId: activeThreadId,
        documentId: contextDocument?.id ?? null,
        text: trimmed,
      });
      setActiveThreadId(result.threadId);
      setMessages((prev) => [...(activeThreadId ? prev : []), result.userMessage, result.assistantMessage]);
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
      const { toast } = await import("sonner");
      toast.error(errorMessageOf(error));
      setDraft(trimmed);
    } finally {
      setPendingText("");
    }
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
