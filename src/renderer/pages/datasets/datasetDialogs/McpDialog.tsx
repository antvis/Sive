import { useCallback, useState } from 'react';
import type { DatasetDetail } from '@shared/api';
import { Textarea } from '../../../components/ui/textarea';
import { useI18n } from '../../../i18n';
import { ConnectionDialog, type ConnectionDialogProps } from './ConnectionDialog';

const example = JSON.stringify({ mcpServers: { sales: { url: 'https://example.com/mcp' } } }, null, 2);

export function McpDialog({ datasetId, onClose }: ConnectionDialogProps) {
  const i18n = useI18n();
  const [json, setJson] = useState('');
  const [name, setName] = useState('');
  const load = useCallback((connection: DatasetDetail) => setName(connection.name), []);

  return (
    <ConnectionDialog
      datasetId={datasetId}
      onClose={onClose}
      label="MCP"
      name={name}
      sourceConfig={{ type: 'mcp', options: { json } }}
      testSuccessMessage={i18n('connections.mcp.testSucceeded')}
      submitDisabled={!json.trim()}
      onLoad={load}
    >
      <label className="grid min-w-0 gap-1.5 text-sm">
        {i18n('connections.mcp.config')}
        <Textarea
          required
          autoComplete="off"
          spellCheck={false}
          maxLength={65536}
          className="h-56 field-sizing-fixed font-chat-mono text-sm leading-6"
          value={json}
          placeholder={example}
          onChange={(event) => setJson(event.target.value)}
        />
      </label>
      {datasetId && <p className="m-0 text-xs text-muted-foreground">{i18n('connections.mcp.replace')}</p>}
      <p className="m-0 text-xs leading-5 text-muted-foreground">{i18n('connections.mcp.trust')}</p>
    </ConnectionDialog>
  );
}
