import { useEffect, useReducer, useState } from 'react';
import type { WorkspaceState } from '../types';
import { errorMessage } from '../utils';
import { syncConversationActivities } from './useConversationStatus';
import { setLocale } from '../i18n';

export function useWorkspace() {
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [error, setError] = useState('');
  const [attempt, refresh] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    let current: WorkspaceState | null = null;
    let disposed = false;
    let loading = false;
    let pending = false;

    const load = async () => {
      // A single follow-up read covers every change since the last applied revision.
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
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
        setError('');
      } catch (cause) {
        if (!disposed) setError(errorMessage(cause));
      } finally {
        loading = false;
        if (pending && !disposed) {
          pending = false;
          void load();
        }
      }
    };

    const unsubscribe = window.workbench.workspaceOnChange(load);
    void load();
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [attempt]);

  return { state, error, refresh };
}
