import { DEFAULT_PREFERENCES } from '@shared/api';
import { generateId } from 'ai';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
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
import { SettingsWindow } from './pages/settings';
import { SnippetsPage } from './pages/snippets';
import { WelcomePage } from './pages/WelcomePage';
import { ChartThemeContext } from './theme';
import type { Conversation, WorkspaceState } from './types';

const newChat = (datasetId?: string) => ({
  chatId: generateId(),
  saved: false,
  initialDatasetIds: datasetId ? [datasetId] : [],
});

export default function App() {
  const i18n = useI18n();
  const settingsWindow = window.location.hash === '#settings';
  const { state, failure } = useWorkspace();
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
    (failure ? (
      <div className="grid h-full place-content-center justify-items-center gap-4">
        <p className="m-0 text-danger">{failure.message}</p>
        <Button onClick={failure.retry}>{i18n('common.actions.reload')}</Button>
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
  const { pins, togglePin } = usePinnedConversations(state);
  const [page, setPage] = useState<AppPage>('analysis');
  const [analysis, setAnalysis] = useState(() => newChat());
  const [datasetCollapsed, setDatasetCollapsed] = useState(true);
  const activeConversationId = analysis.saved ? analysis.chatId : null;

  const openAnalysis = (source?: string | Conversation) => {
    setAnalysis(
      typeof source === 'object'
        ? { chatId: source.id, saved: true, initialDatasetIds: [] }
        : newChat(source),
    );
    setPage('analysis');
  };
  const confirmConversation = useCallback((chatId: string) => {
    setAnalysis((current) =>
      current.chatId === chatId && !current.saved ? { ...current, saved: true } : current,
    );
  }, []);

  return (
    <AppShell
      page={page}
      recentConversations={state?.conversations ?? []}
      pins={pins}
      onTogglePin={togglePin}
      activeConversationId={activeConversationId}
      renderAnalysis={
        state && page === 'analysis'
          ? (frame) => (
              <AnalysisPage
                {...frame}
                key={analysis.chatId}
                initialDatasetIds={analysis.initialDatasetIds}
                datasets={state.datasets}
                chatId={analysis.chatId}
                conversationId={activeConversationId}
                datasetCollapsed={datasetCollapsed}
                onDatasetCollapsedChange={setDatasetCollapsed}
                onConversationChange={confirmConversation}
                snippets={state.snippets}
                models={state.models}
                activeModelId={state.activeModelId}
                preferences={state.preferences}
              />
            )
          : undefined
      }
      onConversationSelect={openAnalysis}
      onConversationCreate={() => openAnalysis()}
      onConversationArchive={(conversation) => {
        if (activeConversationId === conversation.id) openAnalysis();
      }}
      onNavigate={setPage}
    >
      {fallback}
      {state && page === 'welcome' && <WelcomePage />}
      {state && page === 'datasets' && (
        <DatasetsPage datasets={state.datasets} onAdd={() => setPage('welcome')} onOpen={openAnalysis} />
      )}
      {state && page === 'snippets' && <SnippetsPage snippets={state.snippets} datasets={state.datasets} />}
    </AppShell>
  );
}
