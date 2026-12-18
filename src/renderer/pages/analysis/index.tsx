import { useI18n } from '../../i18n';
import { PanelRightIcon } from 'lucide-react';
import type { Snippet } from '@shared/api';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Group, Panel, usePanelRef } from 'react-resizable-panels';
import type { AnalysisFrameProps } from '../../components/AppShell';
import { Chat } from '../../components/chat/chat';
import { ToolPreviewContext } from '../../components/chat/tool-preview';
import type { ToolPreviewTab } from '../../components/chat/tool-preview';
import { Button } from '../../components/ui/button';
import { usePanelCollapsePreview } from '../../hooks/usePanelCollapsePreview';
import { usePanelToggleFocus } from '../../hooks/usePanelToggleFocus';
import { ResizeHandle } from '../../components/ui/resize-handle';
import type { DatasetSummary, ModelProfile, Preferences } from '../../types';
import { readWidth, saveWidth } from '../../utils';
import { AnalysisSidePanel, DATASET_PREVIEW_ID } from './AnalysisSidePanel';
import { ActiveModelContext } from './active-model';
import { useAnalysisTabs } from './useAnalysisTabs';

const MIN_ANALYSIS_PANEL_WIDTH = 240;
const DEFAULT_CONVERSATION_WIDTH = 380;
const CONVERSATION_WIDTH_KEY = 'sive.conversation-width';
const PREVIEW_WIDTH_KEY = 'sive.preview-width';

type Props = AnalysisFrameProps & {
  dataset: DatasetSummary;
  datasetIds: string[];
  datasets: DatasetSummary[];
  onDatasetChange: (ids: string[]) => void;
  chatId: string;
  draftId: string;
  conversationId: string | null;
  datasetCollapsed: boolean;
  onDatasetCollapsedChange: (collapsed: boolean) => void;
  snippets: Snippet[];
  onConversationChange: (id: string) => void;
  models: ModelProfile[];
  activeModelId: string;
  preferences: Preferences;
};

