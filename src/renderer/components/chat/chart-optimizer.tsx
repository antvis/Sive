import type { ChatMessage } from '@shared/api';
import type { ChartPreview, ChartSpec } from '@shared/chart-optimization';
import { SparklesIcon } from 'lucide-react';
import { createContext, useId, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { errorMessage } from '../../utils';
import { Visualization } from '../Visualization';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';

type Props = {
  messageId: string;
  toolCallId: string;
  spec: ChartSpec;
  onUpdated: (message: ChatMessage) => void;
  onClose: () => void;
};

export const ChartUpdatedContext = createContext<Props['onUpdated'] | null>(null);

export function ChartOptimizer({ messageId, toolCallId, spec, onUpdated, onClose }: Props) {
  const i18n = useI18n();
  const inputId = useId();
  const [instruction, setInstruction] = useState('');
  const [preview, setPreview] = useState<ChartPreview>();
  const [view, setView] = useState('original');
  const [pending, setPending] = useState<'generate' | 'apply'>();
  const [error, setError] = useState('');
  const current = preview && view === 'preview' ? preview.spec : spec;
  const chart = useMemo(() => ({ ...current, title: undefined, subtitle: undefined }), [current]);

  const generate = async () => {
    setError('');
    setPending('generate');
    try {
      setPreview(await window.workbench.optimizeChart({ messageId, toolCallId, instruction }));
      setView('preview');
    } catch (cause) {
      setPreview(undefined);
      setView('original');
      setError(errorMessage(cause));
    } finally {
      setPending(undefined);
    }
  };

  const apply = async () => {
    if (!preview) return;
    setPending('apply');
    setError('');
    try {
      onUpdated(await window.workbench.applyChart({ messageId, toolCallId, ...preview }));
      onClose();
    } catch (cause) {
      setPending(undefined);
      setError(errorMessage(cause));
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && pending !== 'apply') onClose();
      }}
      title={i18n('snippet.optimize.title')}
      className="w-[720px] [&_[data-slot=dialog-footer]]:flex-wrap [&_button]:whitespace-nowrap"
      footer={
        <>
          <Button
            variant="ghost"
            className="max-[480px]:hidden"
            disabled={pending === 'apply'}
            onClick={onClose}
          >
            {i18n('common.actions.cancel')}
          </Button>
          <Button variant={preview ? 'outline' : 'neutral'} disabled={!!pending} onClick={generate}>
            <SparklesIcon className="size-4" aria-hidden />
            {pending === 'generate'
              ? i18n('snippet.optimize.generating')
              : preview
                ? i18n('snippet.optimize.regenerate')
                : i18n('snippet.optimize.generate')}
          </Button>
          {preview && (
            <Button variant="neutral" disabled={!!pending || view !== 'preview'} onClick={apply}>
              {pending === 'apply' ? i18n('common.status.saving') : i18n('snippet.optimize.apply')}
            </Button>
          )}
        </>
      }
    >
      <Tabs value={view} onValueChange={setView}>
        <TabsList className="mx-auto w-fit" aria-label={i18n('snippet.chart.title')}>
          <TabsTrigger value="original">{i18n('snippet.optimize.original')}</TabsTrigger>
          <TabsTrigger value="preview" disabled={!preview} className="disabled:opacity-50">
            {i18n('snippet.optimize.preview')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value={view} className="my-4 h-[min(38vh,360px)]" aria-busy={pending === 'generate'}>
          <Visualization spec={chart} height="auto" />
        </TabsContent>
      </Tabs>
      <label htmlFor={inputId} className="mb-2 block text-sm font-medium">
        {i18n('snippet.optimize.instruction')}
      </label>
      <Textarea
        id={inputId}
        autoFocus
        maxLength={1000}
        className="max-h-28"
        placeholder={i18n('snippet.optimize.placeholder')}
        value={instruction}
        disabled={!!pending}
        onChange={(event) => {
          setInstruction(event.target.value);
          setPreview(undefined);
          setView('original');
          setError('');
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
