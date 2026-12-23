import { useI18n } from '../i18n';
import clsx from 'clsx';
import { PanelLeftIcon, SquarePenIcon } from 'lucide-react';
import { ConversationStatus } from './ConversationStatus';
import { WORKSPACE_SIDEBAR_ID } from './WorkspaceSidebar';
import { Button } from './ui/button';

type Props = {
  showSidebarActions: boolean;
  conversationTitle?: string;
  activeConversationId: string | null;
  onOpenSidebar: () => void;
  onConversationCreate: () => void;
};

export function WorkspaceTitleBar({
  showSidebarActions,
  conversationTitle,
  activeConversationId,
  onOpenSidebar,
  onConversationCreate,
}: Props) {
  const i18n = useI18n();

  return (
    <header
      className={clsx(
        'flex h-(--workspace-titlebar-height) min-w-0 flex-1 items-center px-3 [-webkit-app-region:drag] motion-safe:transition-[padding-inline-start]',
        'motion-safe:duration-[320ms] motion-safe:ease-[cubic-bezier(.22,1,.36,1)]',
        showSidebarActions && 'ps-(--workspace-titlebar-padding)',
      )}
    >
      <div
        inert={!showSidebarActions}
        className={clsx(
          'flex shrink-0 overflow-hidden [-webkit-app-region:no-drag] motion-safe:transition-[width,opacity]',
          'motion-safe:duration-[320ms] motion-safe:ease-[cubic-bezier(.22,1,.36,1)]',
          showSidebarActions ? 'w-[72px] opacity-100' : 'w-0 opacity-0',
        )}
      >
        <div className="flex shrink-0 items-center gap-1 pe-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={i18n('sidebar.actions.expand')}
            title={i18n('sidebar.actions.expand')}
            aria-controls={WORKSPACE_SIDEBAR_ID}
            aria-expanded={false}
            onClick={onOpenSidebar}
          >
            <PanelLeftIcon className="size-[16px]" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={i18n('conversation.actions.create')}
            title={i18n('conversation.actions.create')}
            onClick={onConversationCreate}
          >
            <SquarePenIcon className="size-[16px]" aria-hidden />
          </Button>
        </div>
      </div>
      {(conversationTitle || activeConversationId) && (
        <div className="flex h-full min-w-0 flex-1 items-center gap-1 px-2">
          {conversationTitle && (
            <span className="min-w-0 truncate text-base font-semibold text-ink" title={conversationTitle}>
              {conversationTitle}
            </span>
          )}
          {activeConversationId && <ConversationStatus ids={[activeConversationId]} />}
        </div>
      )}
    </header>
  );
}
