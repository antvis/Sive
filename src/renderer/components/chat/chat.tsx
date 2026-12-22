import { useChat } from '@ai-sdk/react';
import { analysisStrategy } from '@shared/api';
import type { ChatMessage, Snippet } from '@shared/api';
import { ArrowUpRightIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import type { PromptInputMessage } from '../ai-elements/prompt-input';
import { Suggestion } from '../ai-elements/suggestion';
import { TooltipProvider } from '../ui/tooltip';
import { cn } from '../../lib/utils';
import type { ModelProfile, Preferences, SuggestResult } from '../../types';
import type { DatasetSelection } from '../../hooks/useDatasetSelection';
import { errorMessage } from '../../utils';
import { useI18n } from '../../i18n';
import { translateError } from '@shared/i18n';
import { IpcChatTransport } from './ipc-chat-transport';
import { useConversationActivity, useConversationRead } from '../../hooks/useConversationStatus';
import { ChatWelcomeHeader } from './welcome';
import { DatasetSelector } from './dataset-selector';
import { Messages } from './messages';
import { MultimodalInput } from './multimodal-input';

type Props = {
  selection: DatasetSelection;
  onOpenDatasetPreview: (id: string) => void;
  toolbar: ReactNode;
  chatId: string;
  conversationId: string | null;
  visible: boolean;
  snippets: Snippet[];
  onConversationChange: (id: string) => void;
  models: ModelProfile[];
  activeModelId: string;
  onAddModel: () => void;
  preferences: Preferences;
};

export function Chat({
  selection,
  onOpenDatasetPreview,
  toolbar,
  chatId,
  conversationId,
  visible,
  snippets,
  onConversationChange,
  models,
  activeModelId,
  onAddModel,
  preferences,
}: Props) {
  const i18n = useI18n();
  const { datasetIds, datasets, selected, restore, commit } = selection;
  const [datasetId] = datasetIds;
  const [dataset] = selected;
  const multiSource = datasetIds.length > 1;
  const missingSource = selected.some((item) => !item || item.fileUnavailable);
  const invalidSources = missingSource || selection.duplicate;
  const [question, setQuestion] = useState('');
  const pending = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const transport = useMemo(
    () =>
      new IpcChatTransport(
        (id, ids) => {
          const submitted = pending.current;
          pending.current = null;
          setQuestion((current) => (current === submitted ? '' : current));
          commit(ids);
          onConversationChange(id);
        },
        (cause) => toast.error(errorMessage(cause)),
      ),
    [commit, onConversationChange],
  );
  const {
    messages,
    setMessages,
    sendMessage,
    resumeStream,
    status,
    error: chatError,
    clearError,
  } = useChat<ChatMessage>({
    id: chatId,
    transport,
    onError() {
      // Roll back only the optimistic question, never an accepted turn that failed while streaming.
      if (pending.current === null) return;
      pending.current = null;
      setMessages((current) => current.slice(0, -1));
    },
  });
  const [historyLoading, setHistoryLoading] = useState(Boolean(conversationId));
  const reconnectAttempted = useRef<string | null>(null);
  const [loadedHistoryKey, setLoadedHistoryKey] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestResult[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [error, setError] = useState('');
  const activeProvider = models.find((model) => model.id === activeModelId);
  const activeModel = activeProvider?.model ?? '';

  const activity = useConversationActivity(chatId);
  const streamBusy = status === 'submitted' || status === 'streaming';
  const running = activity?.status === 'running';
  const busy = streamBusy || running;
  const historyKey = JSON.stringify([chatId, activity?.messageId, running]);
  const historyReady = loadedHistoryKey === historyKey && !historyLoading;
  const starting = !historyLoading && !busy && messages.length === 0;
  const draftIds = starting ? datasetIds : datasetIds.filter((id) => !selection.lastSelection.includes(id));
  const visibleIds = missingSource ? datasetIds : draftIds;
  const hasSuggestions = !suggestionsLoading && suggestions.length > 0;
  const rawError = selected.some((item) => item?.fileUnavailable)
    ? i18n('errors.files.unavailable')
    : missingSource
      ? i18n('errors.dataset.notFound')
      : selection.duplicate
        ? i18n('errors.analysis.localSourcesRequired')
        : error || chatError?.message;
  const displayError = rawError ? translateError(i18n.locale, rawError) : undefined;

  useConversationRead(chatId, visible && historyReady && !busy);

  useEffect(() => {
    let live = true;
    if (!conversationId) {
      setLoadedHistoryKey(historyKey);
      setHistoryLoading(false);
    } else if (!streamBusy) {
      setHistoryLoading(true);

      const restoreHistory = (history: ChatMessage[]) => {
        setMessages(history);
        restore(history.findLast((m) => m.role === 'user')?.metadata?.datasetIds ?? []);
      };

      const loadHistory = async () => {
        try {
          const history = await window.workbench.analysisGetMessages(conversationId);
          if (live) {
            restoreHistory(history);
            setLoadedHistoryKey(historyKey);
          }
        } finally {
          if (live) setHistoryLoading(false);
        }
        if (!live || !running || reconnectAttempted.current === historyKey) return;
        // Commit the attempt only after a live history load; effect cleanup may interrupt restoration.
        reconnectAttempted.current = historyKey;
        await resumeStream();
        if (!live) return;
        const history = await window.workbench.analysisGetMessages(conversationId);
        if (live) restoreHistory(history);
      };
      loadHistory().catch((cause) => {
        if (live) setError(errorMessage(cause));
      });
    }
    return () => {
      live = false;
    };
  }, [conversationId, streamBusy, historyKey, running, setMessages, resumeStream, restore]);

  useEffect(() => {
    let live = true;
    if (!starting || !datasetId || !activeModelId || multiSource || missingSource) {
      setSuggestionsLoading(false);
      setSuggestions([]);
      return;
    }
    setSuggestionsLoading(true);
    setSuggestions([]);
    setError('');
    window.workbench
      .datasetSuggest(datasetId)
      .then((result) => {
        if (live) setSuggestions(result);
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      })
      .finally(() => {
        if (live) setSuggestionsLoading(false);
      });
    return () => {
      live = false;
    };
  }, [starting, datasetId, multiSource, missingSource, activeModelId, activeModel, preferences.language]);

  const changeDataset = (ids: string[]) => {
    setError('');
    clearError();
    selection.change(ids);
  };

  const start = async ({ text }: PromptInputMessage) => {
    if (!text.trim() || !activeModelId || busy || !historyReady || invalidSources) return;
    setError('');
    pending.current = question;
    await sendMessage(
      { text: text.trim(), metadata: { createdAt: new Date().toISOString(), datasetIds } },
      {
        body: {
          datasetIds,
          strategy: preferences.strategy,
        },
      },
    );
  };

  const changeModel = (value: string) => {
    const [id, model] = JSON.parse(value) as [string, string];
    window.workbench.modelActivate(id, model).catch((cause) => toast.error(errorMessage(cause)));
  };

  const changeMode = (type: string) => {
    window.workbench
      .settingsSavePreferences({
        ...preferences,
        strategy: analysisStrategy(type as 'direct' | 'loop', preferences.strategy),
      })
      .catch((cause) => toast.error(errorMessage(cause)));
  };

  return (
    <TooltipProvider>
      <section
        className={cn(
          'relative isolate flex h-full min-h-0 flex-col text-base text-foreground [--chat-content-width:64rem] [&_code]:font-chat-mono [&_pre]:font-chat-mono',
          starting && [
            'bg-[light-dark(#fff,#1b232e)]',
            'bg-[image:radial-gradient(ellipse_60%_26%_at_50%_0%,light-dark(#e9f6ff,#24384c),transparent_70%),radial-gradient(ellipse_70%_22%_at_55%_106%,light-dark(#5cbfff52,#2489ce55),transparent),radial-gradient(ellipse_90%_28%_at_40%_112%,light-dark(#afe4ff80,#28619763),transparent)]',
            'before:pointer-events-none before:absolute before:inset-0 before:-z-20 before:[--grid-line:light-dark(#2f96e90e,#83caff13)]',
            'before:bg-[image:linear-gradient(var(--grid-line)_1px,transparent_1px),linear-gradient(90deg,var(--grid-line)_1px,transparent_1px)] before:bg-size-[26px_26px] before:mask-[radial-gradient(ellipse_75%_42%_at_50%_0%,#000_10%,transparent_75%)]',
          ],
        )}
        aria-label={i18n('chat.regionLabel')}
      >
        {toolbar && (
          <div
            className={cn(
              'top-(--workspace-titlebar-row-offset) z-10 mx-px flex h-(--workspace-titlebar-height) items-center gap-1 pe-2',
              starting ? 'absolute inset-x-0' : 'relative shrink-0',
            )}
          >
            {toolbar}
          </div>
        )}
        {!starting && (
          <Messages
            key={chatId}
            messages={messages}
            datasetsById={selection.byId}
            onOpenDatasetPreview={onOpenDatasetPreview}
            snippets={snippets}
            historyLoading={historyLoading && messages.length === 0}
            isStreaming={busy}
            error={displayError}
          />
        )}
        <div className={starting ? 'min-h-0 flex-1 overflow-y-auto scrollbar-none' : 'shrink-0'}>
          <div
            className={cn(
              'w-full max-w-(--chat-content-width)',
              starting
                ? 'mx-auto px-[clamp(14px,5%,40px)] pt-[calc(var(--workspace-titlebar-height)+clamp(24px,5.5vh,72px))] pb-10'
                : 'mx-auto px-4 pt-2 pb-4',
            )}
          >
            {starting && (
              <ChatWelcomeHeader
                datasetName={multiSource ? i18n('chat.sourceCount', [datasetIds.length]) : dataset?.name}
                datasetSourceType={dataset?.sourceType ?? ''}
                onOpenDatasetPreview={() => onOpenDatasetPreview(datasetId)}
                showModelNotice={!activeModelId}
                error={displayError}
              />
            )}
            <div
              data-draft-slide={starting ? '' : undefined}
              className={cn(
                starting &&
                  'mt-[clamp(8px,calc(5vh-1.6rem),56px)] motion-safe:animate-fade-up motion-safe:[animation-delay:50ms] motion-safe:[animation-fill-mode:backwards]',
              )}
            >
              <MultimodalInput
                welcome={starting}
                sources={
                  !busy && historyReady
                    ? { datasets, datasetIds, draftIds, onChange: changeDataset }
                    : undefined
                }
                datasetSelector={
                  !!visibleIds.length && (
                    <DatasetSelector
                      datasetIds={visibleIds}
                      byId={selection.byId}
                      busy={busy || historyLoading}
                      onRemove={(id) => changeDataset(datasetIds.filter((key) => key !== id))}
                    />
                  )
                }
                inputRef={inputRef}
                value={question}
                onChange={setQuestion}
                onSubmit={start}
                onStop={() => transport.stop(chatId)}
                status={running && !streamBusy ? 'submitted' : status}
                disabled={!activeModelId || !historyReady || invalidSources}
                models={models}
                activeModelId={activeModelId}
                onAddModel={onAddModel}
                onModelChange={changeModel}
                mode={datasetIds.length ? preferences.strategy.type : undefined}
                onModeChange={changeMode}
              />
            </div>
            {starting && ((activeModelId && suggestionsLoading) || hasSuggestions) && (
              <p className="mt-3 mb-1 px-3 text-sm text-muted-foreground">
                {i18n('chat.suggestionsHeading')}
              </p>
            )}
            {starting && activeModelId && suggestionsLoading && (
              <div role="status">
                <span className="sr-only">{i18n('chat.suggestionsLoading')}</span>
                <div aria-hidden="true" className="motion-safe:animate-pulse">
                  {['w-3/5', 'w-4/5', 'w-1/2'].map((width) => (
                    <div key={width} className="flex min-h-9 items-center gap-2 px-3 py-1.5">
                      <span className="size-4 shrink-0 rounded-full bg-workspace-control" />
                      <span className={cn('h-4 rounded bg-workspace-control', width)} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {starting && hasSuggestions && (
              <ul
                data-draft-slide
                aria-label={i18n('chat.suggestions')}
                className="m-0 list-none p-0 motion-safe:animate-fade-up motion-safe:[animation-delay:100ms] motion-safe:[animation-fill-mode:backwards]"
              >
                {suggestions.map(({ query }) => (
                  <li key={query}>
                    <Suggestion
                      suggestion={query}
                      onClick={(value) => {
                        setQuestion(value);
                        inputRef.current?.focus();
                      }}
                      className="group/example h-auto min-h-9 w-full items-center justify-between gap-3 rounded-lg bg-transparent px-3 py-1.5 text-left text-sm leading-relaxed font-normal whitespace-normal text-muted-foreground hover:bg-workspace-control hover:text-ink focus-visible:bg-workspace-control focus-visible:text-ink motion-reduce:transition-none"
                    >
                      <span className="flex min-w-0 items-start gap-2">
                        <span className="shrink-0" aria-hidden>
                          💡
                        </span>
                        <span className="min-w-0 wrap-anywhere">{query}</span>
                      </span>
                      <ArrowUpRightIcon
                        className="size-3.5 shrink-0 text-accent/70 group-hover/example:text-accent group-focus-visible/example:text-accent"
                        aria-hidden
                      />
                    </Suggestion>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </TooltipProvider>
  );
}
