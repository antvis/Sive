import { useI18n } from '../../i18n';
import type { ChatMessage, DatasetSummary, Snippet } from '@shared/api';
import { LoaderCircleIcon } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { StickToBottomContext } from 'use-stick-to-bottom';
import { Conversation, ConversationContent, ConversationScrollButton } from '../ai-elements/conversation';
import { isVisibleAssistantPart, PreviewMessage } from './message';
import { getMessagesForDisplay } from './util';

type Props = {
  messages: ChatMessage[];
  datasetsById: ReadonlyMap<string, DatasetSummary>;
  onOpenDatasetPreview: (id: string) => void;
  snippets: Snippet[];
  historyLoading: boolean;
  isStreaming: boolean;
  error?: string;
};

export function Messages({
  messages,
  datasetsById,
  onOpenDatasetPreview,
  snippets,
  historyLoading,
  isStreaming,
  error,
}: Props) {
  const i18n = useI18n();
  const latestMessage = messages.at(-1);
  const displayMessages = useMemo(() => getMessagesForDisplay(messages, datasetsById), [messages, datasetsById]);
  const conversation = useRef<StickToBottomContext>(null);

  // Position restored history before paint; leave subsequent streaming updates to StickToBottom.
  useLayoutEffect(() => {
    const state = conversation.current?.state;
    if (!historyLoading && state) state.scrollTop = state.targetScrollTop;
  }, [historyLoading]);

  return (
    <Conversation contextRef={conversation} initial="instant" className="min-h-0 touch-pan-y">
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
              datasetsById={datasetsById}
              onOpenDatasetPreview={onOpenDatasetPreview}
              message={message}
              snippets={snippets}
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
