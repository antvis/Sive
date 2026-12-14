import { useState } from 'react';
import type { McpDataTool } from '@shared/mcp';
import { Button } from '../../../components/ui/button';
import { useI18n } from '../../../i18n';
import { mcpRowTarget } from '../../../utils/mcp';
import { ConnectionField, ConnectionSelect } from './ConnectionDialog';

export function McpRowQuery({
  tools,
  rows,
  disabled,
  prepare,
}: {
  tools: McpDataTool[];
  rows: Record<string, unknown>[];
  disabled: boolean;
  prepare: (tool: McpDataTool, args: Record<string, string>) => void;
}) {
  const i18n = useI18n();
  const readers = tools.flatMap((tool) => {
    const target = mcpRowTarget(tool);
    return target ? [{ tool, target }] : [];
  });
  const [toolName, setToolName] = useState('');
  const [index, setIndex] = useState(0);
  const [field, setField] = useState<string>();
  const reader = readers.find(({ tool }) => tool.name === toolName) ?? readers[0];
  if (!reader) return <p className="text-muted-foreground">{i18n('mcpData.noReader')}</p>;
  const { tool, target } = reader;
  const row = rows[index];
  const fields = Object.keys(row ?? {}).filter(
    (key) => typeof row[key] === 'string' && (row[key] as string).trim(),
  );
  const selected = field ?? (fields.includes(target) ? target : '');
  return (
    <details className="min-w-0 rounded-md border border-line p-3">
      <summary className="cursor-pointer font-medium">{i18n('mcpData.queryTable')}</summary>
      <div className="mt-3 grid gap-2">
        <ConnectionSelect
          label={i18n('mcpData.reader')}
          value={tool.name}
          disabled={disabled}
          options={readers.map(({ tool }) => ({ value: tool.name, label: tool.name }))}
          onChange={(name) => {
            setToolName(name);
            setField(undefined);
          }}
        />
        {rows.length > 0 && (
          <>
            <ConnectionField
              type="number"
              min={1}
              max={rows.length}
              label={i18n('mcpData.sourceRow', [rows.length])}
              value={index + 1}
              onValueChange={(v) => {
                const n = Number(v);
                if (Number.isInteger(n) && n >= 1 && n <= rows.length) {
                  setIndex(n - 1);
                  setField(undefined);
                }
              }}
            />
            <ConnectionSelect
              label={i18n('mcpData.useField', [target])}
              value={selected}
              disabled={disabled}
              onChange={setField}
              options={[
                { value: '', label: i18n('mcpData.manualTarget') },
                ...fields.map((key) => ({ value: key, label: `${key}: ${String(row[key]).slice(0, 120)}` })),
              ]}
            />
          </>
        )}
        <Button onClick={() => prepare(tool, selected ? { [target]: String(row[selected]) } : {})}>
          {i18n('mcpData.reviewQuery')}
        </Button>
      </div>
    </details>
  );
}
