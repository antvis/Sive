import { DEFAULT_PREFERENCES } from '@shared/api';
import { generateId } from 'ai';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { AppShell } from './components/AppShell';
import { Button } from './components/ui/button';
import { UpdateNotification } from './components/UpdateNotification';
import type { AppPage } from './components/WorkspaceSidebar';
import { usePinnedConversations } from './hooks/usePinnedConversations';
import { useWorkspace } from './hooks/useWorkspace';
import { useI18n } from './i18n';
import { AnalysisPage } from './pages/analysis';
import { DatasetsPage } from './pages/datasets';
import { McpImportDialog } from './pages/datasets/datasetDialogs';
import { SettingsWindow } from './pages/settings';
import { SnippetsPage } from './pages/snippets';
import { WelcomePage } from './pages/WelcomePage';
import { ChartThemeContext } from './theme';
import type { Conversation, DatasetSummary, WorkspaceState } from './types';

const EMPTY_DATASETS: DatasetSummary[] = [];
const RECENT_CONVERSATION_LIMIT = 5;

type AnalysisSelection = {
  datasetId: string;
  chatId: string;
  draftId: string;
  saved: boolean;
};

const analysisSelection = (datasetId: string, conversationId?: string): AnalysisSelection => {
  const chatId = conversationId ?? generateId();
  const saved = conversationId !== undefined;
  return { datasetId, chatId, draftId: chatId, saved };
};

export default function App() {
  const i18n = useI18n();
  const settingsWindow = window.location.hash === '#settings';
  const { state, error, refresh } = useWorkspace();
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  const { mode: preferredMode, fontSize } = state?.preferences.theme ?? DEFAULT_PREFERENCES.theme;
  const isDark = preferredMode === 'system' ? systemDark : preferredMode === 'dark';
  const theme = useMemo(() => ({ mode: isDark ? 'dark' : 'light', fontSize }) as const, [isDark, fontSize]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme.mode;
    root.style.fontSize = `${theme.fontSize}px`;
  }, [theme]);

  useLayoutEffect(() => {
    document.documentElement.lang = i18n.locale;
    document.title = settingsWindow ? i18n('settings.title') : 'Sive';
  }, [i18n, i18n.locale, settingsWindow]);

  const fallback =
    !state &&
    (error ? (
      <div className="grid h-full place-content-center justify-items-center gap-4">
        <p className="m-0 text-danger">{error}</p>
        <Button onClick={() => void refresh()}>{i18n('common.actions.reload')}</Button>
      </div>
    ) : (
      <div className="grid h-full place-items-center text-muted-foreground">{i18n('workspace.loading')}</div>
    ));

  return (
    <>
      <ChartThemeContext value={theme.mode}>
        {settingsWindow ? (
          <SettingsWindow state={state} fallback={fallback} />
        ) : (
          <Workspace state={state} fallback={fallback} />
        )}
        <Toaster
          containerAriaLabel={i18n('notifications.regionLabel')}
          theme={theme.mode}
          position="bottom-right"
          visibleToasts={1}
          toastOptions={{
            closeButtonAriaLabel: i18n('notifications.actions.close'),
            className:
              'w-max! max-w-[calc(100vw-32px)]! min-h-[unset]! rounded-xl! border! border-line! bg-surface! px-[12px]! py-[8px]! text-sm! text-ink! shadow-overlay!',
            classNames: {
              error: '[&_[data-icon]]:text-amber-600 dark:[&_[data-icon]]:text-amber-400',
            },
          }}
        />
        <UpdateNotification />
      </ChartThemeContext>
    </>
  );
}

