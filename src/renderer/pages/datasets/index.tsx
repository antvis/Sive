import { useI18n } from '../../i18n';
import { PlusIcon, SearchIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { WorkspacePage } from '../../components/WorkspacePage';
import { Button } from '../../components/ui/button';
import { DataSourceLogo } from '../../components/DataSourceLogo';
import { Modal } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { SourceActions } from './SourceActions';
import type { DatasetSummary } from '../../types';
import { datasetSourceLabel, errorMessage } from '../../utils';

function formatFileSize(value?: number) {
  if (value === undefined) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function DatasetCard({ dataset, onOpen }: { dataset: DatasetSummary; onOpen: (id: string) => void }) {
  const i18n = useI18n();
  const [action, setAction] = useState<'rename' | 'delete' | null>(null);
  const [name, setName] = useState(dataset.name);
  const [busy, setBusy] = useState(false);
  const renameCancelled = useRef(false);
  const sourceLabel = datasetSourceLabel(dataset.sourceType);
  const { mcp } = dataset;
  const stats =
    dataset.sourceType === 'mcp'
      ? [
          {
            label: i18n('datasets.metrics.connection'),
            value: mcp ? i18n(mcp.proxy ? 'datasets.mcp.proxy' : 'datasets.mcp.direct') : '—',
          },
          {
            label: i18n('datasets.metrics.tools'),
            value: dataset.toolCount?.toLocaleString(i18n.locale) ?? '—',
          },
          { label: i18n('datasets.metrics.protocol'), value: mcp ? (mcp.sse ? 'SSE' : 'HTTP') : '—' },
        ]
      : [
          dataset.localFile
            ? {
                label: i18n('datasets.metrics.dataVolume'),
                value: formatFileSize(dataset.fileSize),
              }
            : { label: i18n('datasets.metrics.tables'), value: String(dataset.tableCount ?? 0) },
          {
            label: i18n('datasets.metrics.rows'),
            value: dataset.rowCount?.toLocaleString(i18n.locale) ?? '—',
          },
          {
            label: i18n('datasets.metrics.columns'),
            value: dataset.columnCount.toLocaleString(i18n.locale),
          },
        ];

  const saveName = async () => {
    if (renameCancelled.current) {
      renameCancelled.current = false;
      return;
    }
    if (action !== 'rename' || busy) return;
    const nextName = name.trim();
    if (!nextName || nextName === dataset.name) {
      setName(dataset.name);
      setAction(null);
      return;
    }
    setBusy(true);
    try {
      await window.workbench.datasetRename(dataset.id, nextName);
      setAction(null);
      toast.success(i18n('datasets.notifications.renamed'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (action !== 'delete' || busy) return;
    setBusy(true);
    try {
      await window.workbench.datasetDelete(dataset.id);
      setAction(null);
      toast.success(i18n('datasets.notifications.deleted'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="group/dataset relative isolate min-w-0 rounded-2xl bg-surface bg-linear-to-b from-accent-soft/35 to-surface to-65% px-5 py-6 shadow-card transition-shadow hover:shadow-card-raised">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]"
      >
        <div className="absolute end-10 top-2 mask-b-from-55% mask-b-to-90% opacity-25 saturate-60 dark:opacity-40">
          <DataSourceLogo type={dataset.sourceType} localFile={dataset.localFile} size={72} />
        </div>
      </div>
      <header className="pe-8">
        {action === 'rename' ? (
          <input
            className="w-full min-w-0 rounded-md bg-page px-2 py-1 text-base font-semibold focus:bg-selected"
            value={name}
            disabled={busy}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void saveName();
              if (e.key === 'Escape') {
                renameCancelled.current = true;
                setName(dataset.name);
                setAction(null);
              }
            }}
            aria-label={i18n('datasets.fields.name')}
          />
        ) : (
          <button
            type="button"
            className="block w-full cursor-pointer truncate text-left text-xl leading-tight font-semibold before:absolute before:inset-0 before:rounded-2xl focus-visible:outline-none focus-visible:before:ring-2 focus-visible:before:ring-focus"
            onClick={() => onOpen(dataset.id)}
          >
            {dataset.name}
          </button>
        )}
        <p className="m-0 mt-2 text-xs text-muted-foreground">
          {sourceLabel}
          {dataset.localFile && (dataset.tableCount ?? 0) > 1
            ? i18n('datasets.tableCountSuffix', [dataset.tableCount])
            : ''}
          {' · '}
          <time dateTime={dataset.updatedAt}>
            {i18n('datasets.updatedAt', [new Date(dataset.updatedAt).toLocaleDateString(i18n.locale)])}
          </time>
        </p>
        <SourceActions
          dataset={dataset}
          disabled={busy || action !== null}
          onRename={() => {
            renameCancelled.current = false;
            setName(dataset.name);
            setAction('rename');
          }}
          onDelete={() => setAction('delete')}
        />
      </header>
      <dl className="m-0 mt-5 grid grid-cols-[1fr_1.4fr_0.8fr] gap-2 border-t border-line pt-5 text-muted-foreground">
        {stats.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs">{label}</dt>
            <dd className="m-0 mt-1 text-lg leading-tight wrap-anywhere tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {dataset.fileUnavailable && (
        <p className="mt-2 mb-0 text-sm text-danger">{i18n('errors.files.unavailable')}</p>
      )}
      <Modal
        open={action === 'delete'}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null);
        }}
        title={i18n('datasets.actions.delete')}
        footer={
          <>
            <Button disabled={busy} onClick={() => setAction(null)}>
              {i18n('common.actions.cancel')}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void remove()}>
              {busy ? i18n('common.status.deleting') : i18n('common.actions.delete')}
            </Button>
          </>
        }
      >
        <p className="m-0 leading-6 text-muted-foreground">
          {i18n('datasets.deleteConfirmation', [dataset.name])}
        </p>
      </Modal>
    </article>
  );
}

