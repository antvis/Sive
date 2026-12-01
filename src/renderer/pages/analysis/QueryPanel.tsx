import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  EllipsisIcon,
  FileCode2Icon,
  LoaderCircleIcon,
  PlayIcon,
  SaveIcon,
  SparklesIcon,
  Trash2Icon,
} from 'lucide-react';
import { QUERY_MAX_ROWS } from '@shared/query';
import type { QueryResult, SavedQuery } from '@shared/query';
import type { DatasetDetail } from '../../types';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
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
import { QueryResults } from './QueryResults';
import { errorMessage } from '../../utils';

export type QueryDraft = { sql: string };

type QueryOperation = 'run' | 'generate' | 'save' | 'delete';

const toolbarButtonClassName =
  'rounded-md font-normal enabled:hover:bg-workspace-control enabled:hover:text-ink';

export function QueryPanel({
  detail,
  table,
  draft,
  canGenerateSQL,
}: {
  detail: DatasetDetail;
  table: string;
  draft?: QueryDraft;
  canGenerateSQL: boolean;
}) {
  const i18n = useI18n();

  const identifier = (name: string) => `"${name.replace(/"/g, '""')}"`;
  const tableName =
    detail.sourceType === 'supabase' ? table.split('.').map(identifier).join('.') : identifier(table);
  const defaultSQL = `SELECT * FROM ${tableName} LIMIT 100;`;
  const [sql, setSQL] = useState(draft?.sql ?? defaultSQL);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [queries, setQueries] = useState<SavedQuery[]>([]);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState('');
  const [operation, setOperation] = useState<QueryOperation | null>(null);
  const [prompt, setPrompt] = useState('');
  const [activeAction, setActiveAction] = useState<'save' | 'generate' | null>(null);
  const pending = useRef(false);
  const revision = useRef(0);
  const busy = operation !== null;
  const running = operation === 'run';
  const saving = operation === 'save';
  const generating = operation === 'generate';
  const savedQuery = queries.find((query) => query.id === selected);
  const hasUnsavedChanges = !!savedQuery && savedQuery.sql.trim() !== sql.trim();
  const dialect =
    detail.sourceType === 'supabase'
      ? 'PostgreSQL'
      : detail.sourceType === 'clickhouse'
        ? 'ClickHouse'
        : 'DuckDB';

  useEffect(() => {
    let live = true;
    window.workbench
      .queryList(detail.id)
      .then((items) => {
        if (live) setQueries(items);
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      });
    return () => {
      live = false;
    };
  }, [detail.id]);

  const replaceDraft = useCallback((next: QueryDraft & Partial<Pick<SavedQuery, 'id' | 'name'>>) => {
    revision.current += 1;
    setSQL(next.sql);
    setSelected(next.id ?? '');
    setName(next.name ?? '');
    setResult(null);
    setError('');
    setActiveAction(null);
  }, []);

  useEffect(() => {
    if (draft) replaceDraft(draft);
  }, [draft, replaceDraft]);

  const beginOperation = (next: QueryOperation) => {
    // State updates are deferred; the ref also blocks repeated calls before a render.
    if (pending.current) return null;
    pending.current = true;
    setOperation(next);
    return revision.current;
  };

  const endOperation = () => {
    pending.current = false;
    setOperation(null);
  };

  const run = async () => {
    if (!sql.trim()) return;
    const version = beginOperation('run');
    if (version === null) return;
    setError('');
    try {
      const next = await window.workbench.queryExecute({ datasetId: detail.id, sql });
      if (version === revision.current) setResult(next);
    } catch (cause) {
      if (version === revision.current) setError(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const generate = async () => {
    if (!canGenerateSQL || !prompt.trim()) return;
    const version = beginOperation('generate');
    if (version === null) return;
    setError('');
    try {
      const generated = await window.workbench.queryGenerate({ datasetId: detail.id, prompt, table });
      if (version !== revision.current) return;
      replaceDraft({ sql: generated });
      toast.success(i18n('query.generatedNotice'));
    } catch (cause) {
      if (version === revision.current) setError(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const save = async () => {
    if (!name.trim() || !sql.trim()) return;
    const version = beginOperation('save');
    if (version === null) return;
    try {
      const saved = await window.workbench.querySave({
        datasetId: detail.id,
        id: selected || undefined,
        name,
        sql,
      });
      setQueries((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
      if (version !== revision.current) return;
      setSelected(saved.id);
      setActiveAction(null);
      toast.success(i18n('query.savedNotice'));
    } catch (cause) {
      if (version === revision.current) toast.error(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  const remove = async () => {
    if (!selected) return;
    const version = beginOperation('delete');
    if (version === null) return;
    try {
      await window.workbench.queryDelete(detail.id, selected);
      setQueries((items) => items.filter((item) => item.id !== selected));
      if (version !== revision.current) return;
      setSelected('');
      toast.success(i18n('query.deletedNotice'));
    } catch (cause) {
      if (version === revision.current) toast.error(errorMessage(cause));
    } finally {
      endOperation();
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-auto" aria-label={i18n('query.label')}>
      <div className="@container shrink-0 border-b p-3">
        <div className="overflow-hidden rounded-lg border bg-surface">
          <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-page/60 px-3 py-1.5">
            <div className="flex min-w-0 max-w-full items-center gap-1.5">
              <FileCode2Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
              {queries.length > 0 ? (
                <SelectField
                  aria-label={i18n('query.saved')}
                  value={selected || '__new__'}
                  disabled={busy}
                  className="h-7 w-40 min-w-0 border-transparent bg-transparent px-1.5 font-normal max-sm:w-40"
                  options={[
                    { value: '__new__', label: i18n('query.new') },
                    ...queries.map((item) => ({ value: item.id, label: item.name })),
                  ]}
                  onChange={(value) => {
                    const item = queries.find((query) => query.id === value);
                    replaceDraft(item ?? { sql: defaultSQL });
                  }}
                />
              ) : (
                <span className="text-sm">{i18n('query.new')}</span>
              )}
              {hasUnsavedChanges && (
                <span className="shrink-0 text-xs text-muted-foreground">{i18n('query.unsaved')}</span>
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
                      {i18n('query.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <span className="ml-auto text-xs text-muted-foreground">
              {i18n('query.limits', [dialect, QUERY_MAX_ROWS])}
            </span>
          </div>
          <Textarea
            aria-label={i18n('query.editor')}
            value={sql}
            spellCheck={false}
            disabled={busy}
            maxLength={50000}
            onChange={(event) => setSQL(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                void run();
              }
            }}
            className="h-36 min-h-28 resize-y rounded-none border-0 bg-surface px-4 py-3 font-mono text-sm leading-6 focus-visible:ring-inset"
          />
          <div className="flex flex-wrap items-center gap-2 border-t bg-page/40 p-2">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="rounded-md bg-accent font-normal text-accent-foreground enabled:hover:bg-accent/90"
                disabled={busy || !sql.trim()}
                onClick={() => void run()}
                title={window.workbench.isMacOS ? '⌘ Enter' : 'Ctrl+Enter'}
              >
                {running ? (
                  <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
                ) : (
                  <PlayIcon aria-hidden="true" />
                )}
                {running ? i18n('query.running') : i18n('query.run')}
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
                    title={canGenerateSQL ? i18n('query.generateHint') : i18n('query.modelRequired')}
                  >
                    {generating ? (
                      <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
                    ) : (
                      <SparklesIcon aria-hidden="true" />
                    )}
                    {i18n(generating ? 'query.generating' : 'query.generate')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" align="end" className="w-80" aria-label={i18n('query.generate')}>
                  <div className="grid gap-3">
                    <label className="grid gap-2 text-sm">
                      {i18n('query.generatePrompt')}
                      <Textarea
                        placeholder={i18n('query.generatePlaceholder')}
                        value={prompt}
                        maxLength={4000}
                        disabled={busy}
                        onChange={(event) => setPrompt(event.target.value)}
                        className="min-h-24"
                      />
                    </label>
                    <p className="m-0 text-xs text-muted-foreground" role="status">
                      {i18n(generating ? 'query.generating' : 'query.generateHint')}
                    </p>
                    <Button
                      size="sm"
                      className="justify-self-end rounded-md bg-accent font-normal text-accent-foreground enabled:hover:bg-accent/90"
                      disabled={!canGenerateSQL || !prompt.trim() || busy}
                      onClick={() => void generate()}
                    >
                      {i18n(generating ? 'query.generating' : 'query.generate')}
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
                    {saving ? i18n('common.status.saving') : i18n('query.save')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" align="end" className="w-72" aria-label={i18n('query.save')}>
                  <form
                    className="grid gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save();
                    }}
                  >
                    <label className="grid gap-2 text-sm">
                      {i18n('query.name')}
                      <Input
                        placeholder={i18n('query.name')}
                        maxLength={100}
                        value={name}
                        disabled={busy}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </label>
                    <Button
                      size="sm"
                      className="justify-self-end rounded-md bg-accent font-normal text-accent-foreground enabled:hover:bg-accent/90"
                      type="submit"
                      disabled={busy || !name.trim() || !sql.trim()}
                    >
                      {saving ? i18n('common.status.saving') : i18n('query.save')}
                    </Button>
                  </form>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="m-0 border-b p-4 text-sm text-danger">
          {error}
        </p>
      )}
      {result ? (
        <QueryResults
          key={JSON.stringify([result.datasetId, result.sql])}
          result={result}
          modified={result.sql !== sql.trim()}
          running={running}
        />
      ) : (
        !error && (
          <div role="status" className="grid flex-1 place-items-center text-sm text-muted-foreground">
            {running ? i18n('query.running') : i18n('query.placeholder')}
          </div>
        )
      )}
    </section>
  );
}
