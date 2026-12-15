import {
  Client,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  type JsonSchemaType,
  type Tool,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv';
import { dialog } from 'electron';
import { shellPath } from 'shell-path';
import { z } from 'zod';
import { i18n } from './i18n';

const serverSchema = z.strictObject({
  command: z.string().trim().min(1).optional(),
  args: z.array(z.string()).optional(),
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
  const { command, args, headers } = server.data;
  if (args?.length && !command) throw new Error(i18n('errors.mcp.config'));
  // Do not expose credentials from custom headers in the proxy process arguments.
  if (command && Object.keys(headers ?? {}).length) throw new Error(i18n('errors.mcp.config'));
  return { ...server.data, url, name: name.trim() || url.hostname };
}

async function confirmExecution(message: string, details: Record<string, unknown>) {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    buttons: [i18n('common.actions.cancel'), i18n('connections.mcp.allow')],
    defaultId: 0,
    cancelId: 0,
    message,
    detail: JSON.stringify(details, null, 2),
  });
  if (response !== 1) throw new Error(i18n('errors.tool.executionDenied'));
}

async function createTransport(config: ReturnType<typeof parseConfig>) {
  const { command, type, url, headers } = config;
  if (command) {
    const args = config.args ?? [url.href];
    await confirmExecution(i18n('connections.mcp.runCommand'), { command, args });
    return new StdioClientTransport({
      command,
      args,
      env: process.platform === 'darwin' ? { PATH: await shellPath() } : undefined,
      stderr: 'ignore',
    });
  }
  const sse = type === 'sse' || (!type && /\/sse\/?$/.test(url.pathname));
  const options = {
    requestInit: { headers },
    fetch: (resource: string | URL, init?: RequestInit) =>
      fetch(resource, {
        ...init,
        redirect: 'error',
        signal: init?.method === 'DELETE' ? AbortSignal.timeout(3000) : init?.signal,
      }),
  };
  return sse ? new SSEClientTransport(url, options) : new StreamableHTTPClientTransport(url, options);
}

export async function openMcpSession(json: string, signal?: AbortSignal) {
  const config = parseConfig(json);
  const transport = await createTransport(config);
  const isStreamableHttp = transport instanceof StreamableHTTPClientTransport;
  const client = new Client(
    { name: 'Sive', version: '1.0' },
    isStreamableHttp ? { versionNegotiation: { mode: 'auto' } } : {},
  );

  const close = async () => {
    if (isStreamableHttp) {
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
    if (timeout.aborted) throw new Error(i18n('errors.mcp.timeout'));
    throw new Error(i18n(config.command ? 'errors.mcp.proxyConnect' : 'errors.mcp.connect'));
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
    name: config.name,
    tools: available,
    close,
    async call({ name: tool, inputSchema, annotations }: Tool, args: Record<string, unknown>) {
      const checked = validator.getValidator(inputSchema as JsonSchemaType)(args);
      if (!checked.valid) throw new Error(checked.errorMessage);
      if (!annotations?.readOnlyHint) {
        await confirmExecution(i18n('connections.mcp.unverified'), { server: config.name, tool, args });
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
