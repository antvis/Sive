import { useI18n } from '../i18n';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '../utils';

const DIRECTORY_KEY = 'sive.last-import-directory';

export function useImportLocal() {
  const i18n = useI18n();
  const [importing, setImporting] = useState(false);

  const importLocal = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const dataset = await window.workbench.datasetSelectLocal(
        localStorage.getItem(DIRECTORY_KEY) ?? undefined,
      );
      if (dataset) {
        const saved = await window.workbench.datasetSave(dataset.name, dataset.sourceConfig);
        localStorage.setItem(DIRECTORY_KEY, dataset.directory);
        toast.success(i18n('datasets.notifications.imported', [dataset.name]));
        return saved.id;
      }
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setImporting(false);
    }
  };

  return { importing, importLocal };
}