export function DatasetsPage({
  datasets,
  onAdd,
  onOpen,
}: {
  datasets: DatasetSummary[];
  onAdd: () => void;
  onOpen: (id: string) => void;
}) {
  const i18n = useI18n();
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(24);
  const footer = useRef<HTMLDivElement>(null);
  const filtered = useMemo(
    () =>
      datasets.filter((dataset) =>
        dataset.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
    [datasets, query],
  );
  const hasMore = visibleCount < filtered.length;

  useEffect(() => {
    const node = footer.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setVisibleCount((count) => count + 24);
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleCount, hasMore, query]);

  return (
    <WorkspacePage
      title={i18n('datasets.title')}
      description={i18n('datasets.addedCount', [datasets.length])}
      action={
        <Button variant="primary" size="lg" onClick={onAdd}>
          <PlusIcon size={16} />
          {i18n('datasets.actions.add')}
        </Button>
      }
    >
      <div className="mt-10 flex items-center justify-between gap-4">
        <div className="relative w-72 min-w-0 max-w-full">
          <SearchIcon
            size={15}
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={i18n('datasets.search.label')}
            placeholder={i18n('datasets.search.placeholder')}
            className="ps-9"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setVisibleCount(24);
            }}
          />
        </div>
        {(query.trim() || hasMore) && (
          <span className="text-xs text-muted-foreground">
            {i18n('datasets.visibleCount', [Math.min(visibleCount, filtered.length), filtered.length])}
          </span>
        )}
      </div>
      <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] items-start gap-4">
        {filtered.slice(0, visibleCount).map((dataset) => (
          <DatasetCard key={dataset.id} dataset={dataset} onOpen={onOpen} />
        ))}
      </div>
      {!filtered.length && (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {datasets.length ? i18n('datasets.empty.search') : i18n('datasets.empty.description')}
        </p>
      )}
      {hasMore && (
        <div ref={footer} className="mt-6 flex justify-center">
          <Button onClick={() => setVisibleCount((count) => count + 24)}>
            {i18n('datasets.actions.showMore')}
          </Button>
        </div>
      )}
    </WorkspacePage>
  );
}
