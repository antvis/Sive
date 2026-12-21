import { useI18n } from '../../i18n';
import type { SnippetContent, SnippetUpdateInput } from '@shared/schema';
import { PencilIcon, PinIcon, ShareIcon, SparklesIcon, Trash2Icon } from 'lucide-react';
import { useContext } from 'react';
import { ChartThemeContext } from '../../theme';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { TemplatePicker } from './TemplatePicker';
import { resolveSnippetTheme, snippetLayouts, type SnippetLayoutId } from './layout-config';
import { useSnippetCard } from './useSnippetCard';
import DefaultTemplate from './templates/default';
import PopTemplate from './templates/pop';
import CircuitTemplate from './templates/circuit';
import { EditorialTemplate } from './templates/editorial';

export type SnippetCardProps = {
  data: SnippetContent;
  templateId?: string;
  themeId?: string | null;
  createdAt?: string;
  saved?: boolean;
  onSave?: () => Promise<void>;
  onOptimize?: () => void;
  onUpdate?: (input: SnippetUpdateInput) => Promise<void>;
  onDelete?: () => void;
  onShare?: () => void;
  mode?: 'view' | 'export';
};

export type SnippetTemplateProps = Pick<SnippetCardProps, 'data' | 'createdAt' | 'mode'> & {
  card: ReturnType<typeof useSnippetCard>;
};

const layoutComponents = {
  default: DefaultTemplate,
  pop: PopTemplate,
  circuit: CircuitTemplate,
  observatory: (props: SnippetTemplateProps) => <EditorialTemplate {...props} layout="observatory" />,
  brief: (props: SnippetTemplateProps) => <EditorialTemplate {...props} layout="brief" />,
} satisfies Record<SnippetLayoutId, typeof DefaultTemplate>;

export function SnippetCard({
  data,
  templateId = 'default',
  themeId = null,
  createdAt,
  saved,
  onSave,
  onOptimize,
  onUpdate,
  onDelete,
  onShare,
  mode = 'view',
}: SnippetCardProps) {
  const i18n = useI18n();
  const appTheme = useContext(ChartThemeContext);
  const layout = snippetLayouts.find(({ id }) => id === templateId) ?? snippetLayouts[0];
  const theme = resolveSnippetTheme(layout, themeId);
  const Template = layoutComponents[layout.id];
  const card = useSnippetCard(data, layout.id, onUpdate, theme);
  const { editing, busy, run, startEditing } = card;
  const showActions =
    mode !== 'export' && !editing && (onSave || onOptimize || onUpdate || onDelete || onShare);
  const saveLabel = saved
    ? i18n('snippet.status.saved')
    : busy
      ? i18n('common.status.saving')
      : i18n('snippet.actions.save');
  return (
    <div
      className={cn(
        'group/snippet relative w-full min-w-0 [--accent:var(--client-accent)]',
        showActions &&
          (onUpdate || onDelete || onShare
            ? '[&>article>header]:pr-36'
            : onOptimize
              ? '[&>article>header]:pr-16'
              : '[&>article>header]:pr-8'),
      )}
    >
      <ChartThemeContext value={theme ?? appTheme}>
        <Template data={data} createdAt={createdAt} mode={mode} card={card} />
      </ChartThemeContext>
      {showActions && (
        <div
          role="group"
          aria-label={i18n('snippet.actions.groupLabel')}
          className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-1 opacity-0 group-focus-within/snippet:pointer-events-auto group-focus-within/snippet:opacity-100 group-hover/snippet:pointer-events-auto group-hover/snippet:opacity-100 has-[[data-state=open]]:pointer-events-auto has-[[data-state=open]]:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 [&_button]:bg-surface [&_button]:text-ink [&_button]:shadow-sm [&_button]:ring-1 [&_button]:ring-ink/10"
        >
          {onUpdate && (
            <>
              <TemplatePicker
                layout={layout}
                theme={theme}
                themeId={theme?.id === themeId ? themeId : null}
                disabled={busy}
                onChange={(input) => void run(() => onUpdate(input))}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={i18n('snippet.actions.edit')}
                title={i18n('snippet.actions.edit')}
                className="text-black/50 dark:text-white/50"
                disabled={busy}
                onClick={startEditing}
              >
                <PencilIcon className="size-[14px]" aria-hidden />
              </Button>
            </>
          )}
          {onShare && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n('snippet.export.title')}
              title={i18n('snippet.export.title')}
              className="text-black/50 dark:text-white/50"
              disabled={busy}
              onClick={onShare}
            >
              <ShareIcon className="size-[14px]" aria-hidden />
            </Button>
          )}
          {onDelete && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n('snippet.actions.delete')}
              title={i18n('snippet.actions.delete')}
              disabled={busy}
              className="text-black/50 dark:text-white/50 hover:text-danger"
              onClick={onDelete}
            >
              <Trash2Icon className="size-[14px]" aria-hidden />
            </Button>
          )}
          {onOptimize && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n('snippet.optimize.title')}
              title={i18n('snippet.optimize.title')}
              disabled={busy}
              onClick={onOptimize}
            >
              <SparklesIcon className="size-[14px]" aria-hidden />
            </Button>
          )}
          {onSave && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={saveLabel}
              title={saveLabel}
              disabled={saved || busy}
              className={saved ? 'text-ink disabled:opacity-100' : 'text-black/50 dark:text-white/50'}
              onClick={() => void run(onSave)}
            >
              <PinIcon className={cn('size-[14px]', saved && 'fill-current')} aria-hidden />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
