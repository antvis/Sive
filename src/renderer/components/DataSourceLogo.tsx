import { DatabaseIcon } from 'lucide-react';
import mcpLogo from '@assets/logos/mcp.svg?inline';
import { findDatasetSource, inferDatasetSourceType } from '@shared/dataSource';
import { cn } from '../lib/utils';

export function McpLogo({ size, className }: { size: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block shrink-0 bg-current', className)}
      style={{ width: size, height: size, mask: `url("${mcpLogo}") center / contain no-repeat` }}
    />
  );
}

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
