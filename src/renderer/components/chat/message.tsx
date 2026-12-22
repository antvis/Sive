import { useI18n } from '../../i18n';
import { cn } from '../../lib/utils';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { isTextUIPart, isToolUIPart } from 'ai';
import { Message, MessageContent, MessageResponse } from '../ai-elements/message';
import { Button } from '../ui/button';
import type { ChatMessage, DatasetSummary, Snippet } from '@shared/api';
import { DataSourceLogo } from '../DataSourceLogo';
import { MessageActions } from './message-actions';
import { ChatToolCall } from './tools';
import { SourceNames } from './tools/table-name';
import { getTextFromUIMessage, type DisplayMessage } from './util';

export function isVisibleAssistantPart(part: ChatMessage['parts'][number]) {
  if (isTextUIPart(part)) return Boolean(part.text.trim());
  return isToolUIPart(part);
}

function StreamContent({
  parts,
  messageId,
  snippets,
  isStreaming,
}: {
  parts: ChatMessage['parts'];
  messageId: string;
  snippets: Snippet[];
  isStreaming: boolean;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      {parts.map((part, index) => {
        if (isTextUIPart(part)) return <MessageResponse key={index}>{part.text}</MessageResponse>;
        if (isToolUIPart(part))
          return (
            <ChatToolCall
              key={part.toolCallId}
              call={part}
              messageId={messageId}
              snippets={snippets}
              isStreaming={isStreaming}
            />
          );
        return null;
      })}
    </div>
  );
}

type MessageProps = {
  message: DisplayMessage;
  datasetsById: ReadonlyMap<string, DatasetSummary>;
  onOpenDatasetPreview: (id: string) => void;
};

function UserMessageContent({ message, datasetsById, onOpenDatasetPreview }: MessageProps) {
  const text = getTextFromUIMessage(message);
  const i18n = useI18n();
  const contentId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const ids = message.metadata?.datasetIds ?? [];
  const scope =
    message.sourceChanges && ids.length
      ? i18n('chat.turnSources', [
          ids.map((id) => datasetsById.get(id)?.name ?? i18n('datasets.notifications.deleted')).join(', '),
        ])
      : undefined;

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const measure = () => {
      const lineHeight = Number.parseFloat(getComputedStyle(content).lineHeight);
      setOverflowing(content.scrollHeight > lineHeight * 6 + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [text]);

  return (
    <>
      <div id={contentId} className={expanded ? undefined : 'max-h-[6lh] overflow-hidden'}>
        <div ref={contentRef} onFocusCapture={() => setExpanded(true)}>
          {!!ids.length &&
            message.sourceChanges?.map(({ id, sign }) => {
              const item = datasetsById.get(id);
              const name = item?.name ?? i18n('datasets.notifications.deleted');
              const label = !item
                ? name
                : item.fileUnavailable
                  ? i18n('errors.files.unavailable')
                  : i18n('chat.welcome.previewDataset', [name]);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={!item || item.fileUnavailable}
                  onClick={() => onOpenDatasetPreview(id)}
                  aria-label={`${sign} ${label}`.trim()}
                  title={`${label}\n${scope}`}
                  className="me-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-foreground/10 px-2 py-0.5 align-middle text-sm leading-tight enabled:cursor-pointer enabled:hover:bg-foreground/15 focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-60"
                >
                  {sign}
                  {item && <DataSourceLogo type={item.sourceType} localFile={item.localFile} size={14} />}
                  <span className="truncate">{name}</span>
                </button>
              );
            })}
          <MessageResponse className="inline [&>p:first-child]:inline">{text}</MessageResponse>
        </div>
      </div>
      {overflowing && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto self-start rounded-sm p-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? i18n('common.actions.collapse') : i18n('common.actions.showMore')}
        </Button>
      )}
    </>
  );
}

export function PreviewMessage({
  message,
  datasetsById,
  onOpenDatasetPreview,
  snippets,
  isStreaming = false,
}: MessageProps & {
  snippets: Snippet[];
  isStreaming?: boolean;
}) {
  const isUser = message.role === 'user';
  const parts = isUser ? message.parts : message.parts.filter(isVisibleAssistantPart);
  if (!isUser && !parts.length) return null;

  return (
    <Message
      from={message.role}
      className={cn('group/message max-w-full', isUser && 'motion-safe:animate-fade-up')}
    >
      <div className={isUser ? 'flex flex-col items-end gap-2' : 'flex min-w-0'}>
        <MessageContent
          className={cn(
            'leading-[1.6] text-foreground',
            isUser
              ? 'w-fit max-w-[88%] overflow-hidden wrap-anywhere rounded-2xl rounded-br-sm bg-workspace-control px-4 py-2.5'
              : 'min-w-0 flex-1',
          )}
        >
          {isUser ? (
            <UserMessageContent
              message={message}
              datasetsById={datasetsById}
              onOpenDatasetPreview={onOpenDatasetPreview}
            />
          ) : (
            <SourceNames value={message.sourceNames}>
              <StreamContent
                parts={parts}
                messageId={message.id}
                snippets={snippets}
                isStreaming={isStreaming}
              />
            </SourceNames>
          )}
        </MessageContent>
      </div>
      <MessageActions message={message} isStreaming={isStreaming} />
    </Message>
  );
}