function Workspace({ state, fallback }: { state: WorkspaceState | null; fallback: ReactNode }) {
  const { pins, togglePin, removePin } = usePinnedConversations(state);
  const [page, setPage] = useState<AppPage>('welcome');
  const [analysis, setAnalysis] = useState<AnalysisSelection | null>(null);
  const [datasetCollapsed, setDatasetCollapsed] = useState(false);
  const analysisDatasetId = analysis?.datasetId ?? null;
  const activeConversationId = analysis?.saved ? analysis.chatId : null;
  const datasets = state?.datasets ?? EMPTY_DATASETS;
  const analysisDataset = datasets.find((dataset) => dataset.id === analysisDatasetId);
  const conversations = state?.conversations;
  const datasetCount = datasets.length;
  const [pendingDataset, setPendingDataset] = useState<string | null>(null);
  const [mcpImport, setMcpImport] = useState<{ connectionId?: string }>();
  const previousDatasetCount = useRef<number | undefined>(undefined);
  const { conversationsByDataset, recentConversations } = useMemo(() => {
    const conversationsByDataset = new Map<string, Conversation[]>(
      datasets.map((dataset) => [dataset.id, []]),
    );
    const recentConversations: Conversation[] = [];
    const pinnedConversationIds = new Set(
      pins.filter((pin) => pin.type === 'conversation').map((pin) => pin.id),
    );
    const ordered = conversations?.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)) ?? [];
    for (const conversation of ordered) {
      const group = conversationsByDataset.get(conversation.datasetId);
      if (!group) continue;
      group.push(conversation);
      if (
        !pinnedConversationIds.has(conversation.id) &&
        recentConversations.length < RECENT_CONVERSATION_LIMIT
      ) {
        recentConversations.push(conversation);
      }
    }
    return { conversationsByDataset, recentConversations };
  }, [datasets, conversations, pins]);

  const openAnalysis = (datasetId: string, conversationId?: string) => {
    setAnalysis(analysisSelection(datasetId, conversationId));
    setPage('analysis');
  };

  const changeDraftDataset = (datasetId: string) => {
    // A chat ID can already be tied to a data source if saving the first message fails.
    const chatId = generateId();
    setAnalysis((current) =>
      current && !current.saved && current.datasetId !== datasetId
        ? { ...current, datasetId, chatId }
        : current,
    );
  };

  const confirmConversation = useCallback((chatId: string) => {
    setAnalysis((current) =>
      current?.chatId === chatId && !current.saved ? { ...current, saved: true } : current,
    );
  }, []);

  useEffect(() => {
    const previous = previousDatasetCount.current;
    if (datasetCount > 0 && (previous === undefined || datasetCount > previous)) setPage('datasets');
    previousDatasetCount.current = datasetCount;
  }, [datasetCount]);

  useEffect(() => window.workbench.mcpOnOpenImport((connectionId) => setMcpImport({ connectionId })), []);

  // Saving returns the new ID independently of the workspace refresh notification.
  useEffect(() => {
    if (!pendingDataset || !datasets.some((dataset) => dataset.id === pendingDataset)) return;
    openAnalysis(pendingDataset);
    setPendingDataset(null);
  }, [pendingDataset, datasets]);

  useEffect(() => {
    if (!state || !analysisDatasetId || analysisDataset) return;
    setAnalysis(null);
    if (page === 'analysis') setPage('datasets');
  }, [state, analysisDatasetId, analysisDataset, page]);

  return (
    <AppShell
      page={page}
      datasets={datasets}
      activeDatasetId={analysisDataset?.id ?? null}
      conversationsByDataset={conversationsByDataset}
      recentConversations={recentConversations}
      pins={pins}
      onTogglePin={togglePin}
      activeConversationId={activeConversationId}
      renderAnalysis={
        state && page === 'analysis' && analysis && analysisDataset
          ? (frame) => (
              <AnalysisPage
                {...frame}
                dataset={analysisDataset}
                datasets={datasets}
                onDatasetChange={changeDraftDataset}
                chatId={analysis.chatId}
                draftId={analysis.draftId}
                conversationId={activeConversationId}
                datasetCollapsed={datasetCollapsed}
                onDatasetCollapsedChange={setDatasetCollapsed}
                onConversationChange={confirmConversation}
                savedMessageIds={state.snippets.map((snippet) => snippet.messageId)}
                models={state.models}
                activeModelId={state.activeModelId}
                preferences={state.preferences}
              />
            )
          : undefined
      }
      onConversationSelect={(conversation) => openAnalysis(conversation.datasetId, conversation.id)}
      onConversationCreate={openAnalysis}
      onConversationArchive={(conversation) => {
        removePin({ type: 'conversation', id: conversation.id });
        const next = conversationsByDataset
          .get(conversation.datasetId)
          ?.find((item) => item.id !== conversation.id);
        const selection = analysisSelection(conversation.datasetId, next?.id);
        setAnalysis((current) => (current?.chatId === conversation.id ? selection : current));
      }}
      onNavigate={setPage}
    >
      {fallback}
      {state && page === 'welcome' && <WelcomePage onMcpImport={() => setMcpImport({})} />}
      {state && mcpImport && (
        <McpImportDialog
          request={mcpImport}
          onImported={setPendingDataset}
          onClose={() => setMcpImport(undefined)}
        />
      )}
      {state && page === 'datasets' && (
        <DatasetsPage datasets={state.datasets} onAdd={() => setPage('welcome')} onOpen={openAnalysis} />
      )}
      {state && page === 'snippets' && <SnippetsPage snippets={state.snippets} />}
    </AppShell>
  );
}
