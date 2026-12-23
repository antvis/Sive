import { useI18n } from '../../i18n';
import type { ChatStatus } from 'ai';
import { ArrowUpIcon, CpuIcon, PlusIcon, RouteIcon, ZapIcon } from 'lucide-react';
import { DatasetTextarea, type MentionProps } from './dataset-selector';
import type { ReactNode, RefObject } from 'react';
import { toast } from 'sonner';
import { cn } from '../../lib/utils';
import type { ModelProfile } from '../../types';
import { Button } from '../ui/button';
import { ComposerFooter } from '../ui/composer';
import { SegmentedControl } from '../ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { PromptInput, PromptInputSubmit } from '../ai-elements/prompt-input';
import type { PromptInputMessage } from '../ai-elements/prompt-input';

type Props = {
  welcome: boolean;
  datasetSelector: ReactNode;
  sources?: MentionProps;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (message: PromptInputMessage) => Promise<void>;
  onStop: () => void;
  status: ChatStatus;
  disabled: boolean;
  models: ModelProfile[];
  activeModelId: string;
  onAddModel: () => void;
  onModelChange: (value: string) => void;
  mode?: 'direct' | 'loop';
  onModeChange: (value: string) => void;
};

const modelValue = (providerId: string, model: string) => JSON.stringify([providerId, model]);

