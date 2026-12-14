import { FileInputIcon, FolderOpenIcon, PlugIcon, PlusIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { mcpConnectionInput, type McpConnection, type McpConnectionInput } from '@shared/mcp';
import { useI18n } from '../../i18n';
import { McpLogo } from '../../components/DataSourceLogo';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Modal } from '../../components/ui/dialog';
import { SelectField } from '../../components/ui/select';
import { errorMessage } from '../../utils';
import { parseProxySetup } from '../../utils/mcp';
import { SettingField, SettingsItemCard, SettingsListHeader } from './SettingControls';

const transports = [
  { value: 'streamable-http', label: 'Streamable HTTP' },
  { value: 'sse', label: 'SSE' },
] as const;

function ConnectionEditor({
  connection,
  onClose,
  onSaved,
}: {
  connection?: McpConnectionInput;
  onClose: () => void;
  onSaved: (list: McpConnection[]) => void;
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

type DialogState =
  | { type: 'edit'; connection?: McpConnectionInput }
  | { type: 'import'; candidates: McpConnectionInput[] }
  | { type: 'delete'; connection: McpConnection; error?: string };

export function McpSettings({ heading }: { heading: ReactNode }) {
  const i18n = useI18n();
  const [connections, setConnections] = useState<McpConnection[]>();
  const [dialog, setDialog] = useState<DialogState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void window.workbench
      .mcpList()
      .then(setConnections)
      .catch((cause) => setError(errorMessage(cause)));
  }, []);

  const close = () => setDialog(undefined);

  const edit = (connection?: McpConnectionInput) => {
    setError('');
    setDialog({ type: 'edit', connection });
  };

  const importJson = async () => {
    setBusy(true);
    setError('');
    try {
      const entries = await window.workbench.mcpImportJson();
      if (entries?.length === 1) edit(entries[0]);
      else if (entries?.length) setDialog({ type: 'import', candidates: entries });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (dialog?.type !== 'delete') return;
    setBusy(true);
    try {
      setConnections(await window.workbench.mcpDelete(dialog.connection.id));
      close();
    } catch (cause) {
      setDialog({ ...dialog, error: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        title={i18n('settings.mcp.importJson')}
        aria-label={i18n('settings.mcp.importJson')}
        disabled={!connections || busy}
        onClick={() => void importJson()}
      >
        <FileInputIcon size={16} aria-hidden />
      </Button>
      <Button variant="primary" disabled={!connections || busy} onClick={() => edit()}>
        <PlusIcon size={16} aria-hidden />
        {i18n('settings.mcp.add')}
      </Button>
    </div>
  );

  return (
    <div>
      <SettingsListHeader heading={heading} actions={connections?.length !== 0 && actions} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {!connections && !error && <p role="status">{i18n('common.status.loading')}</p>}
      {connections?.length === 0 && (
        <div className="grid justify-items-center gap-3 px-6 py-14 text-center">
          <McpLogo size={32} className="text-accent" />
          <h2 className="m-0 text-base font-medium">{i18n('settings.mcp.empty')}</h2>
          <div className="mt-2">{actions}</div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3">
        {connections?.map((item) => (
          <SettingsItemCard
            key={item.id}
            title={item.name}
            disabled={busy}
            onEdit={() => edit(item)}
            onDelete={() => setDialog({ type: 'delete', connection: item })}
          >
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-sm leading-5">
              <dt className="text-muted-foreground">{i18n('settings.mcp.url')}</dt>
              <dd className="m-0 wrap-anywhere text-ink">{new URL(item.url).host}</dd>
              <dt className="text-muted-foreground">{i18n('settings.mcp.transport')}</dt>
              <dd className="m-0 wrap-anywhere text-ink">
                {item.transport === 'sse-proxy'
                  ? i18n('settings.mcp.proxyTransport')
                  : transports.find((t) => t.value === item.transport)?.label}
              </dd>
            </dl>
          </SettingsItemCard>
        ))}
      </div>
      {dialog?.type === 'import' && (
        <Modal open title={i18n('settings.mcp.chooseServer')} onOpenChange={(open) => !open && close()}>
          <div className="grid gap-2">
            {dialog.candidates.map((item, index) => (
              <Button
                key={index}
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
      {dialog?.type === 'edit' && (
        <ConnectionEditor connection={dialog.connection} onClose={close} onSaved={setConnections} />
      )}
      {dialog?.type === 'delete' && (
        <Modal
          open
          onOpenChange={(open) => !open && !busy && close()}
          title={i18n('common.actions.deleteLabel', [dialog.connection.name])}
          footer={
            <>
              <Button disabled={busy} onClick={close}>
                {i18n('common.actions.cancel')}
              </Button>
              <Button disabled={busy} variant="danger" onClick={() => void remove()}>
                {i18n('common.actions.delete')}
              </Button>
            </>
          }
        >
          {dialog.error && (
            <p role="alert" className="text-danger">
              {dialog.error}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
