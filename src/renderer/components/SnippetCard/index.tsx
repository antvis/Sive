import { useI18n } from '../../i18n';
import type { SnippetContent, SnippetUpdateInput } from '@shared/schema';
import {
  Columns2Icon,
  EllipsisIcon,
  PencilIcon,
  PinIcon,
  RefreshCwIcon,
  Settings2Icon,
  ShareIcon,
  Trash2Icon,
} from 'lucide-react';
import { useContext } from 'react';
import { ChartThemeContext } from '../../theme';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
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
  onUpdate?: (input: SnippetUpdateInput) => Promise<void>;
  actions?: {
    executedAt?: string;
    refresh: () => Promise<void>;
    compare: () => void;
    configure: () => void;
    share: () => void;
    remove: () => void;
  };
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
  onUpdate,
  actions,
  mode = 'view',
}: SnippetCardProps) {
  const i18n = useI18n();
  const appTheme = useContext(ChartThemeContext);
  const layout = snippetLayouts.find(({ id }) => id === templateId) ?? snippetLayouts[0];
  const theme = resolveSnippetTheme(layout, themeId);
  const Template = layoutComponents[layout.id];
  const card = useSnippetCard(data, layout.id, onUpdate, theme);
  const { editing, busy, refreshing, run, startEditing } = card;
  const showActions = mode !== 'export' && !editing && (onSave || actions);
  const status = actions?.executedAt
    ? new Date(actions.executedAt).toLocaleString(i18n.locale)
    : i18n('snippet.snapshot');

  const saveLabel = saved
    ? i18n('snippet.status.saved')
    : busy
      ? i18n('common.status.saving')
      : i18n('snippet.actions.save');
  return (
    <div
      className={cn(
        'group/snippet relative w-full min-w-0 [--accent:var(--client-accent)]',
        showActions && (actions ? '[&>article>header]:pr-28' : '[&>article>header]:pr-8'),
      )}
    >
      <ChartThemeContext value={theme ?? appTheme}>
        <Template data={data} createdAt={createdAt} mode={mode} card={card} />
      </ChartThemeContext>
      {showActions && (
        <div
          role="group"
          aria-label={i18n('snippet.actions.groupLabel')}
          className={cn(
            'absolute top-3 right-3 z-10 flex items-center',
            actions
              ? 'rounded-lg bg-surface text-ink shadow-sm ring-1 ring-ink/10 [&_button]:text-ink/75 [&_button:hover]:text-ink'
              : 'pointer-events-none opacity-0 group-focus-within/snippet:pointer-events-auto group-focus-within/snippet:opacity-100 group-hover/snippet:pointer-events-auto group-hover/snippet:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 [&_button]:bg-surface [&_button]:shadow-sm [&_button]:ring-1 [&_button]:ring-ink/10',
          )}
        >
          {actions && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                aria-label={i18n('snippet.run.refresh')}
                aria-busy={refreshing}
                title={i18n('snippet.run.refresh') + ' · ' + status}
                onClick={() => void run(actions.refresh, 'refresh')}
              >
                <RefreshCwIcon
                  className={cn('size-[15px]', refreshing && 'motion-safe:animate-spin')}
                  aria-hidden
                />
              </Button>
              {onUpdate && (
                <TemplatePicker
                  layout={layout}
                  theme={theme}
                  themeId={theme?.id === themeId ? themeId : null}
                  disabled={busy}
                  onChange={(input) => void run(() => onUpdate(input))}
                />
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={i18n('common.actions.more')}
                    title={i18n('common.actions.more')}
                  >
                    <EllipsisIcon className="size-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-44">
                  <DropdownMenuLabel className="text-xs font-normal tabular-nums text-muted-foreground">
                    {status}
                  </DropdownMenuLabel>
                  {actions.executedAt && (
                    <DropdownMenuItem onSelect={actions.compare}>
                      <Columns2Icon aria-hidden />
                      {i18n('snippet.compare')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={actions.configure}>
                    <Settings2Icon aria-hidden />
                    {i18n(actions.executedAt ? 'snippet.run.edit' : 'snippet.run.setup')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {onUpdate && (
                    <DropdownMenuItem onSelect={startEditing}>
                      <PencilIcon aria-hidden />
                      {i18n('snippet.actions.edit')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={actions.share}>
                    <ShareIcon aria-hidden />
                    {i18n('snippet.export.title')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    className="text-danger focus:text-danger"
                    onSelect={actions.remove}
                  >
                    <Trash2Icon aria-hidden />
                    {i18n('snippet.actions.delete')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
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
