import { useEffect, useEffectEvent, useState } from 'react';
import { CopyIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { McpConnection, McpDataResult, McpDataTool } from '@shared/mcp';
import { McpLogo } from '../../../components/DataSourceLogo';
import { Button } from '../../../components/ui/button';
import { AlertDialog, Modal } from '../../../components/ui/dialog';
import { Spinner } from '../../../components/ui/spinner';
import { Textarea } from '../../../components/ui/textarea';
import { useI18n } from '../../../i18n';
import { errorMessage } from '../../../utils';
import { mcpResultKind } from '../../../utils/mcp';
import { McpConnectionActions } from '../../settings/McpConnectionEditor';
import { ConnectionField, ConnectionSelect } from './ConnectionDialog';
import { ImportPreview } from './ImportPreview';
import { McpRowQuery } from './McpRowQuery';

type ArgumentField = { key: string; label: string; required: boolean; value: string };

const LAST_CONNECTION = 'sive.mcp.last-connection';

type Operation = 'fetch' | 'save';

type Source = Pick<McpConnection, 'id' | 'name'>;

type Query = {
  tool?: McpDataTool;
  args: string | ArgumentField[];
  result?: McpDataResult;
  tableIndex: number;
  name: string;
};

function stringFields(schema: McpDataTool['inputSchema'], preset: Record<string, string>) {
  if (
    !schema.properties ||
    typeof schema.properties !== 'object' ||
    'oneOf' in schema ||
    'anyOf' in schema ||
    'allOf' in schema
  )
    return null;
  const fields: ArgumentField[] = [];
  for (const [key, property] of Object.entries(schema.properties)) {
    if (property?.type !== 'string' || property.enum) return null;
    fields.push({
      key,
      value: Object.hasOwn(preset, key) ? preset[key] : '',
      label: typeof property.description === 'string' && property.description ? property.description : key,
      required: Array.isArray(schema.required) && schema.required.includes(key),
    });
  }
  return fields.length ? fields : null;
}

function createQuery(tool?: McpDataTool, preset: Record<string, string> = {}): Query {
  const schema = tool?.inputSchema ?? {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  const args =
    stringFields(schema, preset) ??
    JSON.stringify({ ...Object.fromEntries(required.map((key) => [key, ''])), ...preset }, null, 2);
  return { tool, args, tableIndex: 0, name: '' };
}

export function McpImportDialog({
  request,
  onClose,
  onImported,
}: {
  request: { connectionId?: string };
  onClose: () => void;
  onImported: (id: string) => void;
}) {
  const i18n = useI18n();
  const [sources, setSources] = useState<Source[]>();
  const [switchRequest, setSwitchRequest] = useState<{ target: Source; items: Source[] }>();
  const [id, setId] = useState('');
  const [tools, setTools] = useState<McpDataTool[]>();
  const [query, setQuery] = useState<Query>(createQuery);
  const [previous, setPrevious] = useState<Query>();
  const [pending, setPending] = useState<Operation | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const busy = pending !== null;
  const fetching = pending === 'fetch';
  const [error, setError] = useState('');
  const { tool, args, result, tableIndex, name } = query;
  const toolName = tool?.name ?? '';
  const resultTitle = `${sources?.find((item) => item.id === id)?.name} · ${toolName}`;
  const kind = mcpResultKind(tool);
  const table = result?.tables[tableIndex];
  const responseText = result?.responseText ?? '';
  const canImport = !!table || !!responseText.trim();
  const argsJson =
    typeof args === 'string'
      ? args
      : JSON.stringify(
          Object.fromEntries(args.filter(({ value }) => value !== '').map(({ key, value }) => [key, value])),
          null,
          2,
        );

  const changeQuery = (next: Query, back?: Query) => {
    setQuery(next);
    setPrevious(back);
    setError('');
  };

  const changeConnection = (value: string) => {
    if (value === id) return;
    setId(value);
    setTools(undefined);
    changeQuery(createQuery());
  };

  const created = ({ id, name }: McpConnection) => {
    setSources((current) => [...(current ?? []), { id, name }]);
    changeConnection(id);
  };

  const loadSources = useEffectEvent((items: Source[]) => {
    const target = items.find((item) => item.id === request.connectionId);
    if (id && target && target.id !== id) {
      setSwitchRequest({ target, items });
      return;
    }
    setSwitchRequest(undefined);
    if (request.connectionId && !target) {
      if (!id) setSources(items);
      setError(i18n('errors.mcp.missing'));
      return;
    }
    setSources(items);
    if (target) {
      changeConnection(target.id);
      return;
    }
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_CONNECTION);
    } catch {
      // Browser storage may be disabled.
    }
    changeConnection(items.find((item) => item.id === last)?.id ?? items[0]?.id ?? '');
  });

  useEffect(() => {
    let live = true;
    void window.workbench
      .mcpDataSources()
      .then((items) => {
        if (live) loadSources(items);
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      });
    return () => {
      live = false;
    };
  }, [request]);

  useEffect(() => {
    if (!id) return;
    return () => window.workbench.mcpDataClose(id);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let live = true;
    setDiscovering(true);
    setError('');
    void window.workbench
      .mcpDataTools(id)
      .then((items) => {
        if (!live) return;
        if (!items) {
          setError(i18n('mcpData.reconnect'));
          return;
        }
        setTools(items);
        setQuery((current) => {
          const match = items.find((item) => item.name === current.tool?.name);
          if (match && JSON.stringify(match.inputSchema) === JSON.stringify(current.tool?.inputSchema)) {
            return { ...current, tool: match };
          }
          return createQuery(match ?? items[0]);
        });
        setPrevious(undefined);
        try {
          localStorage.setItem(LAST_CONNECTION, id);
        } catch {
          // Discovery still works without a persisted selection.
        }
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      })
      .finally(() => {
        if (live) setDiscovering(false);
      });
    return () => {
      live = false;
    };
  }, [id, refresh]);

  const run = async (operation: Operation, action: () => Promise<void>) => {
    setPending(operation);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(null);
    }
  };

  const fetchData = () =>
    run('fetch', async () => {
      setQuery({ ...query, result: undefined });
      const data = await window.workbench.mcpFetchData(id, toolName, argsJson);
      if (data) setQuery({ ...query, tableIndex: 0, name: resultTitle, result: data });
    });

  const save = () =>
    run('save', async () => {
      if (!canImport) return;
      const saved = await window.workbench.datasetSave(name.trim(), {
        type: 'json',
        options: { data: table?.rows ?? [{ text: responseText }] },
      });
      onImported(saved);
      onClose();
    });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={i18n('mcpData.title')}
      className="w-[680px]"
      footer={
        result &&
        (canImport ? (
          <div className="flex min-w-0 flex-wrap justify-end gap-2">
            <Button
              disabled={busy || !responseText}
              title={i18n('mcpData.copy')}
              aria-label={i18n('mcpData.copy')}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(responseText);
                  toast.success(i18n('common.status.copied'));
                } catch {
                  toast.error(i18n('errors.clipboard.copyFailed'));
                }
              }}
            >
              <CopyIcon size={16} />
            </Button>
            <Button variant="primary" disabled={busy || discovering || !name.trim()} onClick={save}>
              {i18n(
                table
                  ? kind === 'catalog'
                    ? 'mcpData.importCatalog'
                    : 'mcpData.analyze'
                  : 'mcpData.analyzeText',
              )}
            </Button>
          </div>
        ) : (
          <Button onClick={onClose}>{i18n('common.actions.close')}</Button>
        ))
      }
    >
      {switchRequest && !busy && (
        <AlertDialog
          open
          title={i18n('mcpData.switchConnection')}
          description={i18n('mcpData.switchPrompt', [switchRequest.target.name])}
          onOpenChange={(open) => !open && setSwitchRequest(undefined)}
          cancel={<Button>{i18n('common.actions.cancel')}</Button>}
        >
          <Button
            variant="primary"
            onClick={() => {
              setSources(switchRequest.items);
              changeConnection(switchRequest.target.id);
              setSwitchRequest(undefined);
            }}
          >
            {i18n('mcpData.switchConnection')}
          </Button>
        </AlertDialog>
      )}
      <fieldset disabled={busy} aria-busy={busy} className="m-0 grid min-w-0 gap-3 border-0 p-0 text-sm">
        {sources?.length === 0 && (
          <div className="grid justify-items-center gap-3 py-6 text-center">
            <McpLogo size={32} className="text-accent" />
            <p className="m-0 text-base font-medium">{i18n('settings.mcp.empty')}</p>
            <McpConnectionActions layout="empty" disabled={busy} onSaved={created} onError={setError} />
          </div>
        )}
        {!!sources?.length && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <ConnectionSelect
              label={i18n('settings.mcp.title')}
              value={id}
              disabled={busy}
              onChange={changeConnection}
              options={[
                ...(!id ? [{ value: '', label: i18n('mcpData.chooseConnection') }] : []),
                ...sources.map(({ id, name }) => ({ value: id, label: name })),
              ]}
            />
            <div className="flex h-8 items-center">
              <McpConnectionActions layout="compact" disabled={busy} onSaved={created} onError={setError} />
            </div>
          </div>
        )}
        {id && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <ConnectionSelect
              label={i18n('mcpData.tool')}
              value={toolName}
              disabled={busy || discovering || !tools?.length}
              onChange={(value) => changeQuery(createQuery(tools?.find((t) => t.name === value)))}
              options={
                tools?.length
                  ? tools.map(({ name }) => ({ value: name, label: name }))
                  : [{ value: '', label: discovering ? i18n('mcpData.discover') : i18n('mcpData.refresh') }]
              }
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              title={i18n('mcpData.refresh')}
              aria-label={i18n('mcpData.refresh')}
              aria-busy={discovering}
              disabled={busy || discovering}
              onClick={() => setRefresh((n) => n + 1)}
            >
              {discovering ? (
                <Spinner aria-hidden className="motion-reduce:animate-none" />
              ) : (
                <RefreshCwIcon aria-hidden />
              )}
            </Button>
          </div>
        )}
        {!discovering && tools?.length === 0 && <p>{i18n('mcpData.noTools')}</p>}
        {previous && <Button onClick={() => changeQuery(previous)}>{i18n('mcpData.backToResult')}</Button>}
        {tool && (
          <>
            <details className="min-w-0">
              <summary className="cursor-pointer">{i18n('mcpData.schema')}</summary>
              <p className="whitespace-pre-wrap wrap-anywhere">{tool.description}</p>
              <pre className="max-h-40 overflow-auto text-xs">
                {JSON.stringify(tool.inputSchema, null, 2)}
              </pre>
            </details>
            {Array.isArray(args) ? (
              <>
                {args.map(({ key, label, required, value }) => (
                  <ConnectionField
                    key={key}
                    label={label}
                    name={key}
                    required={required}
                    value={value}
                    onValueChange={(value) =>
                      setQuery({
                        ...query,
                        result: undefined,
                        args: args.map((field) => (field.key === key ? { ...field, value } : field)),
                      })
                    }
                  />
                ))}
                <Button variant="ghost" onClick={() => setQuery({ ...query, args: argsJson })}>
                  {i18n('mcpData.editJson')}
                </Button>
              </>
            ) : (
              <label className="grid gap-1">
                {i18n('mcpData.args')}
                <Textarea
                  className="h-24 font-mono"
                  maxLength={32768}
                  value={args}
                  onChange={(e) => setQuery({ ...query, args: e.target.value, result: undefined })}
                />
              </label>
            )}
            <Button
              disabled={
                busy ||
                discovering ||
                (Array.isArray(args) && args.some(({ required, value }) => required && !value.trim()))
              }
              aria-busy={fetching}
              onClick={fetchData}
            >
              {fetching && <Spinner aria-hidden className="motion-reduce:animate-none" />}
              {i18n('mcpData.fetch')}
            </Button>
          </>
        )}
        {result && (
          <>
            <p className="font-medium">{resultTitle}</p>
            {kind === 'catalog' && <p>{i18n('mcpData.catalogNotice')}</p>}
            {responseText && (
              <details open={!table}>
                <summary className="cursor-pointer">{i18n('mcpData.response')}</summary>
                <pre className="max-h-36 overflow-auto whitespace-pre-wrap wrap-anywhere text-xs">
                  {responseText}
                </pre>
              </details>
            )}
            {table ? (
              <>
                <ConnectionSelect
                  label={i18n('mcpData.records')}
                  value={String(tableIndex)}
                  disabled={busy}
                  onChange={(value) => setQuery({ ...query, tableIndex: Number(value) })}
                  options={result.tables.map((t, i) => ({
                    value: String(i),
                    label: `${t.path} (${t.rows.length})`,
                  }))}
                />
                <ImportPreview rows={table.rows} resetKey={tableIndex} />
              </>
            ) : (
              <p>{i18n(canImport ? 'mcpData.noRows' : 'mcpData.emptyResponse')}</p>
            )}
            {canImport && kind !== 'rows' && (
              <McpRowQuery
                key={`${id}:${toolName}:${tableIndex}`}
                tools={tools ?? []}
                rows={table?.rows ?? []}
                disabled={busy}
                prepare={(next, preset) => changeQuery(createQuery(next, preset), query)}
              />
            )}
            {canImport && (
              <>
                <ConnectionField
                  label={i18n('datasets.fields.name')}
                  value={name}
                  onValueChange={(name) => setQuery({ ...query, name })}
                />
                <p className="text-muted-foreground">{i18n('mcpData.snapshot')}</p>
              </>
            )}
          </>
        )}
        {(pending === 'save' || (!sources && !error)) && <p role="status">{i18n('common.status.loading')}</p>}
        {error && (
          <p role="alert" className="text-danger wrap-anywhere">
            {error}
          </p>
        )}
      </fieldset>
    </Modal>
  );
}
