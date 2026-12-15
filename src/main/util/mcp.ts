import {
  Client,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  type JsonSchemaType,
  type Tool,
} from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv';
import { dialog } from 'electron';
import { z } from 'zod';
import { i18n } from './i18n';

const serverSchema = z.strictObject({
  type: z
    .string()
    .toLowerCase()
    .pipe(z.enum(['http', 'streamable-http', 'streamablehttp', 'sse']))
    .optional(),
  url: z.url({ protocol: /^https?$/ }),
  headers: z.record(z.string(), z.string()).optional(),
});

const singleServerSchema = z
  .record(z.string(), z.unknown())
  .transform((servers) => Object.entries(servers))
  .refine((entries) => entries.length === 1);

function parseConfig(json: string) {
  if (typeof json !== 'string' || json.length > 65536) throw new Error(i18n('errors.mcp.config'));
  let input: unknown;
  try {
    input = JSON.parse(json.trim());
  } catch {
    throw new Error(i18n('errors.mcp.json'));
  }
  let name = '';
  if (input && typeof input === 'object' && 'mcpServers' in input) {
    const servers = singleServerSchema.safeParse(input.mcpServers);
    if (!servers.success) throw new Error(i18n('errors.mcp.single'));
    [name, input] = servers.data[0];
  }
  const server = serverSchema.safeParse(input);
  if (!server.success) throw new Error(i18n('errors.mcp.config'));
  const url = new URL(server.data.url);
  if (url.username || url.password || url.hash) throw new Error(i18n('errors.mcp.config'));
  return { ...server.data, url, name: name.trim() || url.hostname };
}

export async function openMcpSession(json: string, signal?: AbortSignal) {
  const { url, type, headers, name } = parseConfig(json);
  const options = {
    requestInit: { headers },
    fetch: (resource: string | URL, init?: RequestInit) =>
      fetch(resource, {
        ...init,
        redirect: 'error',
        signal: init?.method === 'DELETE' ? AbortSignal.timeout(3000) : init?.signal,
      }),
  };
  const sse = type === 'sse' || (!type && /\/sse\/?$/.test(url.pathname));
  const transport = sse
    ? new SSEClientTransport(url, options)
    : new StreamableHTTPClientTransport(url, options);
  const client = new Client(
    { name: 'Sive', version: '1.0' },
    sse ? {} : { versionNegotiation: { mode: 'auto' } },
  );

  const close = async () => {
    if (transport instanceof StreamableHTTPClientTransport) {
      await transport.terminateSession().catch(() => {});
    }
    await client.close().catch(() => {});
  };
  const timeout = AbortSignal.timeout(20000);
  const deadline = signal ? AbortSignal.any([timeout, signal]) : timeout;
  let listing;
  try {
    // SSE can stall before announcing its endpoint, before the first protocol request.
    deadline.throwIfAborted();
    await Promise.race([
      client.connect(transport, { signal: deadline }),
      new Promise<never>((_, reject) => {
        deadline.addEventListener('abort', () => reject(deadline.reason), { once: true });
      }),
    ]);
    listing = await client.listTools({}, { signal: deadline });
  } catch {
    await close();
    signal?.throwIfAborted();
    throw new Error(i18n(timeout.aborted ? 'errors.mcp.timeout' : 'errors.mcp.connect'));
  }
  const available = listing.tools.filter(
    ({ annotations }) => !annotations?.destructiveHint && annotations?.readOnlyHint !== false,
  );
  if (!available.length) {
    await close();
    throw new Error(i18n('errors.mcp.empty'));
  }
  const validator = new AjvJsonSchemaValidator();
  return {
    name,
    tools: available,
    close,
    async call({ name: tool, inputSchema, annotations }: Tool, args: Record<string, unknown>) {
      const checked = validator.getValidator(inputSchema as JsonSchemaType)(args);
      if (!checked.valid) throw new Error(checked.errorMessage);
      if (!annotations?.readOnlyHint) {
        const { response } = await dialog.showMessageBox({
          type: 'warning',
          buttons: [i18n('common.actions.cancel'), i18n('connections.mcp.allow')],
          defaultId: 0,
          cancelId: 0,
          message: i18n('connections.mcp.unverified'),
          detail: JSON.stringify({ server: name, tool, args }, null, 2),
        });
        if (response !== 1) throw new Error(i18n('errors.tool.executionDenied'));
      }
      signal?.throwIfAborted();
      const result = await client.callTool({ name: tool, arguments: args }, { signal }).catch(() => {
        throw new Error(i18n('errors.mcp.tool'));
      });
      if (result.isError) throw new Error(i18n('errors.mcp.tool'));
      return result;
    },
  };
}
