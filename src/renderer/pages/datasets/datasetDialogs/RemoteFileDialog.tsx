import { useCallback, useState } from 'react';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import type { DataSourceConfig } from '@antv/ava';
import type { DatasetDetail } from '@shared/api';
import { useI18n } from '../../../i18n';
import { Button } from '../../../components/ui/button';
import { ConnectionDialog, ConnectionField } from './ConnectionDialog';
import type { ConnectionDialogProps } from './ConnectionDialog';

function transformRemoteFileSource(
  url: string,
  headers: { name: string; value: string }[],
): DataSourceConfig {
  const address = new URL(url);
  const extension = /\.([^./\\]+)$/.exec(address.pathname)?.[1].toLowerCase();

  const type =
    extension === 'csv'
      ? 'csv-file'
      : extension === 'json'
        ? 'json-file'
        : extension === 'parquet'
          ? 'parquet'
          : 'csv-file';

  return {
    type,
    options: {
      path: address.href,
      headers: Object.fromEntries(headers.map((header) => [header.name.trim(), header.value])),
    },
  };
}

export function RemoteFileDialog({ datasetId, onClose }: ConnectionDialogProps) {
  const i18n = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [headers, setHeaders] = useState<{ name: string; value: string }[]>([]);

  const loadConnection = useCallback((connection: DatasetDetail) => {
    const { options } = connection.sourceConfig as any;
    setName(connection.name);
    setUrl(options.path);
    setHeaders(Object.keys(options.headers ?? {}).map((name) => ({ name, value: '' })));

    // Validate the input URL
    if (!URL.canParse(options.path.trim())) throw new Error(i18n('errors.remoteFile.invalidSource'));

    const address = new URL(options.path);
    if (
      !['http:', 'https:'].includes(address.protocol) ||
      address.username ||
      address.password ||
      address.hash
    ) {
      throw new Error(i18n('errors.remoteFile.invalidSource'));
    }
  }, []);

  const sourceConfig = (): DataSourceConfig => {
    return transformRemoteFileSource(url.trim(), headers);
  };

  const updateHeader = (index: number, field: 'name' | 'value', value: string) => {
    setHeaders((current) =>
      current.map((header, position) => (position === index ? { ...header, [field]: value } : header)),
    );
  };

  return (
    <ConnectionDialog
      datasetId={datasetId}
      onClose={onClose}
      label={i18n('datasets.sources.remoteFile.label')}
      name={name.trim()}
      sourceConfig={sourceConfig}
      submitDisabled={
        !name.trim() || !url.trim() || headers.some((header) => !header.name.trim() || !header.value.trim())
      }
      onLoad={loadConnection}
    >
      <ConnectionField label={i18n('datasets.fields.name')} value={name} onValueChange={setName} />
      <ConnectionField
        label={i18n('connections.remoteFile.url')}
        type="url"
        placeholder="https://example.com/data.csv"
        value={url}
        spellCheck={false}
        onValueChange={setUrl}
      />
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">{i18n('connections.remoteFile.headers')}</span>
          <Button type="button" size="sm" onClick={() => setHeaders([...headers, { name: '', value: '' }])}>
            <PlusIcon aria-hidden />
            {i18n('connections.remoteFile.addHeader')}
          </Button>
        </div>
        {headers.map((header, index) => (
          <div key={index} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
              <ConnectionField
                label={i18n('connections.remoteFile.headerName')}
                value={header.name}
                placeholder="Authorization"
                spellCheck={false}
                onValueChange={(value) => updateHeader(index, 'name', value)}
              />
              <ConnectionField
                label={i18n('connections.remoteFile.headerValue')}
                type="password"
                value={header.value}
                onValueChange={(value) => updateHeader(index, 'value', value)}
              />
            </div>
            <Button
              type="button"
              size="icon-sm"
              aria-label={i18n('connections.remoteFile.removeHeader', [index + 1])}
              onClick={() => setHeaders(headers.filter((_, position) => position !== index))}
            >
              <Trash2Icon aria-hidden />
            </Button>
          </div>
        ))}
        {datasetId && headers.length > 0 && (
          <p className="m-0 text-xs text-muted-foreground">{i18n('connections.remoteFile.headerReentry')}</p>
        )}
      </div>
    </ConnectionDialog>
  );
}
