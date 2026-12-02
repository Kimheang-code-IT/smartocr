"use client";

import * as React from "react";

import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, MessageIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { useAssistant } from "@/components/assistant/assistant-context";
import { useSession } from "@/lib/session";

/**
 * The one chat body used by BOTH the global right-side Sheet and the
 * full /assistant page (spec §7: "must not fork logic"). Built on the
 * installed AI Elements (Conversation, Message, PromptInput, Suggestion).
 */

const SUGGESTIONS_NO_CONTEXT = [
  "How many documents are in the workspace?",
  "Which documents failed OCR?",
  "What can this assistant do?",
];

const SUGGESTIONS_WITH_CONTEXT = [
  "What is the total on this document?",
  "What is the document number?",
  "Show me the extracted fields",
];

export function AssistantPanel({ className }: { className?: string }) {
  const {
    newChat,
    contextDocument,
    setContextDocument,
    draft,
    setDraft,
    messages,
    sending,
    sendMessage,
    threads,
  } = useAssistant();
  const { session } = useSession();

  const handleSubmit = React.useCallback(
    async ({ text }: { text: string }) => {
      await sendMessage(text);
    },
    [sendMessage],
  );

  const userName = session?.user.name.split(" ")[0] ?? "there";

  return (
    <div className={className ?? "flex h-full min-h-0 flex-col"}>
      {/* Toolbar: history count, new chat, mock label */}
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">AI Assistant</span>
          
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={newChat}>
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} className="size-4" />
            New chat
          </Button>
        </div>
      </div>

      {/* Context chip */}
      <div className="border-b px-4 py-2">
        {contextDocument ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="text-muted-foreground">Context:</span>
            <Badge variant="outline" className="max-w-60 gap-1 truncate font-normal">
              <span className="truncate">{contextDocument.name}</span>
              <button
                type="button"
                aria-label="Remove document context"
                className="rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setContextDocument(null)}
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3" />
              </button>
            </Badge>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            General chat · open a document and use “Ask AI” to add context
          </p>
        )}
      </div>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-6 p-4">
          {messages.length === 0 ? (
            <ConversationEmptyState
              className="px-4"
              title={`Hello, ${userName}!`}
              description="Answers are generated from the workspace data. Select a document for contextual answers."
              icon={<HugeiconsIcon icon={MessageIcon} strokeWidth={2} className="size-8 opacity-40" />}
            />
          ) : (
            messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  {message.role === "assistant" ? (
                    <MessageResponse>{message.text}</MessageResponse>
                  ) : (
                    <p className="whitespace-pre-wrap">{message.text}</p>
                  )}
                </MessageContent>
                {message.role === "assistant" && message.mock ? (
                  <span className="text-[10px] text-muted-foreground">
                    Mock reply · generated from demo data
                  </span>
                ) : null}
              </Message>
            ))
          )}
          {sending ? (
            <Message from="assistant">
              <MessageContent>
                <Shimmer className="text-sm text-muted-foreground">Thinking…</Shimmer>
              </MessageContent>
            </Message>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="border-t p-3">
        <PromptInput onSubmit={handleSubmit} className="rounded-2xl border">
          <PromptInputFooter>
            <PromptInputTools>
              <span className="px-1 text-[11px] text-muted-foreground">
                {threads.length > 0
                  ? `${threads.length} conversation${threads.length === 1 ? "" : "s"} in history`
                  : "No conversations yet"}
              </span>
            </PromptInputTools>
            <PromptInputSubmit
              status={sending ? "submitted" : undefined}
              disabled={!draft.trim() && !sending}
            />
          </PromptInputFooter>
          <PromptInputTextarea
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            placeholder={
              contextDocument
                ? `Ask about ${contextDocument.name}…`
                : "Ask the assistant…"
            }
          />
        </PromptInput>
        <div className="mt-2">
          <Suggestions className="justify-start">
            {(contextDocument ? SUGGESTIONS_WITH_CONTEXT : SUGGESTIONS_NO_CONTEXT).map((s) => (
              <Suggestion
                key={s}
                suggestion={s}
                onClick={() => void sendMessage(s)}
                size="sm"
                variant="outline"
              />
            ))}
          </Suggestions>
        </div>
      </div>
    </div>
  );
}
