import { useContext, useEffect, useMemo, useState } from 'react';
import { PlayIcon, SaveIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { DatasetSummary, Snippet, SnippetRunResult } from '@shared/api';
import { SQL_MAX_LENGTH } from '@shared/sql-collection';
import { datasetLabel } from '@shared/dataSource';
import { Visualization } from '../../components/Visualization';
import { SqlQueryError } from '../../components/SqlQueryError';
import {
  alignYearProjection,
  plainSnippetText,
  parameterNames,
  type SnippetQuery,
} from '@shared/snippet-run';
import { ChartThemeContext } from '../../theme';
import { resolveSnippetTheme, snippetLayouts } from '../../components/SnippetCard/layout-config';
import { Modal } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { SelectField } from '../../components/ui/select';
import { displayChart } from '../../components/SnippetCard/useSnippetCard';
import { SnippetCard } from '../../components/SnippetCard';
import { QueryResultTabs } from '../analysis/SqlCollectionResults';
import { SqlEditor } from '../analysis/SqlEditor';
import { useI18n } from '../../i18n';
import { errorMessage } from '../../utils';

type Props = { snippet: Snippet; datasets: DatasetSummary[]; onClose: () => void };

export function queryOptions(query: SnippetQuery | undefined, datasets: DatasetSummary[]) {
  const sources = datasets.filter(
    (source) =>
      source.sourceType !== 'mcp' &&
      !source.fileUnavailable &&
      ((query?.datasetIds.length ?? 1) === 1 || source.localFile),
  );
  const names = parameterNames(query?.sql ?? '');
  const runnable =
    !!query &&
    query.datasetIds.length > 0 &&
    query.datasetIds.every((id) => sources.some((source) => source.id === id)) &&
    !!query.sql.trim() &&
    names.every((name) => Object.hasOwn(query.parameters, name) && !!query.parameters[name].trim());
  return { sources, names, runnable };
}

function editableQuery(query: SnippetQuery) {
  return query.datasetIds.length ? query : { ...query, datasetIds: [''] };
}

export function RunDialog({
  snippet,
  datasets,
  onClose,
  initialQuery,
}: Props & { initialQuery?: SnippetQuery }) {
  const i18n = useI18n();
  const [query, setQuery] = useState(() => initialQuery && editableQuery(initialQuery));
  const [editedTitle, setTitle] = useState<string>();
  const [question, setQuestion] = useState(snippet.question);
  const [result, setResult] = useState<SnippetRunResult>();
  const title = editedTitle ?? plainSnippetText(result?.title ?? snippet.title);
  const chart = useMemo(() => {
    const spec = result?.originalChart;
    return spec && typeof spec !== 'string' ? displayChart({ ...spec, title }) : spec;
  }, [result, title]);
  const appTheme = useContext(ChartThemeContext);
  const layout = snippetLayouts.find((item) => item.id === snippet.templateId) ?? snippetLayouts[0];
  const theme = resolveSnippetTheme(layout, snippet.themeId) ?? appTheme;
  const [pending, setPending] = useState<'preview' | 'save'>();
  const busy = !!pending;
  const [error, setError] = useState('');
  useEffect(() => {
    if (initialQuery) return;
    let live = true;
    window.workbench
      .snippetQuery(snippet.id)
      .then((value) => {
        if (live) setQuery(editableQuery(value));
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      });
    return () => {
      live = false;
    };
  }, [snippet.id, initialQuery]);

  const { sources, names, runnable } = queryOptions(query, datasets);
  const ready = runnable && !!title.trim() && !!question.trim();

  const invalidatePreview = () => {
    setResult(undefined);
    setError('');
  };

  const change = (patch: Partial<SnippetQuery>) => {
    if (!query) return;
    setQuery({ ...query, ...patch });
    invalidatePreview();
  };

  const run = async (action: 'preview' | 'save') => {
    if (!query || !ready || busy) return;
    setError('');
    setPending(action);
    try {
      if (action === 'preview') {
        const next = await window.workbench.snippetRun({
          id: snippet.id,
          updatedAt: snippet.updatedAt,
          title: editedTitle ?? snippet.title,
          question,
          query,
          preview: true,
        });
        setResult(next);
      } else if (result?.previewId) {
        await window.workbench.snippetApplyPreview(result.previewId);
        toast.success(i18n('snippet.notifications.updated'));
        onClose();
      }
    } catch (cause) {
      setResult(undefined);
      setError(errorMessage(cause));
    } finally {
      setPending(undefined);
    }
  };
  return (
    <Modal
      open
      title={i18n('snippet.run.setup')}
      onOpenChange={(open) => !open && !busy && onClose()}
      className="flex w-[960px] flex-col overflow-hidden"
      footer={
        <div className="flex items-center gap-2">
          <Button size="lg" disabled={busy || !ready} onClick={() => void run('preview')}>
            <PlayIcon size={16} aria-hidden />
            {i18n(pending === 'preview' ? 'sqlCollection.running' : 'snippet.run.preview')}
          </Button>
          <Button
            variant="neutral"
            size="lg"
            disabled={busy || !ready || !result?.previewId}
            onClick={() => void run('save')}
          >
            <SaveIcon size={16} aria-hidden />
            {i18n(pending === 'save' ? 'common.status.saving' : 'snippet.run.apply')}
          </Button>
        </div>
      }
    >
      {query && (
        <div className="grid min-h-0 gap-4 overflow-y-auto md:grid-cols-[minmax(280px,2fr)_minmax(360px,3fr)]">
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 text-sm md:pr-2 [&>*]:shrink-0">
            <label className="grid gap-1.5">
              {i18n('common.fields.title')}
              <Input
                maxLength={4000}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  invalidatePreview();
                }}
              />
            </label>
            <label className="grid gap-1.5">
              {i18n('snippet.run.question')}
              <Textarea
                className="field-sizing-fixed min-h-16"
                maxLength={16000}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  invalidatePreview();
                }}
              />
            </label>
            {query.datasetIds.map((id, index) => {
              const label = i18n('snippet.run.source', [
                query.datasetIds.length > 1 ? datasetLabel(index) : '',
              ]);
              return (
                <div key={index} className="grid gap-1.5">
                  {label}
                  <SelectField
                    aria-label={label}
                    className="w-full border"
                    disabled={busy}
                    value={id}
                    options={[
                      ...(!sources.some((source) => source.id === id)
                        ? [{ value: id, label: i18n('snippet.run.sourceUnavailable') }]
                        : []),
                      ...sources.map((source) => ({ value: source.id, label: source.name })),
                    ]}
                    onChange={(next) =>
                      change({
                        datasetIds: query.datasetIds.map((key, i) => (index === i ? next : key)),
                        sql:
                          query.datasetIds.length === 1
                            ? alignYearProjection(
                                query.sql,
                                sources.find((source) => source.id === id)?.name,
                                sources.find((source) => source.id === next)?.name,
                              )
                            : query.sql,
                      })
                    }
                  />
                </div>
              );
            })}
            <div className="flex grow flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <span>SQL</span>
                <span className="text-xs text-muted-foreground">{i18n('snippet.run.parameters')}</span>
              </div>
              <div className="min-h-44 flex-1 overflow-hidden rounded-md border">
                <SqlEditor
                  aria-label={i18n('sqlCollection.editor')}
                  value={query.sql}
                  maxLength={SQL_MAX_LENGTH}
                  onChange={(event) => change({ sql: event.target.value })}
                />
              </div>
            </div>
          </fieldset>
          <div className="flex min-h-[min(56vh,520px)] min-w-0 flex-col overflow-hidden rounded-lg border">
            {error ? (
              <div role="alert" className="overflow-auto p-4 text-sm text-danger">
                <SqlQueryError message={error} />
              </div>
            ) : result ? (
              <ChartThemeContext value={theme}>
                <QueryResultTabs key={result.executedAt} result={result} running={busy} defaultView="chart">
                  {chart ? (
                    <div className="min-h-0 flex-1 p-3" role="img" aria-label={title}>
                      <Visualization spec={chart} height="auto" />
                    </div>
                  ) : (
                    <p role="status" className="p-6 text-center text-sm text-muted-foreground">
                      {i18n(result.data.length ? 'snippet.run.unmatched' : 'sqlCollection.empty')}
                    </p>
                  )}
                </QueryResultTabs>
              </ChartThemeContext>
            ) : (
              <div className="grid flex-1 place-items-center p-4 text-sm text-muted-foreground">
                {i18n(busy ? 'sqlCollection.running' : 'sqlCollection.placeholder')}
              </div>
            )}
          </div>
          {names.length > 0 && (
            <fieldset disabled={busy} className="grid min-w-0 gap-3 text-sm md:col-span-2 md:grid-cols-3">
              {names.map((key) => (
                <label key={key} className="grid gap-1 break-all">
                  {key}
                  <Input
                    maxLength={512}
                    value={Object.hasOwn(query.parameters, key) ? query.parameters[key] : ''}
                    onChange={(event) =>
                      change({ parameters: { ...query.parameters, [key]: event.target.value } })
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
        </div>
      )}
      {!query && error && (
        <p role="alert" className="mt-2 max-h-24 overflow-auto text-sm break-words text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}

export function CompareDialog({ snippet, datasets, onClose }: Props) {
  const i18n = useI18n();
  if (!snippet.trace?.execution) return null;
  const { previous, executedAt, query } = snippet.trace.execution;
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={i18n('snippet.compare')}
      className="w-[1160px]"
    >
      <div className="grid gap-6 md:grid-cols-2 md:[&_.line-clamp-3]:min-h-[3lh]">
        {[
          { ...snippet, ...previous },
          { ...snippet, at: executedAt, query },
        ].map((entry, i) => (
          <section key={i} className="min-w-0">
            <h3 className="mb-1 text-sm font-medium">
              {i18n(i ? 'snippet.current' : 'snippet.previous')} ·{' '}
              {new Date(entry.at).toLocaleString(i18n.locale)}
            </h3>
            <details className="mb-5 text-xs text-muted-foreground">
              <summary className="cursor-pointer break-words">
                SQL ·{' '}
                {entry.trace?.start.datasetName ||
                  entry.query?.datasetIds
                    .map(
                      (id) =>
                        datasets.find((source) => source.id === id)?.name ??
                        i18n('snippet.run.sourceUnavailable'),
                    )
                    .join(', ')}
              </summary>
              <p className="my-2 break-words">{entry.question}</p>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap">{entry.query?.sql}</pre>
              {Object.entries(entry.query?.parameters ?? {}).map(([key, value]) => (
                <div key={key} className="break-words">
                  {key}: {value}
                </div>
              ))}
            </details>
            <SnippetCard
              data={entry}
              createdAt={entry.at}
              templateId={snippet.templateId}
              themeId={snippet.themeId}
            />
          </section>
        ))}
      </div>
    </Modal>
  );
}
