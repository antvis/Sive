import { DatabaseIcon } from 'lucide-react';
import { findDatasetSource, inferDatasetSourceType } from '@shared/dataSource';

export function DataSourceLogo({
  type,
  localFile,
  size,
}: {
  type: string;
  size: number;
  localFile?: boolean;
}) {
  const source = findDatasetSource(inferDatasetSourceType(type, localFile));
  return source ? (
    <img src={source.logo} width={size} height={size} className="shrink-0 object-contain" alt="" />
  ) : (
    <DatabaseIcon size={size} className="shrink-0 text-muted-foreground" aria-hidden />
  );
}
