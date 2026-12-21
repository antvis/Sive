import { useEffect, useState } from 'react';
import type { WorkspaceState } from '../types';

const STORAGE_KEY = 'sive.sidebar-pins';
const LEGACY_CONVERSATIONS_KEY = 'sive.pinned-conversations';
const LEGACY_DATASETS_KEY = 'sive.pinned-conversation-groups';

function readArray(key: string): unknown[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function readPins(): string[] {
  try {
    const ids =
      localStorage.getItem(STORAGE_KEY) === null
        ? readArray(LEGACY_CONVERSATIONS_KEY)
        : readArray(STORAGE_KEY).map((pin) =>
            typeof pin === 'object' && pin && 'type' in pin && pin.type === 'conversation' && 'id' in pin
              ? pin.id
              : pin,
          );
    return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
  } catch {
    return [];
  }
}

export function usePinnedConversations(state: WorkspaceState | null) {
  const [pins, setPins] = useState(readPins);

  useEffect(() => {
    // Wait for the complete workspace before discarding archived or deleted items.
    if (!state) return;

    const conversationIds = new Set(state.conversations.map((item) => item.id));
    const validPins = pins.filter((id) => conversationIds.has(id));
    if (validPins.length !== pins.length) {
      setPins(validPins);
      return;
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pins));
      localStorage.removeItem(LEGACY_CONVERSATIONS_KEY);
      localStorage.removeItem(LEGACY_DATASETS_KEY);
    } catch {
      // Pinning still works for this window when storage is unavailable.
    }
  }, [pins, state]);

  const togglePin = (id: string) =>
    setPins((current) => (current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]));
  return { pins, togglePin };
}
