import { useEffect, useState } from 'react';
import type { WorkspaceState } from '../types';
import { errorMessage } from '../utils';
import { syncConversationActivities } from './useConversationStatus';
import { setLocale } from '../i18n';

export function useWorkspace() {
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: () => void }>();

  useEffect(() => {
    let current: WorkspaceState | null = null;
    let target = 0;
    let loading = false;
    let disposed = false;

    const load = async () => {
      if (loading) return;
      loading = true;
      // An in-flight snapshot can already cover several notifications.
      while (!current || current.revision < target) {
        const requested = target;
        try {
          const next: WorkspaceState = current
            ? { ...current, ...(await window.workbench.workspaceGetState(current.revision)) }
            : await window.workbench.workspaceGetState();
          if (disposed) return;
          if (current?.preferences !== next.preferences) setLocale(next.preferences.language);
          if (current?.conversationActivities !== next.conversationActivities)
            syncConversationActivities(next.conversationActivities);
          current = next;
          setState(next);
          setFailure(undefined);
        } catch (cause) {
          if (disposed) return;
          if (target > requested) continue;
          setFailure({ message: errorMessage(cause), retry: load });
          break;
        }
      }
      loading = false;
    };

    const unsubscribe = window.workbench.workspaceOnChange((revision) => {
      target = Math.max(target, revision);
      void load();
    });
    void load();
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  return { state, failure };
}
