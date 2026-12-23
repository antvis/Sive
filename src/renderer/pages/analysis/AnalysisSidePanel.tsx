import { useI18n } from '../../i18n';
import { datasetLabel } from '@shared/dataSource';
import { Tabs, TabsContent } from '../../components/ui/tabs';
import clsx from 'clsx';
import {
  ChartNoAxesCombinedIcon,
  ChevronDownIcon,
  Maximize2Icon,
  Minimize2Icon,
  PanelRightIcon,
  Table2Icon,
} from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { DataSourceLogo } from '../../components/DataSourceLogo';
import { AnalyzeTool } from '../../components/chat/tools/analyze';
import { Button } from '../../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { PanelTabList } from '../../components/ui/panel-tabs';
import type { DatasetSummary } from '../../types';
import { DatasetPanel } from './DatasetPanel';
import type { AnalysisTab } from './useAnalysisTabs';

export const DATASET_PREVIEW_ID = 'dataset';

type Props = {
  dataset: DatasetSummary | undefined;
  selected: (DatasetSummary | undefined)[];
  onPreviewChange: (id: string) => void;
  fullscreen: boolean;
  fullscreenButtonRef: RefObject<HTMLButtonElement | null>;
  collapsed: boolean;
  tabs: readonly AnalysisTab[];
  activeTabId: string;
  onTabChange: (id: string) => void;
  onTabClose: (id: string) => void;
  onOpenDataset: () => void;
  onFullscreenChange: (fullscreen: boolean) => void;
  onToggleCollapsed: () => void;
};

