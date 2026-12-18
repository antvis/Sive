import { useI18n } from '../../i18n';
import type { MessageKey } from '@shared/i18n';
import { CpuIcon, PencilIcon, PlusIcon, RotateCwIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/ui/dialog';
import { SelectField } from '../../components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../components/ui/tooltip';
import type { ModelProfile, ModelTestProgress } from '../../types';
import { errorMessage } from '../../utils';
import { ModelPicker } from './ModelPicker';
import { SettingField } from './SettingControls';

type Catalog = { baseURL: string; apiKey: string; ids: string[] };

const providerPresets = [
  {
    labelKey: 'settings.models.presets.deepseek',
    logo: './logos/deepseek.ico',
    baseURL: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
  {
    labelKey: 'settings.models.presets.qwen',
    logo: './logos/qwen.png',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  {
    labelKey: 'settings.models.presets.ling',
    logo: './logos/ling.ico',
    baseURL: 'https://api.ant-ling.com/v1',
    model: 'Ling-3.2-flash',
  },
  {
    labelKey: 'settings.models.presets.openai',
    logo: './logos/openai.svg',
    baseURL: 'https://api.openai.com/v1',
    model: '6.1-sol',
  },
  {
    labelKey: 'settings.models.presets.openrouter',
    logo: './logos/openrouter.png',
    baseURL: 'https://openrouter.ai/api/v1',
    model: 'openrouter/auto',
  },
  {
    labelKey: 'settings.models.presets.zhipu',
    logo: './logos/zhipu.png',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-5.3',
  },
  {
    labelKey: 'settings.models.presets.moonshot',
    logo: './logos/moonshot.ico',
    baseURL: 'https://api.moonshot.cn/v1',
    model: 'kimi-k3.1-pro',
  },
  {
    labelKey: 'settings.models.presets.hunyuan',
    logo: './logos/hunyuan.svg',
    baseURL: 'https://api.hunyuan.cloud.tencent.com/v1',
    model: 'hunyuan-turbos-latest',
  },
] satisfies { labelKey: MessageKey; logo: string; baseURL: string; model: string }[];

export function ModelEditor({ model, onClose }: { model?: ModelProfile; onClose: () => void }) {
  const i18n = useI18n();
  const [name, setName] = useState(model?.name ?? '');
  const [baseURL, setBaseURL] = useState(model?.baseURL ?? '');
  const [apiKey, setApiKey] = useState('');
  const [modelIds, setModelIds] = useState(model?.modelIds ?? []);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<ModelTestProgress | null>(null);
  const [error, setError] = useState('');
  const currentCatalog =
    catalog && catalog.baseURL === baseURL.trim() && catalog.apiKey === apiKey ? catalog : null;
  const discoverLabel = currentCatalog
    ? i18n('settings.models.actions.refreshList')
    : i18n('settings.models.actions.fetchList');
  const canReuseKey = model?.hasKey && model.baseURL === baseURL.trim();

  const applyPreset = (preset: (typeof providerPresets)[number]) => {
    setName(i18n(preset.labelKey));
    setBaseURL(preset.baseURL);
    if (baseURL.trim() !== preset.baseURL) setApiKey('');
    setModelIds([preset.model]);
    setCatalog(null);
    setError('');
  };

  const discover = async () => {
    if (!baseURL.trim()) {
      setError(i18n('errors.model.urlRequired'));
      return;
    }
    setDiscovering(true);
    setError('');
    try {
      const ids = await window.workbench.modelListAvailable({
        baseURL: baseURL.trim(),
        apiKey,
        credentialSourceId: model?.id,
      });
      setCatalog({ baseURL: baseURL.trim(), apiKey, ids });
    } catch (cause) {
      setCatalog(null);
      setError(errorMessage(cause));
    } finally {
      setDiscovering(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !baseURL.trim() || !modelIds.length) {
      setError(i18n('errors.model.requiredFields'));
      return;
    }
    setSaving(true);
    setError('');
    setProgress({ completed: 0, total: modelIds.length, active: [] });
    const unsubscribe = window.workbench.modelOnTestProgress(setProgress);
    try {
      await window.workbench.modelSave({
        id: model?.id,
        name: name.trim(),
        baseURL: baseURL.trim(),
        apiKey,
        modelIds,
        credentialSourceId: model?.id,
      });
      toast.success(i18n('settings.models.notifications.saved'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      unsubscribe();
      setProgress(null);
      setSaving(false);
    }
  };

  const catalogHint = currentCatalog
    ? currentCatalog.ids.length
      ? i18n('settings.models.modelCount', [currentCatalog.ids.length])
      : i18n('settings.models.empty.list')
    : '';

  return (
    <Modal
      open
      onOpenChange={() => !saving && onClose()}
      title={model ? i18n('settings.models.editTitle') : i18n('settings.models.addTitle')}
      className="flex flex-col overflow-hidden [&>[data-slot=dialog-header]]:shrink-0 [&>[data-slot=dialog-footer]]:shrink-0 [&>[data-slot=dialog-footer]]:flex-col"
      footer={
        <>
          {progress && (
            <div
              className="max-h-20 overflow-auto rounded-lg bg-workspace-control p-3 text-sm leading-5 break-all text-ink"
              role="status"
            >
              {i18n('settings.models.testProgress', [
                progress.completed,
                progress.total,
                progress.active.length
                  ? i18n('settings.models.testingModelSuffix', [progress.active.join('、')])
                  : i18n('settings.models.savingConfigurationSuffix'),
              ])}
            </div>
          )}
          {error && (
            <p className="m-0 max-h-20 overflow-auto text-sm break-words text-danger" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose} disabled={saving}>
              {i18n('common.actions.cancel')}
            </Button>
            <Button variant="primary" type="submit" form="model-form" disabled={saving || discovering}>
              {saving
                ? i18n('settings.models.status.testingAndSaving')
                : i18n('settings.models.actions.testAndSave')}
            </Button>
          </div>
        </>
      }
    >
      <form
        id="model-form"
        className="-m-1 min-h-0 overflow-y-auto p-1"
        onSubmit={(event) => void save(event)}
      >
        <fieldset disabled={saving} className="grid min-w-0 gap-4 border-0 p-0">
          <div className="grid gap-1.5 text-sm">
            <span className="text-black dark:text-white">{i18n('settings.models.presets.title')}</span>
            <TooltipProvider disableHoverableContent>
              <div className="grid grid-cols-8 gap-2">
                {providerPresets.map((preset) => (
                  <Tooltip key={preset.labelKey}>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon"
                        className="h-11 w-full"
                        aria-label={i18n(preset.labelKey)}
                        disabled={saving || discovering}
                        onClick={() => applyPreset(preset)}
                      >
                        <img src={preset.logo} alt="" className="size-6 object-contain" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{i18n(preset.labelKey)}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </TooltipProvider>
          </div>
          <SettingField
            label={i18n('settings.models.fields.nameTitle')}
            description={i18n('settings.models.fields.nameDescription')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={i18n('settings.models.fields.namePlaceholder')}
            required
          />
          <SettingField
            label={i18n('settings.models.fields.urlTitle')}
            description={i18n('settings.models.fields.urlDescription')}
            value={baseURL}
            onChange={(e) => setBaseURL(e.target.value)}
            placeholder="https://example.com/v1"
            required
          />
          <SettingField
            label={i18n('settings.models.fields.apiKeyTitle')}
            description={i18n('settings.models.fields.apiKeyDescription')}
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              canReuseKey
                ? i18n('settings.models.fields.apiKeyReusePlaceholder')
                : i18n('settings.models.fields.apiKeyOptionalPlaceholder')
            }
          />
          <div className="grid gap-1.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-black dark:text-white">{i18n('settings.models.enabledTitle')}</span>
                <span className="text-xs text-muted-foreground">
                  {i18n('settings.models.selectedCount', [modelIds.length])}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {catalogHint && <span className="text-xs text-muted-foreground">{catalogHint}</span>}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={discoverLabel}
                  title={discoverLabel}
                  className="text-black/50 dark:text-white/50"
                  disabled={discovering}
                  onClick={() => void discover()}
                >
                  <RotateCwIcon
                    className={discovering ? 'size-[16px] animate-spin' : 'size-[16px]'}
                    aria-hidden
                  />
                </Button>
              </div>
            </div>
            <p className="m-0 text-xs text-muted-foreground">
              {i18n('settings.models.selectionDescription')}
            </p>
            <ModelPicker
              options={currentCatalog?.ids ?? []}
              value={modelIds}
              onChange={setModelIds}
              disabled={saving}
            />
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

export function ModelSettings({
  heading,
  models,
  activeModelId,
}: {
  heading: ReactNode;
  models: ModelProfile[];
  activeModelId: string;
}) {
  const i18n = useI18n();
  const [editing, setEditing] = useState<ModelProfile | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ModelProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const perform = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const addService = (
    <Button variant="primary" className="shrink-0" onClick={() => setEditing('new')}>
      <PlusIcon size={16} aria-hidden />
      {i18n('settings.models.actions.add')}
    </Button>
  );

  return (
    <div>
      <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 [&>p]:col-span-full [&>p]:mt-0">
        {heading}
        {models.length > 0 && <div className="col-start-2 row-start-1">{addService}</div>}
      </header>
      {error && <p className="mt-0 text-sm text-danger">{error}</p>}
      <div className="grid grid-cols-1 gap-3">
        {models.map((model) => (
          <article key={model.id} className="grid grid-cols-1 gap-3 rounded-lg bg-page p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex min-w-[min(100%,9rem)] flex-1 items-center gap-2">
                <h2 className="m-0 truncate text-base font-semibold" title={model.name}>
                  {model.name}
                </h2>
                {activeModelId === model.id && (
                  <Badge className="bg-accent text-accent-foreground">
                    {i18n('settings.models.defaultProvider')}
                  </Badge>
                )}
              </div>
              <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 [&>button:hover]:bg-workspace-control">
                {activeModelId !== model.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void perform(
                        () => window.workbench.modelActivate(model.id),
                        i18n('settings.models.notifications.defaultProviderUpdated'),
                      )
                    }
                  >
                    {i18n('settings.models.actions.setDefault')}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={i18n('common.actions.editLabel', [model.name])}
                  title={i18n('common.actions.editLabel', [model.name])}
                  disabled={busy}
                  onClick={() => setEditing(model)}
                >
                  <PencilIcon className="size-[16px]" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={i18n('common.actions.deleteLabel', [model.name])}
                  title={i18n('common.actions.deleteLabel', [model.name])}
                  disabled={busy}
                  onClick={() => setDeleting(model)}
                >
                  <Trash2Icon className="size-[16px]" aria-hidden />
                </Button>
              </div>
            </div>

            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm leading-5">
              <dt className="text-muted-foreground">{i18n('settings.models.fields.urlTitle')}</dt>
              <dd className="m-0 wrap-anywhere text-ink">{model.baseURL}</dd>
              <dt className="text-muted-foreground">{i18n('settings.models.availableTitle')}</dt>
              <dd className="m-0 wrap-anywhere text-ink">
                {model.modelIds.join('、')}
                <span className="ml-2 inline-block text-muted-foreground">
                  {i18n('settings.models.availableCount', [model.modelIds.length])}
                </span>
              </dd>
            </dl>

            <time dateTime={model.updatedAt} className="text-xs text-muted-foreground">
              {i18n('settings.models.updatedAt', [new Date(model.updatedAt).toLocaleString(i18n.locale)])}
            </time>
            {activeModelId === model.id && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/80 pt-3">
                <div className="grid min-w-[min(100%,9rem)] flex-1 gap-1 text-sm">
                  <span className="font-medium">{i18n('settings.models.defaultModelTitle')}</span>
                  <span className="text-xs text-muted-foreground">
                    {i18n('settings.models.defaultModelDescription')}
                  </span>
                </div>
                <div className="w-42 max-w-full">
                  <SelectField
                    aria-label={i18n('settings.models.defaultModelTitle')}
                    value={model.model}
                    disabled={busy}
                    onChange={(selected) =>
                      void perform(
                        () => window.workbench.modelActivate(model.id, selected),
                        i18n('settings.models.notifications.defaultModelUpdated'),
                      )
                    }
                    options={model.modelIds.map((id) => ({ value: id, label: id }))}
                  />
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
      {!models.length && (
        <div className="grid justify-items-center gap-3 px-6 py-14 text-center">
          <CpuIcon size={32} className="text-accent" />
          <h2 className="m-0 text-base font-medium">{i18n('settings.models.empty.title')}</h2>
          <p className="m-0 leading-6 text-muted-foreground">{i18n('settings.models.empty.description')}</p>
          <div className="mt-2">{addService}</div>
        </div>
      )}
      {editing && (
        <ModelEditor
          key={editing === 'new' ? 'new' : editing.id}
          model={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <Modal
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={i18n('settings.models.deleteTitle')}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{i18n('common.actions.cancel')}</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await window.workbench.modelDelete(deleting!.id);
                  setDeleting(null);
                }, i18n('settings.models.notifications.deleted'))
              }
            >
              {i18n('common.actions.delete')}
            </Button>
          </>
        }
      >
        <p className="m-0 leading-6 text-muted-foreground">
          {i18n('settings.models.deleteDescription', [deleting?.name])}
        </p>
      </Modal>
    </div>
  );
}
