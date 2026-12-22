import { useCallback, useMemo, useState } from 'react';
import type { DatasetSummary } from '../types';

export function useDatasetSelection(datasets: DatasetSummary[], initialIds: string[]) {
  const [lastSelection, restore] = useState(initialIds);
  // An empty draft explicitly clears the inherited selection.
  const [draft, setDraft] = useState<string[]>();
  const datasetIds = draft ?? lastSelection;
  const byId = useMemo(() => new Map(datasets.map((item) => [item.id, item])), [datasets]);
  const selected = datasetIds.map((id) => byId.get(id));
  const files = selected.flatMap((item) => item?.fileGroupId ?? []);
  const [previewId, setPreviewId] = useState<string>();
  const available = selected.filter((item) => item && !item.fileUnavailable);
  // A historical message can preview a source outside the current analysis scope.
  const requested = previewId ? byId.get(previewId) : undefined;
  const preview = requested && !requested.fileUnavailable ? requested : available[0] ?? selected.find(Boolean);

  const change = (ids: string[]) => {
    // Re-selecting a removed source restores its original table position.
    setDraft([
      ...lastSelection.filter((id) => ids.includes(id)),
      ...ids.filter((id) => !lastSelection.includes(id)),
    ]);
    if (previewId && !ids.includes(previewId)) setPreviewId(undefined);
  };

  const commit = useCallback((ids: string[]) => {
    restore(ids);
    setDraft(undefined);
  }, []);

  return {
    datasets,
    byId,
    datasetIds,
    selected,
    preview,
    setPreviewId,
    lastSelection,
    duplicate: new Set(files).size !== files.length,
    change,
    restore,
    commit,
  };
}

export type DatasetSelection = ReturnType<typeof useDatasetSelection>;
