import { jsonSchema, tool, type JSONSchema7, type ToolSet } from 'ai';
import type { openMcpSession } from '../util/mcp';
import { i18n } from '../util/i18n';

type Session = Awaited<ReturnType<typeof openMcpSession>>;
type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decode(text: string): unknown {
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  } catch {
    return text;
  }
}

// Keep full tables in this turn only. The model and chat history get bounded previews.
export function createMcpTools(session: Session) {
  const tools: ToolSet = {};
  const tables = new Map<string, Row[]>();

  for (const definition of session.tools) {
    const { name, description, inputSchema } = definition;
    const key = `mcp_${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 60);
    let alias = key;
    for (let n = 2; tools[alias]; n++) alias = `${key}_${n}`;
    tools[alias] = tool({
      description: `${name}: ${description ?? ''}`,
      inputSchema: jsonSchema<Row>(inputSchema as JSONSchema7),
      async execute(args, { toolCallId }) {
        const result = await session.call(definition, args);
        const texts = result.content.flatMap((item) => (item.type === 'text' ? [item.text] : []));
        const data = result.structuredContent ?? (texts.length === 1 ? decode(texts[0]) : texts.map(decode));
        if (Buffer.byteLength(JSON.stringify(data)) > 2 * 1024 * 1024)
          throw new Error(i18n('errors.mcp.size'));

        const preview = (value: unknown, depth = 0): unknown => {
          if (depth > 8) return '[nested data omitted]';
          if (Array.isArray(value) && value.length && value.every(isRow)) {
            const dataId = `${toolCallId}_${tables.size}`;
            tables.set(dataId, value);
            return { dataId, rowCount: value.length, rows: value.slice(0, 20), truncated: value.length > 20 };
          }
          if (isRow(value)) {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, preview(v, depth + 1)]));
          }
          return value;
        };
        const output = preview(data);
        const text = JSON.stringify(output);
        return text.length > 24000 ? { truncated: true, preview: text.slice(0, 24000) } : output;
      },
    });
  }

  return {
    tools,
    rows(dataId?: string) {
      const rows = dataId && tables.get(dataId);
      if (!rows) throw new Error(i18n('errors.mcp.rows'));
      return rows;
    },
  };
}
