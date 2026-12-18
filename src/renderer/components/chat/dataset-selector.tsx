import { datasetLabel } from '@shared/dataSource';
import { PlusIcon, XIcon } from 'lucide-react';
import type { DatasetSummary } from '../../types';
import { useI18n } from '../../i18n';
import { DataSourceLogo } from '../DataSourceLogo';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

type Props = {
  datasets: DatasetSummary[];
  datasetIds: string[];
  selected: (DatasetSummary | undefined)[];
  canSwitch: boolean;
  busy: boolean;
  onChange: (ids: string[]) => void;
};

export function DatasetSelector({ datasets, datasetIds, selected, canSwitch, busy, onChange }: Props) {
  const i18n = useI18n();
  const [dataset] = selected;
  const multiSource = datasetIds.length > 1;
  const ids = new Set(datasetIds);
  const availableFiles = datasets.filter(
    (item) => !ids.has(item.id) && item.localFile && !item.fileUnavailable,
  );
  return (
    <div className="flex min-w-0 items-start gap-1.5">
      {multiSource || !canSwitch ? (
        <div className="flex max-h-28 min-w-0 flex-wrap items-center gap-1.5 overflow-y-auto">
          {selected.map((item, index) => (
            <span
              key={datasetIds[index]}
              title={item?.name}
              className="inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-workspace-control px-2.5 text-sm"
            >
              {multiSource && <span className="text-xs text-muted-foreground">{datasetLabel(index)}</span>}
              {item && <DataSourceLogo type={item.sourceType} localFile size={14} />}
              <span className="truncate">{item?.name ?? i18n('errors.dataset.notFound')}</span>
              {multiSource && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="-mr-1 size-5 shrink-0 rounded-full"
                  disabled={busy}
                  aria-label={i18n('chat.actions.removeDataset', [item?.name ?? datasetLabel(index)])}
                  title={i18n('chat.actions.removeDataset', [item?.name ?? datasetLabel(index)])}
                  onClick={() => onChange(datasetIds.filter((_, i) => i !== index))}
                >
                  <XIcon className="size-3.5" />
                </Button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <Select value={datasetIds[0]} onValueChange={(id) => onChange([id])} disabled={busy}>
          <SelectTrigger
            aria-label={i18n('chat.actions.switchDataset')}
            title={dataset?.name}
            className="h-7 rounded-full border-transparent bg-workspace-control/70 px-2.5 text-muted-foreground hover:bg-workspace-control hover:text-ink"
          >
            <SelectValue>
              {dataset && (
                <DataSourceLogo type={dataset.sourceType} localFile={dataset.localFile} size={14} />
              )}
              {dataset?.name ?? i18n('errors.dataset.notFound')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent side="top">
            {datasets.map(({ id, name, sourceType, localFile }) => (
              <SelectItem key={id} value={id}>
                <DataSourceLogo type={sourceType} localFile={localFile} size={14} />
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {(!dataset || (dataset.localFile && !dataset.fileUnavailable)) && availableFiles.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={busy}
              className="size-7 rounded-full bg-workspace-control/70 text-muted-foreground"
              aria-label={i18n('chat.actions.addDataset')}
              title={i18n('chat.actions.addDataset')}
            >
              <PlusIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="max-w-72">
            {availableFiles.map((item) => (
              <DropdownMenuItem key={item.id} onSelect={() => onChange([...datasetIds, item.id])}>
                <DataSourceLogo type={item.sourceType} localFile size={14} />
                <span className="truncate" title={item.name}>
                  {item.name}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
