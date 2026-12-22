import { CheckIcon, XIcon } from 'lucide-react';
import { Fragment, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Popover as Primitive } from 'radix-ui';
import { Popover, PopoverContent } from '../ui/popover';
import { PromptInputTextarea } from '../ai-elements/prompt-input';
import type { DatasetSummary } from '../../types';
import { useI18n } from '../../i18n';
import { DataSourceLogo } from '../DataSourceLogo';
import { Button } from '../ui/button';
import { AlertDialog } from '../ui/dialog';
import { useImportLocal } from '../../hooks/useImportLocal';

type Props = {
  datasetIds: string[];
  byId: ReadonlyMap<string, DatasetSummary>;
  busy: boolean;
  onRemove: (id: string) => void;
};

export function DatasetSelector({ datasetIds, byId, busy, onRemove }: Props) {
  const i18n = useI18n();
  return (
    <div className="flex max-h-28 min-w-0 flex-wrap items-center gap-1.5 overflow-y-auto">
      {datasetIds.map((id) => {
        const item = byId.get(id);
        const remove = i18n('chat.actions.removeDataset', [item?.name ?? i18n('errors.dataset.notFound')]);
        return (
          <span
            key={id}
            title={item?.name}
            className="inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-workspace-control px-2.5 text-sm"
          >
            {item && <DataSourceLogo type={item.sourceType} localFile={item.localFile} size={14} />}
            <span className={item?.fileUnavailable ? 'truncate text-danger' : 'truncate'}>
              {item?.name ?? i18n('errors.dataset.notFound')}
            </span>

            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="-mr-1 size-5 shrink-0 rounded-full"
              disabled={busy}
              aria-label={remove}
              title={remove}
              onClick={() => onRemove(id)}
            >
              <XIcon className="size-3.5" />
            </Button>
          </span>
        );
      })}
    </div>
  );
}

export type MentionProps = {
  datasetIds: string[];
  onChange: (ids: string[]) => void;
  datasets: DatasetSummary[];
};

export function DatasetTextarea({
  sources,
  inputRef,
  value,
  onTextChange,
  ...props
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  className: string;
  placeholder: string;
  'aria-label': string;
  sources?: MentionProps;
  value: string;
  onTextChange: (text: string) => void;
}) {
  const i18n = useI18n();
  const listId = useId();
  const { importLocal, importing } = useImportLocal();
  const [mention, setMention] = useState<{ start: number; end: number; index?: number } | null>(null);
  const [replacement, setReplacement] = useState<string>();
  const pendingImport = useRef(false);
  useLayoutEffect(() => {
    return () => {
      pendingImport.current = false;
    };
  }, [value, sources?.datasetIds]);
  const query = mention ? value.slice(mention.start, mention.end) : '';
  const open = !!sources && query.startsWith('@');
  const keyword = query.slice(1).toLocaleLowerCase();
  const current: DatasetSummary[] = [];
  const other: DatasetSummary[] = [];
  if (open) {
    for (const item of sources.datasets) {
      if (!item.name.toLocaleLowerCase().includes(keyword)) continue;
      if (sources.datasetIds.includes(item.id)) current.push(item);
      else if (!item.fileUnavailable) other.push(item);
    }
    current.sort((a, b) => sources.datasetIds.indexOf(a.id) - sources.datasetIds.indexOf(b.id));
  }
  const files = [...current, ...other];
  const currentCount = current.length;
  // Enter should prefer adding a match over silently removing an inherited source.
  const active = Math.min(mention?.index ?? (other.length ? currentCount : 0), files.length - 1);

  const pick = (id?: string, localFile = false) => {
    if (!sources || !mention) return;
    const { datasetIds, datasets } = sources;
    if (!id) sources.onChange([]);
    else if (datasetIds.includes(id)) sources.onChange(datasetIds.filter((key) => key !== id));
    else if (
      !datasetIds.length ||
      (localFile && datasetIds.every((key) => datasets.find((item) => item.id === key)?.localFile))
    )
      sources.onChange([...datasetIds, id]);
    else setReplacement(id);
    onTextChange(value.slice(0, mention.start) + value.slice(mention.end));
    setMention(null);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(mention.start, mention.start));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setMention(null);
      }}
    >
      <Primitive.Anchor asChild>
        <PromptInputTextarea
          {...props}
          ref={inputRef}
          value={value}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={({ currentTarget: input }) => {
            onTextChange(input.value);
            const end = input.selectionStart;
            const match = sources && input.value.slice(0, end).match(/(?<![a-zA-Z0-9._%+-])@[^\s@]*$/u);
            setMention(match ? { start: end - match[0].length, end } : null);
          }}
          onKeyDown={(event) => {
            if (!open || !mention || event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (files[active]) pick(files[active].id, files[active].localFile);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!files.length) return;
              const index = (active + (event.key === 'ArrowDown' ? 1 : -1) + files.length) % files.length;
              setMention({ ...mention, index });
              document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' });
            } else if (['Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(event.key)) {
              setMention(null);
            }
          }}
        />
      </Primitive.Anchor>
      <PopoverContent
        side="top"
        align="start"
        className="w-72 p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={i18n('chat.actions.addDataset')}
          className="max-h-56 overflow-y-auto"
        >
          {files.map((item, index) => (
            <Fragment key={item.id}>
              {currentCount > 0 && (index === 0 || index === currentCount) && (
                <div className="px-2 py-1.5 text-xs text-muted-foreground" role="presentation">
                  {i18n(index === 0 ? 'chat.currentSources' : 'chat.otherSources')}
                </div>
              )}
              <button
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index < currentCount}
                data-active={active === index}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-workspace-control data-[active=true]:bg-workspace-control"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item.id, item.localFile)}
              >
                <DataSourceLogo type={item.sourceType} localFile={item.localFile} size={14} />
                <span className="truncate" title={item.name}>
                  {item.name}
                </span>
                {index < currentCount && <CheckIcon className="ms-auto size-4 shrink-0" />}
              </button>
            </Fragment>
          ))}
          {open && !files.length && (
            <div className="px-2 py-1.5 text-muted-foreground">{i18n('chat.input.noFiles')}</div>
          )}
        </div>
        <div className="flex justify-between border-t border-line pt-1">
          <Button
            size="sm"
            type="button"
            variant="ghost"
            disabled={importing}
            onMouseDown={(e) => e.preventDefault()}
            onClick={async () => {
              pendingImport.current = true;
              const id = await importLocal();
              if (id && pendingImport.current) pick(id, true);
            }}
          >
            {i18n('datasets.actions.chooseFile')}
          </Button>
          {!!sources?.datasetIds.length && (
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick()}
            >
              {i18n('chat.clearSources')}
            </Button>
          )}
        </div>
      </PopoverContent>
      {sources && replacement && (
        <AlertDialog
          open
          onOpenChange={(open) => !open && setReplacement(undefined)}
          title={i18n('chat.replaceSources')}
          description={i18n('chat.replaceSourcesDescription', [sources.datasetIds.length])}
          cancel={<Button type="button">{i18n('common.actions.cancel')}</Button>}
        >
          <Button
            type="button"
            onClick={() => {
              sources.onChange([replacement]);
              setReplacement(undefined);
            }}
          >
            {i18n('chat.replace')}
          </Button>
        </AlertDialog>
      )}
    </Popover>
  );
}