export function MultimodalInput({
  welcome,
  datasetSelector,
  sources,
  inputRef,
  value,
  onChange,
  onSubmit,
  onStop,
  status,
  disabled,
  models,
  activeModelId,
  onAddModel,
  onModelChange,
  mode,
  onModeChange,
}: Props) {
  const i18n = useI18n();
  const analysisModes = [
    {
      value: 'direct',
      label: i18n('analysis.strategies.direct'),
      icon: ZapIcon,
    },
    {
      value: 'loop',
      label: i18n('analysis.strategies.loop'),
      icon: RouteIcon,
    },
  ] as const;
  const provider = models.find((model) => model.id === activeModelId);
  const busy = status === 'submitted' || status === 'streaming';
  const selectedModel = provider ? modelValue(provider.id, provider.model) : '';

  const focusInput = (event: Event) => {
    event.preventDefault();
    inputRef.current?.focus();
  };

  const submitButton = (
    <PromptInputSubmit
      className={cn(
        'size-8 rounded-full',
        welcome &&
          'enabled:bg-[light-dark(#1768d4,#8bbcff)] enabled:text-[light-dark(#fff,#12233a)] enabled:hover:bg-[light-dark(#0d55b8,#a7ceff)]',
      )}
      status={status}
      onStop={onStop}
      aria-label={busy ? i18n('chat.actions.stopAnalysis') : i18n('chat.actions.sendQuestion')}
      disabled={!busy && (!value.trim() || disabled)}
      children={busy ? undefined : <ArrowUpIcon className="size-4" />}
    />
  );

  return (
    <PromptInput
      composerClassName={
        welcome
          ? cn(
              'border-[light-dark(#c5dced,#355876)] shadow-[length:0_6px_18px_-8px_#2493d959]',
              'focus-within:border-[light-dark(#8f8f8f,#8c8c8c)]! focus-within:ring-2! focus-within:ring-ink/10',
            )
          : undefined
      }
      onSubmit={onSubmit}
      onResetCapture={(event) => {
        // Text is cleared by the caller; a native reset also changes the model and strategy.
        event.preventDefault();
        event.stopPropagation();
      }}
      maxFiles={0}
      onError={() => toast.error(i18n('errors.chat.textOnly'))}
    >
      {datasetSelector && <div className="w-full min-w-0">{datasetSelector}</div>}
      <DatasetTextarea
        className={cn('min-h-14 px-2 py-2 leading-normal', welcome && 'placeholder:text-muted-foreground')}
        inputRef={inputRef}
        sources={sources}
        value={value}
        onTextChange={onChange}
        placeholder={i18n(sources ? 'chat.input.mentionPlaceholder' : 'chat.input.placeholder')}
        aria-label={i18n('chat.input.label')}
      />
      <ComposerFooter className={welcome ? '@container/composer flex-wrap items-center' : undefined}>
        {welcome && mode && (
          <SegmentedControl
            label={i18n('analysis.strategyLabel')}
            options={analysisModes.map(({ value, label, icon: Icon }) => ({
              value,
              label: (
                <>
                  <Icon aria-hidden className="size-3 shrink-0 @max-[17rem]/composer:hidden" />
                  {label}
                </>
              ),
            }))}
            value={mode}
            onValueChange={onModeChange}
            className={cn(
              'relative isolate grid max-w-full shrink-0 grid-cols-2 gap-0 rounded-full border border-[light-dark(#eef2f7,var(--line))] bg-[light-dark(#f6f8fc,var(--workspace-control))] p-[2px]',
              'before:pointer-events-none before:absolute before:inset-y-[2px] before:left-[2px] before:-z-10 before:w-[calc(50%-2px)] before:rounded-full before:bg-accent-soft before:shadow-card',
              'motion-safe:before:transition-transform motion-safe:before:duration-[380ms] motion-safe:before:ease-[cubic-bezier(.22,1,.36,1)]',
              mode === 'loop' && 'before:translate-x-full',
            )}
            itemClassName="min-h-[24px] gap-[5px] rounded-full px-[6px] py-[3px] leading-tight whitespace-nowrap data-[state=checked]:bg-transparent data-[state=checked]:text-accent"
          />
        )}
        <div
          className={cn(
            'flex min-w-0 gap-1',
            models.length === 0 ? 'flex-auto flex-wrap' : 'flex-1',
            welcome ? 'items-center justify-end @max-[20rem]/composer:basis-full' : 'items-end',
          )}
        >
          {!welcome && mode && (
            <Select value={mode} onValueChange={onModeChange} disabled={busy}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <SelectTrigger
                    aria-label={i18n('analysis.strategyLabel')}
                    className="h-7 shrink-0 rounded-full border-0 bg-workspace-control px-2.5 font-normal text-muted-foreground hover:text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                </TooltipTrigger>
                <TooltipContent side="top">{i18n('analysis.selectStrategy')}</TooltipContent>
              </Tooltip>
              <SelectContent side="top" onCloseAutoFocus={focusInput}>
                {analysisModes.map(({ value, label, icon: Icon }) => (
                  <SelectItem key={value} value={value}>
                    <Icon aria-hidden className="size-3.5 text-muted-foreground" />
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {models.length === 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-7 shrink-0 rounded-full px-2 whitespace-nowrap text-accent hover:text-accent"
              disabled={busy}
              aria-haspopup="dialog"
              onClick={onAddModel}
            >
              <PlusIcon aria-hidden className="size-3.5" />
              {i18n('models.addLabel')}
            </Button>
          ) : (
            <Select value={selectedModel} onValueChange={onModelChange} disabled={busy}>
              <SelectTrigger
                aria-label={i18n('models.selectLabel')}
                title={provider?.model}
                className="ml-auto h-7 min-w-0 justify-start rounded-full border-0 bg-transparent px-2 font-normal text-muted-foreground hover:text-foreground"
              >
                <CpuIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <SelectValue placeholder={i18n('models.selectLabel')}>{provider?.model}</SelectValue>
              </SelectTrigger>
              <SelectContent side="top" align="end" onCloseAutoFocus={focusInput}>
                {models.flatMap((model) =>
                  model.modelIds.map((id) => (
                    <SelectItem key={modelValue(model.id, id)} value={modelValue(model.id, id)}>
                      {model.name} · {id}
                    </SelectItem>
                  )),
                )}
              </SelectContent>
            </Select>
          )}
          {welcome && submitButton}
        </div>
        {!welcome && submitButton}
      </ComposerFooter>
    </PromptInput>
  );
}
