import { useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Group, Panel } from 'react-resizable-panels';
import {
  EllipsisIcon,
  FileCode2Icon,
  LoaderCircleIcon,
  PlayIcon,
  SaveIcon,
  SparklesIcon,
  Trash2Icon,
} from 'lucide-react';
import { SQL_COLLECTION_MAX_ROWS, SQL_MAX_LENGTH } from '@shared/sql-collection';
import type { SqlCollectionResult, SqlCollection } from '@shared/sql-collection';
import type { DatasetDetail } from '../../types';
import { Button } from '../../components/ui/button';
import { SqlQueryError } from '../../components/SqlQueryError';
import { Input } from '../../components/ui/input';
import { ResizeHandle } from '../../components/ui/resize-handle';
import { Textarea } from '../../components/ui/textarea';
import { SelectField } from '../../components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { useI18n } from '../../i18n';
import { SqlCollectionResults } from './SqlCollectionResults';
import { SqlEditor } from './SqlEditor';
import { errorMessage } from '../../utils';
import { ActiveModelContext } from './active-model';

type SqlCollectionOperation = 'run' | 'generate' | 'save' | 'delete';

const toolbarButtonClassName =
  'rounded-md font-normal enabled:hover:bg-workspace-control enabled:hover:text-ink';

export function SqlCollectionPanel({ detail, table }: { detail: DatasetDetail; table: string }) {
  const i18n = useI18n();
  const activeModelId = useContext(ActiveModelContext);
  const canGenerateSQL = Boolean(activeModelId);

  const identifier = (name: string) => `"${name.replace(/"/g, '""')}"`;
  const tableName =
    detail.sourceType === 'supabase' ? table.split('.').map(identifier).join('.') : identifier(table);
  const defaultSQL = `SELECT * FROM ${tableName} LIMIT 100;`;
  const [sql, setSQL] = useState(defaultSQL);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [collections, setCollections] = useState<SqlCollection[]>([]);
  const [result, setResult] = useState<SqlCollectionResult | null>(null);
  const [error, setError] = useState('');
  const [operation, setOperation] = useState<SqlCollectionOperation | null>(null);
  const [prompt, setPrompt] = useState('');
  const [activeAction, setActiveAction] = useState<'save' | 'generate' | null>(null);
  const pending = useRef(false);
  const busy = operation !== null;
  const running = operation === 'run';
  const saving = operation === 'save';
  const generating = operation === 'generate';
  const selectedCollection = collections.find((collection) => collection.id === selected);
  const hasUnsavedChanges = !!selectedCollection && selectedCollection.sql.trim() !== sql.trim();
  const dialect =
    detail.sourceType === 'supabase'
      ? 'PostgreSQL'
      : detail.sourceType === 'clickhouse'
        ? 'ClickHouse'
        : 'DuckDB';

  useEffect(() => {
    let live = true;
    window.workbench
      .sqlCollectionList(detail.id)
      .then((items) => {
        if (live) setCollections(items);
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      });
    return () => {
      live = false;
    };
  }, [detail.id]);

  const replaceSqlCollection = (
    next: Pick<SqlCollection, 'sql'> & Partial<Pick<SqlCollection, 'id' | 'name'>>,
  ) => {
    setSQL(next.sql);
    setSelected(next.id ?? '');
    setName(next.name ?? '');
    setResult(null);
    setError('');
    setActiveAction(null);
  };

  const beginOperation = (next: SqlCollectionOperation) => {
    // State updates are deferred; the ref also blocks repeated calls before a render.
    if (pending.current) return false;
    pending.current = true;
    setOperation(next);
    return true;
  };

  const endOperation = () => {
    pending.current = false;
    setOperation(null);
  };

  const run = async () => {
    if (!sql.trim() || !beginOperation('run')) return;
    setError('');
    try {
      const next = await window.workbench.sqlCollectionExecute({ datasetId: detail.id, sql });
      setResult(next);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const generate = async () => {
    if (!canGenerateSQL || !prompt.trim() || !beginOperation('generate')) return;
    setError('');
    try {
      const generated = await window.workbench.sqlCollectionGenerate({ datasetId: detail.id, prompt, table });
      replaceSqlCollection({ sql: generated });
      toast.success(i18n('sqlCollection.generatedNotice'));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const save = async () => {
    if (!name.trim() || !sql.trim() || !beginOperation('save')) return;
    try {
      const saved = await window.workbench.sqlCollectionSave({
        datasetId: detail.id,
        id: selected || undefined,
        name,
        sql,
      });
      setCollections((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
      setSelected(saved.id);
      setActiveAction(null);
      toast.success(i18n('sqlCollection.savedNotice'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const remove = async () => {
    if (!selected || !beginOperation('delete')) return;
    try {
      await window.workbench.sqlCollectionDelete(detail.id, selected);
      setCollections((items) => items.filter((item) => item.id !== selected));
      setSelected('');
      toast.success(i18n('sqlCollection.deletedNotice'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  return (
    <section
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      aria-label={i18n('sqlCollection.label')}
    >
      <Group orientation="vertical" className="min-h-0 flex-1">
        <Panel
          defaultSize={260}
          minSize={200}
          maxSize="75%"
          groupResizeBehavior="preserve-pixel-size"
          style={{ overflow: 'hidden' }}
        >
          <div className="@container flex h-full min-h-0 flex-col px-3 pt-3">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-surface">
              <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-page/60 px-3 py-1.5">
                <div className="flex min-w-0 max-w-full items-center gap-1.5">
                  <FileCode2Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  {collections.length > 0 ? (
                    <SelectField
                      aria-label={i18n('sqlCollection.saved')}
                      value={selected || '__new__'}
                      disabled={busy}
                      className="h-7 w-40 min-w-0 border-transparent bg-transparent px-1.5 font-normal max-sm:w-40"
                      options={[
                        { value: '__new__', label: i18n('sqlCollection.new') },
                        ...collections.map((item) => ({ value: item.id, label: item.name })),
                      ]}
                      onChange={(value) => {
                        const item = collections.find((collection) => collection.id === value);
                        replaceSqlCollection(item ?? { sql: defaultSQL });
                      }}
                    />
                  ) : (
                    <span className="text-sm">{i18n('sqlCollection.new')}</span>
                  )}
                  {hasUnsavedChanges && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {i18n('sqlCollection.unsaved')}
                    </span>
                  )}
                  {selected && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className={toolbarButtonClassName}
                          aria-label={i18n('common.actions.more')}
                          title={i18n('common.actions.more')}
                          disabled={busy}
                        >
                          <EllipsisIcon aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuItem
                          variant="destructive"
                          className="text-danger focus:bg-danger/10 focus:text-danger"
                          onSelect={() => void remove()}
                        >
                          <Trash2Icon aria-hidden="true" />
                          {i18n('sqlCollection.delete')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                <span className="ml-auto text-xs text-muted-foreground">
                  {i18n('sqlCollection.limits', [dialect, SQL_COLLECTION_MAX_ROWS])}
                </span>
              </div>
              <div className="min-h-0 flex-1">
                <SqlEditor
                  aria-label={i18n('sqlCollection.editor')}
                  value={sql}
                  disabled={busy}
                  maxLength={SQL_MAX_LENGTH}
                  onChange={(event) => setSQL(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      !event.nativeEvent.isComposing &&
                      (event.metaKey || event.ctrlKey) &&
                      event.key === 'Enter'
                    ) {
                      event.preventDefault();
                      void run();
                    }
                  }}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-page/40 p-2">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="accent"
                    className="rounded-md font-normal"
                    disabled={busy || !sql.trim()}
                    onClick={() => void run()}
                    title={window.workbench.isMacOS ? '⌘ Enter' : 'Ctrl+Enter'}
                  >
                    {running ? (
                      <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
                    ) : (
                      <PlayIcon aria-hidden="true" />
                    )}
                    {running ? i18n('sqlCollection.running') : i18n('sqlCollection.run')}
                  </Button>
                  <kbd className="hidden font-sans text-xs text-muted-foreground @[36rem]:inline">
                    {window.workbench.isMacOS ? '⌘ Enter' : 'Ctrl+Enter'}
                  </kbd>
                </div>
                <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
                  <Popover
                    open={activeAction === 'generate'}
                    onOpenChange={(open) => setActiveAction(open ? 'generate' : null)}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        size="sm"
                        variant="ghost"
                        className={toolbarButtonClassName}
                        disabled={!canGenerateSQL || busy}
                        title={
                          canGenerateSQL
                            ? i18n('sqlCollection.generateHint')
                            : i18n('sqlCollection.modelRequired')
                        }
                      >
                        {generating ? (
                          <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
                        ) : (
                          <SparklesIcon aria-hidden="true" />
                        )}
                        {i18n(generating ? 'sqlCollection.generating' : 'sqlCollection.generate')}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="end"
                      className="w-80"
                      aria-label={i18n('sqlCollection.generate')}
                    >
                      <div className="grid gap-3">
                        <label className="grid gap-2 text-sm">
                          {i18n('sqlCollection.generatePrompt')}
                          <Textarea
                            placeholder={i18n('sqlCollection.generatePlaceholder')}
                            value={prompt}
                            maxLength={4000}
                            disabled={busy}
                            onChange={(event) => setPrompt(event.target.value)}
                            className="min-h-24"
                          />
                        </label>
                        <p className="m-0 text-xs text-muted-foreground" role="status">
                          {i18n(generating ? 'sqlCollection.generating' : 'sqlCollection.generateHint')}
                        </p>
                        <Button
                          size="sm"
                          variant="accent"
                          className="justify-self-end rounded-md font-normal"
                          disabled={!canGenerateSQL || !prompt.trim() || busy}
                          onClick={() => void generate()}
                        >
                          {i18n(generating ? 'sqlCollection.generating' : 'sqlCollection.generate')}
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                  <Popover
                    open={activeAction === 'save'}
                    onOpenChange={(open) => setActiveAction(open ? 'save' : null)}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        size="sm"
                        variant="ghost"
                        className={toolbarButtonClassName}
                        disabled={busy || !sql.trim()}
                      >
                        <SaveIcon aria-hidden="true" />
                        {saving ? i18n('common.status.saving') : i18n('sqlCollection.save')}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="end"
                      className="w-72"
                      aria-label={i18n('sqlCollection.save')}
                    >
                      <form
                        className="grid gap-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void save();
                        }}
                      >
                        <label className="grid gap-2 text-sm">
                          {i18n('sqlCollection.name')}
                          <Input
                            placeholder={i18n('sqlCollection.name')}
                            maxLength={100}
                            value={name}
                            disabled={busy}
                            onChange={(event) => setName(event.target.value)}
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="accent"
                          className="justify-self-end rounded-md font-normal"
                          type="submit"
                          disabled={busy || !name.trim() || !sql.trim()}
                        >
                          {saving ? i18n('common.status.saving') : i18n('sqlCollection.save')}
                        </Button>
                      </form>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>
          </div>
        </Panel>
        <ResizeHandle
          orientation="vertical"
          aria-label={i18n('sqlCollection.resize.label')}
          title={i18n('sqlCollection.resize.instructions')}
        />
        <Panel minSize="25%" className="flex min-h-0 flex-col" style={{ overflow: 'hidden' }}>
          {error && (
            <div
              role="alert"
              className="m-0 max-h-full shrink-0 overflow-auto border-b p-4 text-sm text-danger"
            >
              <SqlQueryError message={error} />
            </div>
          )}
          {result ? (
            <SqlCollectionResults
              key={JSON.stringify([result.datasetId, result.sql])}
              result={result}
              modified={result.sql !== sql.trim()}
              running={running}
            />
          ) : (
            !error && (
              <div role="status" className="grid flex-1 place-items-center text-sm text-muted-foreground">
                {running ? i18n('sqlCollection.running') : i18n('sqlCollection.placeholder')}
              </div>
            )
          )}
        </Panel>
      </Group>
    </section>
  );
}
