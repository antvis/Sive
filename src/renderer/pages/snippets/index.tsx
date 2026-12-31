import { useI18n } from '../../i18n';
import { LightbulbIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { SnippetQuery } from '@shared/snippet-run';
import type { Snippet } from '@shared/schema';
import type { DatasetSummary } from '@shared/api';
import { RunDialog, CompareDialog, queryOptions } from './RunDialog';
import { SnippetCard } from '../../components/SnippetCard';
import { SqlQueryError } from '../../components/SqlQueryError';
import { ShareDialog } from '../../components/SnippetCard/ShareDialog';
import { WorkspacePage } from '../../components/WorkspacePage';
import { Button } from '../../components/ui/button';
import { AlertDialog } from '../../components/ui/dialog';
import { cn } from '../../lib/utils';
import { errorMessage } from '../../utils';

type SnippetDialog =
  | { type: 'run'; snippet: Snippet; initialQuery?: SnippetQuery }
  | { type: 'share' | 'compare' | 'delete'; snippet: Snippet };

export function SnippetsPage({ snippets, datasets }: { snippets: Snippet[]; datasets: DatasetSummary[] }) {
  const i18n = useI18n();
  const [dialog, setDialog] = useState<SnippetDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [columnCount, setColumnCount] = useState(() =>
    window.matchMedia('(min-width: 1280px)').matches ? 2 : 1,
  );
  const visibleColumns = Math.min(columnCount, snippets.length);

  const closeDialog = () => setDialog(null);

  const refresh = async (snippet: Snippet) => {
    try {
      const query = snippet.trace?.execution?.query ?? (await window.workbench.snippetQuery(snippet.id));
      if (!queryOptions(query, datasets).runnable || !snippet.question.trim() || !snippet.title.trim()) {
        setDialog({ type: 'run', snippet, initialQuery: query });
        toast.info(i18n('snippet.run.incomplete'));
        return;
      }
      await window.workbench.snippetRun({
        id: snippet.id,
        title: snippet.title,
        question: snippet.question,
        updatedAt: snippet.updatedAt,
        query,
        preview: false,
      });
      toast.success(i18n('snippet.notifications.updated'));
    } catch (cause) {
      toast.error(<SqlQueryError message={errorMessage(cause)} />);
    }
  };

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');

    const update = () => setColumnCount(media.matches ? 2 : 1);

    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const remove = async () => {
    if (dialog?.type !== 'delete' || busy) return;
    setBusy(true);
    try {
      await window.workbench.snippetRemove(dialog.snippet.id);
      closeDialog();
      toast.success(i18n('snippet.notifications.deleted'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspacePage
      title={i18n('snippets.title')}
      description={
        <>
          <span className="tabular-nums">{snippets.length}</span> {i18n('snippets.savedCountSuffix')}
        </>
      }
    >
      {!snippets.length ? (
        <div className="mt-10 grid justify-items-center rounded-2xl bg-page px-6 py-14 text-center">
          <div className="grid size-12 place-items-center rounded-xl bg-workspace-control text-ink">
            <LightbulbIcon size={23} aria-hidden />
          </div>
          <h2 className="mt-4 mb-2 text-base font-medium">{i18n('snippets.empty.title')}</h2>
          <p className="m-0 text-muted-foreground">{i18n('snippets.empty.description')}</p>
        </div>
      ) : (
        <div
          className={cn(
            'mt-10 grid grid-cols-1 items-start gap-6 **:scrollbar-none',
            visibleColumns > 1 && 'grid-cols-2',
            snippets.length === 1 && 'max-w-[880px]',
          )}
        >
          {Array.from({ length: visibleColumns }, (_, column) => (
            <div key={column} className="flex min-w-0 flex-col gap-7">
              {snippets.map((snippet, index) =>
                index % visibleColumns === column ? (
                  <SnippetCard
                    key={snippet.id}
                    data={snippet}
                    templateId={snippet.templateId}
                    themeId={snippet.themeId}
                    createdAt={snippet.trace?.execution?.executedAt ?? snippet.createdAt}
                    onUpdate={async (input) => {
                      await window.workbench.snippetUpdate(snippet.id, input);
                      toast.success(i18n('snippet.notifications.updated'));
                    }}
                    actions={{
                      executedAt: snippet.trace?.execution?.executedAt,
                      refresh: () => refresh(snippet),
                      configure: () => setDialog({ type: 'run', snippet }),
                      compare: () => setDialog({ type: 'compare', snippet }),
                      remove: () => setDialog({ type: 'delete', snippet }),
                      share: () => setDialog({ type: 'share', snippet }),
                    }}
                  />
                ) : null,
              )}
            </div>
          ))}
        </div>
      )}

      {dialog?.type === 'share' && <ShareDialog snippet={dialog.snippet} onClose={closeDialog} />}
      {dialog?.type === 'run' && (
        <RunDialog
          snippet={dialog.snippet}
          initialQuery={dialog.initialQuery}
          datasets={datasets}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'compare' && (
        <CompareDialog snippet={dialog.snippet} datasets={datasets} onClose={closeDialog} />
      )}

      <AlertDialog
        open={dialog?.type === 'delete'}
        onOpenChange={(open) => !busy && !open && closeDialog()}
        title={i18n('snippet.actions.delete')}
        description={i18n('snippet.deleteConfirmation')}
        cancel={<Button disabled={busy}>{i18n('common.actions.cancel')}</Button>}
      >
        <Button variant="danger" disabled={busy} onClick={() => void remove()}>
          {busy ? i18n('common.status.deleting') : i18n('common.actions.delete')}
        </Button>
      </AlertDialog>
    </WorkspacePage>
  );
}