export function AnalysisPage({
  dataset,
  datasetIds,
  datasets,
  onDatasetChange,
  titleBar,
  fullscreen,
  onFullscreenChange,
  chatId,
  draftId,
  conversationId,
  datasetCollapsed,
  onDatasetCollapsedChange,
  snippets,
  onConversationChange,
  models,
  activeModelId,
  preferences,
}: Props) {
  const i18n = useI18n();
  const [initialPreviewWidth] = useState(() => readWidth(PREVIEW_WIDTH_KEY, 0) || undefined);
  const [initialConversationWidth] = useState(() =>
    initialPreviewWidth ? undefined : readWidth(CONVERSATION_WIDTH_KEY, DEFAULT_CONVERSATION_WIDTH),
  );
  const preferredPreviewWidth = useRef(initialPreviewWidth);
  const workspace = useRef<HTMLDivElement>(null);
  const conversationPanel = usePanelRef();
  const previewPanel = usePanelRef();
  const previewFullscreenButton = useRef<HTMLButtonElement>(null);
  const focusPreviewAfterOpening = useRef(false);
  const capturingPreviewLayout = useRef(false);
  const rememberToggleFocus = usePanelToggleFocus(workspace, DATASET_PREVIEW_ID, datasetCollapsed);
  const { activeTabId, tabs, selectTab, openDataset, openResult, closeTab } = useAnalysisTabs(chatId);
  const selected = useMemo(() => {
    const byId = new Map(datasets.map((item) => [item.id, item]));
    return datasetIds.map((id) => byId.get(id));
  }, [datasets, datasetIds]);
  const [preview, setPreview] = useState({ draftId, id: selected[0]?.id });
  const available = selected.filter((item) => item && !item.fileUnavailable);
  const previewDataset =
    (draftId === preview.draftId && available.find((item) => item?.id === preview.id)) ||
    available[0] ||
    selected.find((item) => item !== undefined);
  if (preview.draftId !== draftId || preview.id !== previewDataset?.id) {
    setPreview({ draftId, id: previewDataset?.id });
  }

  const restorePreview = useCallback(() => {
    const panel = previewPanel.current;
    if (!panel) return;

    if (preferredPreviewWidth.current) panel.resize(preferredPreviewWidth.current);
    else preferredPreviewWidth.current = panel.getSize().inPixels;

    if (focusPreviewAfterOpening.current) {
      focusPreviewAfterOpening.current = false;
      previewFullscreenButton.current?.focus({ preventScroll: true });
    }
  }, [previewPanel]);

  const changePreviewCollapsed = (collapsed: boolean, restoreFocus = false) => {
    rememberToggleFocus(restoreFocus);
    if (collapsed) focusPreviewAfterOpening.current = false;

    if (
      !workspace.current?.querySelector('[data-draft-slide]') ||
      !document.startViewTransition ||
      document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onDatasetCollapsedChange(collapsed);
      return;
    }

    const transition = document.startViewTransition({
      types: ['preview-toggle'],
      update: () => {
        capturingPreviewLayout.current = !collapsed;
        try {
          flushSync(() => onDatasetCollapsedChange(collapsed));
          if (!collapsed) flushSync(restorePreview);
        } finally {
          capturingPreviewLayout.current = false;
        }
      },
    });
    void transition.ready.catch(() => {});
  };

  const collapsePreview = usePanelCollapsePreview(previewPanel, MIN_ANALYSIS_PANEL_WIDTH, () => {
    changePreviewCollapsed(true);
  });

  useLayoutEffect(() => {
    if (datasetCollapsed || capturingPreviewLayout.current) return;

    const frame = requestAnimationFrame(restorePreview);
    return () => cancelAnimationFrame(frame);
  }, [datasetCollapsed, restorePreview]);

  const persistPreviewWidth = () => {
    requestAnimationFrame(() => {
      const width = previewPanel.current?.getSize().inPixels;
      if (!width) return;

      preferredPreviewWidth.current = width;
      saveWidth(PREVIEW_WIDTH_KEY, width);
    });
  };

  const togglePreview = () => {
    if (datasetCollapsed && !tabs.length) openDataset();
    changePreviewCollapsed(!datasetCollapsed);
  };

  const closePreviewTab = (id: string) => {
    closeTab(id);
    if (tabs.length !== 1 || tabs[0].id !== id) return;
    if (fullscreen) onFullscreenChange(false);
    changePreviewCollapsed(true, true);
  };

  const openSidePanel = () => {
    if (datasetCollapsed) changePreviewCollapsed(false);
  };

  const showResult = (tab: ToolPreviewTab) => {
    openResult(tab);
    openSidePanel();
  };

  const showDataset = () => {
    openDataset();
    openSidePanel();
  };

  const toolbar = !fullscreen && (
    <>
      {titleBar}
      {datasetCollapsed && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={i18n('sidePanel.actions.expand')}
          title={i18n('sidePanel.actions.expand')}
          className="rounded-full text-muted-foreground"
          aria-controls={DATASET_PREVIEW_ID}
          aria-expanded={false}
          aria-keyshortcuts="Meta+Shift+B Control+Shift+B"
          onClick={togglePreview}
        >
          <PanelRightIcon className="size-[16px]" aria-hidden />
        </Button>
      )}
    </>
  );

  return (
    <Group
      orientation="horizontal"
      elementRef={workspace}
      onPointerDownCapture={collapsePreview.onPointerDownCapture}
      onLayoutChanged={(_, { isUserInteraction }) => {
        if (!isUserInteraction || datasetCollapsed || collapsePreview.shouldCollapse()) return;
        persistPreviewWidth();
      }}
    >
      <Panel
        id="conversation"
        panelRef={conversationPanel}
        defaultSize={initialConversationWidth}
        minSize={MIN_ANALYSIS_PANEL_WIDTH}
        style={{ overflow: 'hidden' }}
      >
        <section
          className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl bg-surface motion-safe:transition-opacity motion-safe:duration-150"
          aria-label={i18n('chat.panelLabel')}
          inert={fullscreen}
        >
          <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <ToolPreviewContext value={showResult}>
              <Chat
                key={draftId}
                conversationDatasetId={dataset.id}
                datasetIds={datasetIds}
                datasets={datasets}
                selected={selected}
                onDatasetChange={(ids) => {
                  onDatasetChange(ids);
                  if (datasetIds.length === 1 && ids[0] !== datasetIds[0]) showDataset();
                }}
                onOpenDatasetPreview={() => {
                  setPreview({ draftId, id: datasetIds[0] });
                  if (datasetCollapsed) focusPreviewAfterOpening.current = true;
                  else previewFullscreenButton.current?.focus({ preventScroll: true });
                  showDataset();
                }}
                toolbar={toolbar}
                chatId={chatId}
                conversationId={conversationId}
                visible={!fullscreen}
                snippets={snippets}
                onConversationChange={onConversationChange}
                models={models}
                activeModelId={activeModelId}
                preferences={preferences}
              />
            </ToolPreviewContext>
          </div>
        </section>
      </Panel>
      <ResizeHandle
        aria-label={i18n('sidePanel.resizeLabel')}
        className={datasetCollapsed ? 'w-0' : undefined}
        disabled={datasetCollapsed || fullscreen}
        disableDoubleClick
        elementRef={collapsePreview.separatorRef}
        onDoubleClick={() => {
          conversationPanel.current?.resize(DEFAULT_CONVERSATION_WIDTH);
          persistPreviewWidth();
        }}
      />
      <Panel
        id="analysis-preview-panel"
        panelRef={previewPanel}
        elementRef={collapsePreview.elementRef}
        onResize={collapsePreview.onResize}
        defaultSize={initialPreviewWidth}
        groupResizeBehavior="preserve-pixel-size"
        minSize={datasetCollapsed ? 0 : MIN_ANALYSIS_PANEL_WIDTH}
        maxSize={datasetCollapsed ? 0 : undefined}
        className={
          '[[data-collapse-preview]>&]:blur-[3px] motion-safe:transition-[filter] motion-safe:duration-150'
        }
        style={{ overflow: 'hidden' }}
      >
        <ActiveModelContext value={activeModelId}>
          <AnalysisSidePanel
            dataset={previewDataset}
            selected={selected}
            onPreviewChange={(id) => setPreview({ draftId, id })}
            fullscreen={fullscreen}
            fullscreenButtonRef={previewFullscreenButton}
            collapsed={datasetCollapsed}
            tabs={tabs}
            activeTabId={activeTabId}
            onTabChange={selectTab}
            onTabClose={closePreviewTab}
            onOpenDataset={showDataset}
            onFullscreenChange={onFullscreenChange}
            onToggleCollapsed={togglePreview}
          />
        </ActiveModelContext>
      </Panel>
    </Group>
  );
}
