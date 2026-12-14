import { mcpConnectionInput, type McpDataTool } from '@shared/mcp';

// Import only the supported proxy invocation, never shell syntax or arbitrary arguments.
export function parseProxySetup(text: string) {
  if (text.length > 6000) return;
  const match =
    /^claude\s+mcp\s+add\s+--transport\s+stdio\s+([\w.-]+)\s+--\s+([\w.-]+)\s+(?:"([^"\s]+)"|'([^'\s]+)'|(https?:\/\/[^\s"']+))\s+(?:"-t SSE"|'-t SSE')$/.exec(
      text.trim(),
    );
  if (!match) return;
  const parsed = mcpConnectionInput.safeParse({
    name: match[1],
    command: match[2],
    transport: 'sse-proxy',
    url: match[3] ?? match[4] ?? match[5],
  });
  return parsed.success ? parsed.data : undefined;
}

// MCP has no standard row-query capability. Offer shortcuts only for explicit row readers.
function toolWords(name: string) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
}

export function mcpRowTarget(tool: McpDataTool) {
  const words = toolWords(tool.name);
  if (!/^(read|get|fetch|list|query|sample|preview)_(?:table_)?rows$/.test(words.join('_'))) return;
  const properties = tool.inputSchema.properties;
  if (!properties || typeof properties !== 'object') return;
  const keys = Object.entries(properties).filter(
    ([key, schema]) =>
      /^(table|tableid|tableguid|tablename|assetid|assetguid)$/i.test(key.replaceAll('_', '')) &&
      schema?.type === 'string',
  );
  if (keys.length === 1) return keys[0][0];
}

export function mcpResultKind(tool: McpDataTool | undefined) {
  if (!tool) return 'unknown';
  const words = toolWords(tool.name);
  if (words.some((w) => ['assets', 'metadata', 'knowledge', 'lineage', 'schema', 'catalog'].includes(w)))
    return 'catalog';
  return mcpRowTarget(tool) ? 'rows' : 'unknown';
}