export function AnalysisSidePanel({
  dataset,
  selected,
  onPreviewChange,
  fullscreen,
  fullscreenButtonRef,
  collapsed,
  tabs,
  activeTabId,
  onTabChange,
  onTabClose,
  onOpenDataset,
  onFullscreenChange,
  onToggleCollapsed,
}: Props) {
  const i18n = useI18n();
  const visible = !collapsed || fullscreen;
  const datasetTab = tabs.find((tab) => tab.kind === 'dataset');
  const historical = dataset && !selected.includes(dataset);
  const previews = historical ? [...selected, dataset] : selected;
  const datasetName = dataset?.name ?? i18n('errors.dataset.notFound');

  const previewLabel = (index: number) => {
    if (index === selected.length) return i18n('sidePanel.historicalSource');
    return selected.length > 1 ? datasetLabel(index) : '';
  };

  const FullscreenIcon = fullscreen ? Minimize2Icon : Maximize2Icon;
  const fullscreenLabel = fullscreen
    ? i18n('sidePanel.actions.exitFullscreen')
    : i18n('sidePanel.actions.enterFullscreen');
  const card = useRef<HTMLElement>(null);
  const previousBounds = useRef<DOMRect | null>(null);

  useLayoutEffect(() => {
    const element = card.current;
    const from = previousBounds.current;
    previousBounds.current = null;
    if (!element || !from) return;

    const to = element.getBoundingClientRect();
    const animation = element.animate(
      [
        {
          width: `${from.width}px`,
          height: `${from.height}px`,
          transform: `translate(${from.right - to.right}px, ${from.top - to.top}px)`,
        },
        { width: '100%', height: '100%', transform: 'translate(0px, 0px)' },
      ],
      { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return () => animation.cancel();
  }, [fullscreen]);

  const toggleFullscreen = () => {
    previousBounds.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? null
      : (card.current?.getBoundingClientRect() ?? null);
    onFullscreenChange(!fullscreen);
  };

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat) return;

    if (fullscreen && event.key === 'Escape') {
      event.preventDefault();
      toggleFullscreen();
    } else if (
      !fullscreen &&
      (event.metaKey || event.ctrlKey) &&
      event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'b'
    ) {
      event.preventDefault();
      onToggleCollapsed();
    }
  });

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);

  const switchPreview = previews.length > 1 && datasetTab && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className="hover:bg-ink/5"
          aria-label={i18n('sidePanel.actions.switchPreview')}
          title={i18n('sidePanel.actions.switchPreview')}
        >
          <ChevronDownIcon className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-max max-w-72">
        <DropdownMenuRadioGroup
          value={dataset?.id}
          onValueChange={(id) => {
            onPreviewChange(id);
            onTabChange(datasetTab.id);
          }}
        >
          {previews.map((item, index) => (
            <DropdownMenuRadioItem
              key={item?.id ?? index}
              value={item?.id ?? ''}
              disabled={!item || item.fileUnavailable}
            >
              {previewLabel(index) && (
                <span className="text-xs text-muted-foreground">{previewLabel(index)}</span>
              )}
              {item && <DataSourceLogo type={item.sourceType} localFile={item.localFile} size={14} />}
              <span className="truncate" title={item?.name}>
                {item?.name ?? i18n('errors.dataset.notFound')}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Tabs asChild value={activeTabId} onValueChange={onTabChange}>
      <section
        ref={card}
        id={DATASET_PREVIEW_ID}
        className={clsx(
          'flex h-full min-h-0 w-full min-w-0 flex-col justify-self-end overflow-clip rounded-2xl bg-surface motion-safe:transition-opacity motion-safe:duration-150',
          !visible && 'opacity-0',
          fullscreen ? 'fixed inset-y-0 right-0 z-40 rounded-none!' : 'relative z-10',
        )}
        role={fullscreen ? 'dialog' : undefined}
        aria-modal={fullscreen || undefined}
        aria-label={i18n('sidePanel.regionLabel')}
        inert={!visible}
      >
        <div
          className={clsx(
            'flex h-(--workspace-titlebar-height) shrink-0 items-center gap-1 pe-2 [-webkit-app-region:drag]',
            fullscreen ? 'ps-(--window-titlebar-padding)' : 'ps-2',
          )}
        >
          <PanelTabList
            label={i18n('sidePanel.tabs.label')}
            tabs={tabs.map((tab) =>
              tab.kind === 'dataset'
                ? {
                    id: tab.id,
                    title: dataset
                      ? `${previewLabel(previews.indexOf(dataset))} ${datasetName}`.trim()
                      : datasetName,
                    icon: dataset && (
                      <DataSourceLogo type={dataset.sourceType} localFile={dataset.localFile} size={14} />
                    ),
                    action: switchPreview,
                  }
                : { ...tab, icon: <ChartNoAxesCombinedIcon size={14} className="shrink-0" aria-hidden /> },
            )}
            activeTabId={activeTabId}
            visible={visible}
            className="flex-1"
            onClose={onTabClose}
          />
          {dataset && !datasetTab && !!tabs.length && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n('sidePanel.actions.openDataPreview')}
              title={i18n('sidePanel.actions.openDataPreview')}
              className="text-muted-foreground"
              onClick={onOpenDataset}
            >
              <Table2Icon className="size-[14px]" aria-hidden />
            </Button>
          )}
          <Button
            ref={fullscreenButtonRef}
            variant="ghost"
            size="icon-sm"
            aria-label={fullscreenLabel}
            title={fullscreen ? `${fullscreenLabel}（Esc）` : fullscreenLabel}
            className="text-muted-foreground"
            aria-pressed={fullscreen}
            onClick={toggleFullscreen}
          >
            <FullscreenIcon className="size-[14px]" aria-hidden />
          </Button>
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n('sidePanel.actions.collapse')}
              title={i18n('sidePanel.actions.collapse')}
              className="text-muted-foreground"
              aria-controls={DATASET_PREVIEW_ID}
              aria-expanded
              aria-keyshortcuts="Meta+Shift+B Control+Shift+B"
              onClick={onToggleCollapsed}
            >
              <PanelRightIcon className="size-[16px]" aria-hidden />
            </Button>
          )}
        </div>
        {!tabs.length && visible && (
          <p className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground">
            {i18n('sidePanel.empty')}
          </p>
        )}
        {tabs.map((tab) => (
          <TabsContent
            key={tab.id}
            value={tab.id}
            forceMount
            className={clsx(
              'min-h-0 flex-1 data-[state=inactive]:hidden',
              tab.kind === 'dataset'
                ? 'overflow-hidden'
                : 'overflow-auto p-4 text-sm text-foreground [&_code]:font-chat-mono [&_pre]:font-chat-mono',
            )}
          >
            {tab.kind === 'result' ? (
              <AnalyzeTool call={tab.call} sidePanel />
            ) : dataset ? (
              previews.map(
                (item) =>
                  item && (
                    <DatasetPanel
                      key={item.id}
                      dataset={item}
                      active={item.id === dataset.id}
                      visible={visible && tab.id === activeTabId}
                    />
                  ),
              )
            ) : (
              <div role="alert" className="grid h-full place-items-center p-6 text-center text-danger">
                {i18n('errors.dataset.notFound')}
              </div>
            )}
          </TabsContent>
        ))}
      </section>
    </Tabs>
  );
}
