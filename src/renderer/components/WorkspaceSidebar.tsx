import { useI18n } from '../i18n';
import clsx from 'clsx';
import {
  ArchiveIcon,
  DatabaseIcon,
  LightbulbIcon,
  PanelLeftIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  SettingsIcon,
  SquarePenIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Conversation } from '../types';
import { errorMessage } from '../utils';
import { ConversationStatus } from './ConversationStatus';
import { Button } from './ui/button';
import { SidebarButton, SidebarInput, SidebarList } from './ui/sidebar';

export type AppPage = 'welcome' | 'datasets' | 'analysis' | 'snippets';

export const WORKSPACE_SIDEBAR_ID = 'workspace-sidebar';

export type WorkspaceSidebarProps = {
  page: AppPage;
  recentConversations: Conversation[];
  pins: string[];
  onTogglePin: (pin: string) => void;
  activeConversationId: string | null;
  onConversationSelect: (conversation: Conversation) => void;
  onConversationCreate: () => void;
  onConversationArchive: (conversation: Conversation) => void;
  onNavigate: (page: AppPage) => void;
};

function ConversationItem({
  conversation,
  active,
  pinned,
  onTogglePin,
  onSelect,
  onArchive,
}: {
  conversation: Conversation;
  active: boolean;
  pinned: boolean;
  onTogglePin: () => void;
  onSelect: () => void;
  onArchive: () => void;
}) {
  const i18n = useI18n();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(conversation.title);
  const [busy, setBusy] = useState(false);
  const originalTitle = useRef(conversation.title);
  const renameCancelled = useRef(false);
  const pinLabel = i18n(pinned ? 'sidebar.actions.unpin' : 'sidebar.actions.pin', [conversation.title]);

  const saveName = async () => {
    if (renameCancelled.current) {
      renameCancelled.current = false;
      return;
    }
    if (!editing || busy) return;
    const title = name.trim();
    if (!title || title === originalTitle.current || title === conversation.title) {
      setName(conversation.title);
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await window.workbench.conversationRename(conversation.id, title);
      setEditing(false);
      toast.success(i18n('conversation.notifications.renamed'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await window.workbench.conversationArchive(conversation.id);
      onArchive();
      toast.success(i18n('conversation.notifications.archived'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-sidebar-row className="group/conversation relative flex min-w-0 rounded-lg">
      {editing ? (
        <SidebarInput
          value={name}
          disabled={busy}
          autoFocus
          aria-label={i18n('conversation.titleLabel')}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) void saveName();
            if (event.key === 'Escape') {
              renameCancelled.current = true;
              setName(conversation.title);
              setEditing(false);
            }
          }}
        />
      ) : (
        <>
          <SidebarButton
            aria-current={active || undefined}
            title={`${conversation.title}\n${new Date(conversation.updatedAt).toLocaleString(i18n.locale)}`}
            className="w-full group-focus-within/conversation:pe-[76px] group-hover/conversation:pe-[76px]"
            onClick={onSelect}
          >
            <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
            <span className="shrink-0 group-focus-within/conversation:hidden group-hover/conversation:hidden">
              <ConversationStatus ids={[conversation.id]} />
            </span>
          </SidebarButton>
          <div className="absolute inset-y-0 end-1 flex items-center opacity-0 transition-opacity group-focus-within/conversation:opacity-100 group-hover/conversation:opacity-100">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={pinLabel}
              aria-pressed={pinned}
              title={pinLabel}
              disabled={busy}
              onClick={onTogglePin}
            >
              {pinned ? (
                <PinOffIcon className="size-[14px]" aria-hidden />
              ) : (
                <PinIcon className="size-[14px]" aria-hidden />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={i18n('conversation.actions.renameLabel', [conversation.title])}
              title={i18n('conversation.actions.renameLabel', [conversation.title])}
              disabled={busy}
              onClick={() => {
                renameCancelled.current = false;
                originalTitle.current = conversation.title;
                setName(conversation.title);
                setEditing(true);
              }}
            >
              <PencilIcon className="size-[14px]" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={i18n('conversation.actions.archiveLabel', [conversation.title])}
              title={i18n('conversation.actions.archiveLabel', [conversation.title])}
              disabled={busy}
              onClick={() => void archive()}
            >
              <ArchiveIcon className="size-[14px]" aria-hidden />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function WorkspaceSidebar({
  page,
  inert,
  onCollapse,
  recentConversations,
  pins,
  onTogglePin,
  activeConversationId,
  onConversationSelect,
  onConversationCreate,
  onConversationArchive,
  onNavigate,
}: WorkspaceSidebarProps & { inert?: boolean; onCollapse: () => void }) {
  const i18n = useI18n();
  const pinnedIds = new Set(pins);
  const byId = new Map(recentConversations.map((item) => [item.id, item]));
  const pinned = pins.flatMap((id) => byId.get(id) ?? []);
  const recent = recentConversations.filter((item) => !pinnedIds.has(item.id));
  const [windowFullscreen, setWindowFullscreen] = useState(false);
  const isMacOS = window.workbench.isMacOS;
  useEffect(() => {
    let awaitingInitialState = true;
    const unsubscribe = window.workbench.windowOnFullscreenChange((fullscreen) => {
      awaitingInitialState = false;
      setWindowFullscreen(fullscreen);
    });
    void window.workbench
      .windowIsFullscreen()
      .then((fullscreen) => {
        if (awaitingInitialState) setWindowFullscreen(fullscreen);
      })
      .catch((cause) => console.error('读取窗口全屏状态失败', cause));

    return () => {
      awaitingInitialState = false;
      unsubscribe();
    };
  }, []);

  const renderConversation = (conversation: Conversation) => (
    <ConversationItem
      key={conversation.id}
      conversation={conversation}
      pinned={pinnedIds.has(conversation.id)}
      onTogglePin={() => onTogglePin(conversation.id)}
      active={page === 'analysis' && conversation.id === activeConversationId}
      onSelect={() => onConversationSelect(conversation)}
      onArchive={() => onConversationArchive(conversation)}
    />
  );

  return (
    <aside
      id={WORKSPACE_SIDEBAR_ID}
      className="flex min-h-0 min-w-[160px] flex-1 flex-col overflow-hidden rounded-2xl bg-surface pb-3 text-base leading-normal text-sidebar-ink"
      aria-label={i18n('sidebar.regionLabel')}
      inert={inert}
    >
      <header
        className={clsx(
          'relative shrink-0 [-webkit-app-region:drag]',
          isMacOS
            ? 'pt-[calc(var(--workspace-titlebar-height)-var(--workspace-gutter))]'
            : 'pt-(--workspace-sidebar-titlebar-offset)',
        )}
      >
        <div className="flex h-(--workspace-titlebar-height) items-center gap-2 ps-4 pe-[8px]">
          <img
            className="h-[26px] w-auto shrink-0 dark:invert"
            src="./sive-wordmark.png"
            alt="Sive"
            width={327}
            height={104}
          />
          <Button
            className={clsx(
              isMacOS
                ? [
                    'absolute top-[calc(var(--workspace-titlebar-height)/2-var(--workspace-gutter))] -translate-y-1/2',
                    windowFullscreen ? 'start-[8px]' : 'end-[8px]',
                  ]
                : windowFullscreen
                  ? 'order-first'
                  : 'ms-auto',
            )}
            variant="ghost"
            size="icon-sm"
            aria-label={i18n('sidebar.actions.collapse')}
            title={i18n('sidebar.actions.collapse')}
            aria-expanded
            aria-controls={WORKSPACE_SIDEBAR_ID}
            onClick={onCollapse}
          >
            <PanelLeftIcon className="size-[16px]" aria-hidden />
          </Button>
        </div>
      </header>
      <nav className="mx-2.5 mt-3" aria-label={i18n('workspace.title')}>
        <SidebarList className="[--sidebar-row-gap:0.15em] [--sidebar-row-height:auto] [&_[data-slot=sidebar-button]]:py-[0.45em]">
          <SidebarButton
            aria-current={(page === 'analysis' && !activeConversationId) || undefined}
            className="[&[aria-current=true]]:bg-transparent [&[aria-current=true]]:text-sidebar-text"
            title={i18n('conversation.actions.create')}
            onClick={onConversationCreate}
          >
            <SquarePenIcon size={16} className="shrink-0" aria-hidden />
            <span>{i18n('conversation.actions.create')}</span>
          </SidebarButton>
          <SidebarButton
            aria-current={page === 'welcome' || page === 'datasets' || undefined}
            onClick={() => onNavigate('datasets')}
          >
            <DatabaseIcon size={16} aria-hidden />
            <span>{i18n('datasets.title')}</span>
          </SidebarButton>
          <SidebarButton
            aria-current={page === 'snippets' || undefined}
            onClick={() => onNavigate('snippets')}
          >
            <LightbulbIcon size={16} aria-hidden />
            <span>{i18n('snippets.title')}</span>
          </SidebarButton>
        </SidebarList>
      </nav>
      <nav
        className="mx-2.5 mt-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-none [--sidebar-row-height:28px] [&_[data-slot=sidebar-button]]:h-(--sidebar-row-height)"
        aria-label={i18n('sidebar.historyLabel')}
      >
        {pinned.length > 0 && (
          <section className="flex shrink-0 flex-col" aria-labelledby="sidebar-pinned-heading">
            <h2
              id="sidebar-pinned-heading"
              className="mb-1 flex min-h-[32px] items-center ps-2 font-medium text-sidebar-text/80"
            >
              {i18n('sidebar.sections.pinned')}
            </h2>
            <SidebarList className="[--sidebar-row-gap:2px]">{pinned.map(renderConversation)}</SidebarList>
          </section>
        )}
        <section className="flex shrink-0 flex-col" aria-labelledby="sidebar-recent-heading">
          <div className="group/recent mb-1 flex min-h-[32px] shrink-0 items-center justify-between gap-1 ps-2 font-medium text-sidebar-text/80">
            <h2 id="sidebar-recent-heading">{i18n('sidebar.sections.recent')}</h2>
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-events-none text-muted-foreground/75 opacity-0 transition-opacity focus-visible:text-ink group-has-[:focus-visible]/recent:pointer-events-auto group-has-[:focus-visible]/recent:opacity-100 group-hover/recent:pointer-events-auto group-hover/recent:opacity-100"
              aria-label={i18n('conversation.actions.create')}
              title={i18n('conversation.actions.create')}
              onClick={onConversationCreate}
            >
              <SquarePenIcon className="size-[14px]" aria-hidden />
            </Button>
          </div>
          <SidebarList className="[--sidebar-row-gap:2px]">
            {recent.map(renderConversation)}
            {!recent.length && (
              <p className="px-[8px] py-1 text-sm text-sidebar-text">{i18n('conversation.empty')}</p>
            )}
          </SidebarList>
        </section>
      </nav>
      <SidebarButton
        className="mx-2.5 mt-2 shrink-0"
        onClick={() =>
          void window.workbench.settingsOpen().catch((cause) => toast.error(errorMessage(cause)))
        }
      >
        <SettingsIcon size={16} aria-hidden />
        <span>{i18n('settings.title')}</span>
      </SidebarButton>
    </aside>
  );
}
