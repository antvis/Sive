import { useMemo } from 'react';
import { DataGrid } from '../../../components/DataGrid';
import { useI18n } from '../../../i18n';

export function ImportPreview({
  rows,
  resetKey = 0,
}: {
  rows: Record<string, unknown>[];
  resetKey?: number;
}) {
  const i18n = useI18n();
  const columns = useMemo(() => [...new Set(rows.flatMap(Object.keys))].map((name) => ({ name })), [rows]);
  const preview = rows.slice(0, 20);

  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">
        {i18n('datasets.textImport.previewDescription', [rows.length, preview.length])}
      </p>
      <div className="flex h-48 min-w-0 overflow-hidden rounded-lg border">
        <DataGrid rows={preview} columns={columns} profile={undefined} resetKey={resetKey} />
      </div>
    </>
  );
}
