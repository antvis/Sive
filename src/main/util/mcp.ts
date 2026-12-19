import {
  Client,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  type JsonSchemaType,
  type Tool,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv';
import { shellPath } from 'shell-path';
import { z } from 'zod';
import { i18n } from './i18n';

const serverSchema = z.strictObject({
  command: z.string().trim().min(1).optional(),
  args: z.array(z.string()).optional(),
  type: z
    .preprocess(
      (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
      z.enum(['sse', 'http', 'stdio']).optional(),
    ),
  url: z.url({ protocol: /^https?$/ }).optional(),
  headers: z.record(z.string(), z.string()).optional(),
});

const singleServerSchema = z
  .record(z.string(), z.unknown())
  .transform((servers) => Object.entries(servers))
  .refine((entries) => entries.length === 1);

export function parseConfig(json: string) {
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
  const { command, args, headers, type } = server.data;
  const url = server.data.url ? new URL(server.data.url) : undefined;
  if (url?.username || url?.password || url?.hash) throw new Error(i18n('errors.mcp.config'));
  const protocol = type === 'sse' || (!type && url && /\/sse\/?$/.test(url.pathname)) ? 'SSE' : 'HTTP';
  if (command) {
    // Do not expose credentials from custom headers in process arguments.
    if (Object.keys(headers ?? {}).length) throw new Error(i18n('errors.mcp.config'));
    return {
      command,
      args: args ?? (url ? [url.href] : []),
      protocol: url ? protocol : 'stdio',
      name: name.trim() || url?.hostname || command,
    } as const;
  }
  if (!url || args?.length || type === 'stdio') throw new Error(i18n('errors.mcp.config'));
  return { url, headers, protocol, name: name.trim() || url.hostname } as const;
}

export function mcpConnectionInfo(json: string) {
  try {
    const { command, protocol } = parseConfig(json);
    return { proxy: Boolean(command) && protocol !== 'stdio', protocol };
  } catch {
    // An outdated connection must not prevent the rest of the workspace from loading.
    return undefined;
  }
}

async function createTransport(config: ReturnType<typeof parseConfig>) {
  const { command, args, protocol, url, headers } = config;
  if (command !== undefined) {
    return new StdioClientTransport({
      command,
      args,
      env: process.platform === 'darwin' ? { PATH: await shellPath() } : undefined,
      stderr: 'ignore',
    });
  }
  const options = {
    requestInit: { headers },
    fetch: (resource: string | URL, init?: RequestInit) =>
      fetch(resource, {
        ...init,
        redirect: 'error',
        signal: init?.method === 'DELETE' ? AbortSignal.timeout(3000) : init?.signal,
      }),
  };
  return protocol === 'SSE'
    ? new SSEClientTransport(url, options)
    : new StreamableHTTPClientTransport(url, options);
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
    throw new Error(i18n(config.command ? 'errors.mcp.commandConnect' : 'errors.mcp.connect'));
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
    async call({ name: tool, inputSchema }: Tool, args: Record<string, unknown>) {
      const checked = validator.getValidator(inputSchema as JsonSchemaType)(args);
      if (!checked.valid) throw new Error(checked.errorMessage);
      signal?.throwIfAborted();
      const result = await client.callTool({ name: tool, arguments: args }, { signal }).catch(() => {
        throw new Error(i18n('errors.mcp.tool'));
      });
      if (result.isError) throw new Error(i18n('errors.mcp.tool'));
      return result;
    },
  };
}
