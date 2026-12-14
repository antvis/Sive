import { FileInputIcon, FolderOpenIcon, PlugIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { mcpConnectionInput, type McpConnection, type McpConnectionInput } from '@shared/mcp';
import { useI18n } from '../../i18n';
import { McpLogo } from '../../components/DataSourceLogo';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Modal } from '../../components/ui/dialog';
import { SelectField } from '../../components/ui/select';
import { errorMessage } from '../../utils';
import { parseProxySetup } from '../../utils/mcp';
import { SettingField } from './SettingControls';

export const transports = [
  { value: 'streamable-http', label: 'Streamable HTTP' },
  { value: 'sse', label: 'SSE' },
] as const;

type CreationStep =
  { type: 'edit'; connection?: McpConnectionInput } | { type: 'import'; candidates: McpConnectionInput[] };

export function McpConnectionActions({
  layout = 'header',
  disabled,
  onSaved,
  onError,
}: {
  layout?: 'header' | 'empty' | 'compact';
  disabled: boolean;
  onSaved: (connection: McpConnection) => void;
  onError: (message: string) => void;
}) {
  const i18n = useI18n();
  const [step, setStep] = useState<CreationStep>();
  const [importing, setImporting] = useState(false);

  const close = () => setStep(undefined);

  const edit = (connection?: McpConnectionInput) => {
    onError('');
    setStep({ type: 'edit', connection });
  };

  const importJson = async () => {
    setImporting(true);
    onError('');
    try {
      const entries = await window.workbench.mcpImportJson();
      if (entries?.length === 1) edit(entries[0]);
      else if (entries?.length) setStep({ type: 'import', candidates: entries });
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-1">
      <Button
        variant={layout === 'empty' ? 'secondary' : 'ghost'}
        size={layout === 'empty' ? 'default' : 'icon-sm'}
        title={i18n('settings.mcp.importJson')}
        aria-label={i18n('settings.mcp.importJson')}
        disabled={disabled || importing}
        onClick={importJson}
      >
        <FileInputIcon size={16} aria-hidden />
        {layout === 'empty' && i18n('settings.mcp.importJson')}
      </Button>
      <Button
        variant={layout === 'compact' ? 'ghost' : 'primary'}
        size={layout === 'compact' ? 'icon-sm' : 'default'}
        title={i18n('settings.mcp.add')}
        aria-label={i18n('settings.mcp.add')}
        disabled={disabled || importing}
        onClick={() => edit()}
      >
        <PlusIcon size={16} aria-hidden />
        {layout !== 'compact' && i18n('settings.mcp.add')}
      </Button>
      {step?.type === 'import' && (
        <Modal open title={i18n('settings.mcp.chooseServer')} onOpenChange={(open) => !open && close()}>
          <div className="grid gap-2">
            {step.candidates.map((item) => (
              <Button
                key={item.name}
                className="h-auto justify-start whitespace-normal wrap-anywhere text-left"
                onClick={() => edit(item)}
              >
                <McpLogo size={16} />
                {item.name}
              </Button>
            ))}
          </div>
        </Modal>
      )}
      {step?.type === 'edit' && (
        <McpConnectionEditor connection={step.connection} onClose={close} onSaved={onSaved} />
      )}
    </div>
  );
}

export function McpConnectionEditor({
  connection,
  onClose,
  onSaved,
}: {
  connection?: McpConnectionInput;
  onClose: () => void;
  onSaved: (connection: McpConnection) => void;
}) {
  const i18n = useI18n();
  const [draft, setDraft] = useState<{
    id?: string;
    name: string;
    url: string;
    transport: McpConnectionInput['transport'];
    command?: string;
  }>(connection ?? { name: '', url: '', transport: 'streamable-http' });
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [tested, setTested] = useState(false);
  const [error, setError] = useState('');

  const change = (fields: Partial<typeof draft>) => {
    setDraft({ ...draft, ...fields });
    setTested(false);
    setError('');
  };

  const perform = async (action: 'test' | 'save') => {
    setError('');
    setTested(false);
    const { command, ...remote } = draft;
    if (draft.transport === 'sse-proxy' && !command?.trim()) return setError(i18n('settings.mcp.proxyHint'));
    const parsed = mcpConnectionInput.safeParse(draft.transport === 'sse-proxy' ? draft : remote);
    if (!parsed.success) return setError(i18n('errors.mcp.invalid'));
    setBusy(action);
    try {
      if (action === 'test') {
        setTested(await window.workbench.mcpTest(parsed.data));
      } else {
        onSaved(await window.workbench.mcpSave(parsed.data));
        onClose();
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={i18n(connection?.id ? 'datasets.actions.editConnection' : 'settings.mcp.add')}
      footer={
        <>
          <Button className="mr-auto" disabled={!!busy} onClick={() => void perform('test')}>
            <PlugIcon />
            {i18n(busy === 'test' ? 'connections.status.testing' : 'connections.actions.test')}
          </Button>
          <Button disabled={!!busy} onClick={onClose}>
            {i18n('common.actions.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="mcp-form" disabled={!!busy}>
            {i18n(busy === 'save' ? 'common.status.saving' : 'connections.actions.save')}
          </Button>
        </>
      }
    >
      <form
        id="mcp-form"
        onSubmit={(event) => {
          event.preventDefault();
          void perform('save');
        }}
      >
        <fieldset disabled={!!busy} className="m-0 grid min-w-0 gap-4 border-0 p-0">
          <label className="grid gap-1.5 text-sm">
            {i18n('settings.mcp.name')}
            <Input
              value={draft.name}
              maxLength={100}
              required
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          <div className="grid gap-1.5 text-sm">
            {i18n('settings.mcp.transport')}
            <SelectField
              aria-label={i18n('settings.mcp.transport')}
              value={draft.transport}
              disabled={!!busy}
              options={[...transports, { value: 'sse-proxy', label: i18n('settings.mcp.proxyTransport') }]}
              onChange={(v) => change({ transport: v as McpConnectionInput['transport'] })}
            />
          </div>
          <SettingField
            label={i18n('settings.mcp.url')}
            description={i18n('settings.mcp.urlHint')}
            type="text"
            inputMode="url"
            placeholder="https://example.com/mcp"
            required
            value={draft.url}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text').trim();
              if (!/^claude\s+mcp\b/.test(text)) return;
              e.preventDefault();
              const imported = parseProxySetup(text);
              if (imported) change(imported);
              else {
                change({ url: '' });
                setError(i18n('settings.mcp.unsupportedCommand'));
              }
            }}
            onChange={(e) => change({ url: e.target.value })}
          />
          {draft.transport === 'sse-proxy' && (
            <div className="grid gap-1.5 text-sm">
              <label htmlFor="mcp-proxy">{i18n('settings.mcp.proxyProgram')}</label>
              <div className="flex gap-2">
                <Input
                  id="mcp-proxy"
                  className="min-w-0 flex-1"
                  value={draft.command ?? ''}
                  required
                  onChange={(e) => change({ command: e.target.value })}
                />
                <Button
                  size="icon-sm"
                  aria-label={i18n('settings.mcp.chooseProxy')}
                  title={i18n('settings.mcp.chooseProxy')}
                  onClick={async () => {
                    try {
                      const file = await window.workbench.mcpChooseProxy();
                      if (file) change({ command: file });
                    } catch (cause) {
                      setError(errorMessage(cause));
                    }
                  }}
                >
                  <FolderOpenIcon />
                </Button>
              </div>
              <p className="m-0 text-xs text-muted-foreground">{i18n('settings.mcp.proxyHint')}</p>
            </div>
          )}
        </fieldset>
      </form>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {tested && (
        <p role="status" className="text-sm">
          {i18n('settings.mcp.success')}
        </p>
      )}
    </Modal>
  );
}
