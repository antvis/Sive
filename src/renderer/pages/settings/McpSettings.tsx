import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { McpConnection } from '@shared/mcp';
import { useI18n } from '../../i18n';
import { McpLogo } from '../../components/DataSourceLogo';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/ui/dialog';
import { errorMessage } from '../../utils';
import { McpConnectionActions, McpConnectionEditor, transports } from './McpConnectionEditor';
import { SettingsItemCard, SettingsListHeader } from './SettingControls';

type DialogState =
  { type: 'edit'; connection: McpConnection } | { type: 'delete'; connection: McpConnection; error?: string };

export function McpSettings({ heading }: { heading: ReactNode }) {
  const i18n = useI18n();
  const [connections, setConnections] = useState<McpConnection[]>();
  const [dialog, setDialog] = useState<DialogState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setConnections(await window.workbench.mcpList());
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const close = () => setDialog(undefined);

  const openImport = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      await window.workbench.mcpOpenImport(id);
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
    <McpConnectionActions disabled={!connections || busy} onSaved={refresh} onError={setError} />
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
            actions={
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => openImport(item.id)}>
                {i18n('mcpData.fetch')}
              </Button>
            }
            onEdit={() => setDialog({ type: 'edit', connection: item })}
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
      {dialog?.type === 'edit' && (
        <McpConnectionEditor connection={dialog.connection} onClose={close} onSaved={refresh} />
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
