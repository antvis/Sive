import { useEffect, useState } from 'react';
import type { WorkspaceState } from '../types';

export type SidebarPin = { type: 'conversation' | 'dataset'; id: string };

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

function readPins(): SidebarPin[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const pins =
      saved !== null
        ? readArray(STORAGE_KEY).filter(
            (pin): pin is SidebarPin =>
              typeof pin === 'object' &&
              pin !== null &&
              'type' in pin &&
              (pin.type === 'conversation' || pin.type === 'dataset') &&
              'id' in pin &&
              typeof pin.id === 'string',
          )
        : [
            ...readArray(LEGACY_CONVERSATIONS_KEY)
              .filter((id): id is string => typeof id === 'string')
              .map((id): SidebarPin => ({ type: 'conversation', id })),
            ...readArray(LEGACY_DATASETS_KEY)
              .filter((id): id is string => typeof id === 'string')
              .map((id): SidebarPin => ({ type: 'dataset', id })),
          ];
    return pins.filter(
      (pin, index) => pins.findIndex((item) => item.type === pin.type && item.id === pin.id) === index,
    );
  } catch {
    return [];
  }
}

export function usePinnedConversations(state: WorkspaceState | null) {
  const [pins, setPins] = useState(readPins);

  useEffect(() => {
    // Wait for the complete workspace before discarding archived or deleted items.
    if (!state) return;

    const datasetIds = new Set(state.datasets.map((dataset) => dataset.id));
    const conversationIds = new Set(
      state.conversations
        .filter((conversation) => !conversation.archivedAt && datasetIds.has(conversation.datasetId))
        .map((conversation) => conversation.id),
    );
    const validPins = pins.filter((pin) =>
      (pin.type === 'dataset' ? datasetIds : conversationIds).has(pin.id),
    );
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

  const togglePin = (pin: SidebarPin) => {
    setPins((current) => {
      const remaining = current.filter((item) => item.type !== pin.type || item.id !== pin.id);
      return remaining.length === current.length ? [pin, ...current] : remaining;
    });
  };

  const removePin = (pin: SidebarPin) => {
    setPins((current) => current.filter((item) => item.type !== pin.type || item.id !== pin.id));
  };

  return { pins, togglePin, removePin };
}
