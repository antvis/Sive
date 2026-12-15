import { useI18n } from '../../i18n';
import type { ChatMessage, Snippet } from '@shared/api';
import { LoaderCircleIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Conversation, ConversationContent, ConversationScrollButton } from '../ai-elements/conversation';
import { isVisibleAssistantPart, PreviewMessage } from './message';
import { getMessagesForDisplay } from './util';

type Props = {
  messages: ChatMessage[];
  snippets: Snippet[];
  historyLoading: boolean;
  isStreaming: boolean;
  error?: string;
};

export function Messages({ messages, snippets, historyLoading, isStreaming, error }: Props) {
  const i18n = useI18n();
  const latestMessage = messages.at(-1);
  const displayMessages = useMemo(() => getMessagesForDisplay(messages), [messages]);
  const savedCallsByMessage = useMemo(() => {
    const calls = new Map<string, Set<string>>();
    for (const { messageId, toolCallId } of snippets) {
      if (!toolCallId) continue;
      const ids = calls.get(messageId) ?? new Set<string>();
      ids.add(toolCallId);
      calls.set(messageId, ids);
    }
    return calls;
  }, [snippets]);

  return (
    <Conversation className="min-h-0 touch-pan-y">
      <ConversationContent
        className="mx-auto min-h-full w-full min-w-0 max-w-(--chat-content-width) gap-6 px-4 pt-6 pb-8"
        scrollClassName="scrollbar-none"
      >
        {historyLoading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" />
            {i18n('chat.loadingHistory')}
          </p>
        ) : (
          displayMessages.map((message) => (
            <PreviewMessage
              key={message.id}
              message={message}
              savedToolCallIds={savedCallsByMessage.get(message.id)}
              isStreaming={isStreaming && message.id === latestMessage?.id}
            />
          ))
        )}
        {isStreaming &&
          (latestMessage?.role !== 'assistant' || !latestMessage.parts.some(isVisibleAssistantPart)) && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" />
              {i18n('chat.analyzing')}
            </p>
          )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </ConversationContent>
      <ConversationScrollButton
        aria-label={i18n('chat.actions.scrollToBottom')}
        className="size-8 rounded-full border-border bg-background shadow-none"
      />
    </Conversation>
  );
}
