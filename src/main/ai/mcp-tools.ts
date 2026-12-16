import { getToolName, isToolUIPart, jsonSchema, tool, type JSONSchema7, type ToolSet } from 'ai';
import type { ChatMessage } from '@shared/api';
import { decodeToolText, parseToolValue } from '@shared/tool-output';
import type { openMcpSession } from '../util/mcp';
import { i18n } from '../util/i18n';
import { currentRun, traceMcpError } from '../util/dev-trace';

type Session = Awaited<ReturnType<typeof openMcpSession>>;
type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Keep full tables in this turn only. The model and chat history get bounded previews.
export function createMcpTools(session: Session, disabledNames?: string[]) {
  const tools: ToolSet = {};
  const tables = new Map<string, Row[]>();
  const aliases = new Set<string>();
  const disabled = new Set(disabledNames);

  for (const definition of session.tools) {
    const { name, description, inputSchema } = definition;
    const key = `mcp_${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 60);
    let alias = key;
    // Reserve disabled aliases too, so a colliding tool never inherits their history.
    for (let n = 2; aliases.has(alias); n++) alias = `${key}_${n}`;
    aliases.add(alias);
    if (disabled.has(name)) continue;
    tools[alias] = tool({
      description: `${name}: ${description ?? ''}`,
      inputSchema: jsonSchema<Row>(inputSchema as JSONSchema7),
      async execute(args, { toolCallId }) {
        const span = currentRun()?.tool;
        const result = await session.call(definition, args);
        const texts = result.content.flatMap((item) => (item.type === 'text' ? [item.text] : []));
        const data =
          result.structuredContent ??
          (texts.length === 1 ? decodeToolText(texts[0]) : texts.map(decodeToolText));
        if (Buffer.byteLength(JSON.stringify(data)) > 2 * 1024 * 1024) {
          traceMcpError('decode', 'size_limit');
          throw new Error(i18n('errors.mcp.size'));
        }

        const preview = (raw: unknown, depth = 0): unknown => {
          if (depth > 8) return '[nested data omitted]';
          const value = parseToolValue(raw);
          if (Array.isArray(value) && value.length && value.every(isRow)) {
            const dataId = `${toolCallId}_${tables.size}`;
            tables.set(dataId, value);
            const rows = value.slice(0, 20);
            const rowCount = value.length;
            const truncated = rowCount > rows.length;
            span?.event('mcp.table', { toolCallId, dataId, rowCount, previewRows: rows.length, truncated });
            return { dataId, rowCount, rows, truncated };
          }
          if (isRow(value)) {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, preview(v, depth + 1)]));
          }
          return value;
        };
        const output = preview(data);
        const text = JSON.stringify(output);
        const truncated = text.length > 24000;
        span?.event('mcp.result', {
          toolCallId,
          format: result.structuredContent ? 'structured' : 'text',
          truncated,
        });
        return truncated ? { truncated, preview: text.slice(0, 24000) } : output;
      },
    });
  }

  if (!Object.keys(tools).length) throw new Error(i18n('errors.mcp.allDisabled'));

  return {
    tools,
    filterMessages(messages: ChatMessage[]) {
      return messages.map((message) => ({
        ...message,
        parts: message.parts.filter((part) => {
          if (!isToolUIPart(part)) return true;
          const name = getToolName(part);
          return !name.startsWith('mcp_') || Object.hasOwn(tools, name);
        }),
      }));
    },
    rows(dataId?: string) {
      const rows = dataId && tables.get(dataId);
      if (!rows) {
        traceMcpError('lookup', 'unknown_table');
        throw new Error(i18n('errors.mcp.rows'));
      }
      return rows;
    },
  };
}
