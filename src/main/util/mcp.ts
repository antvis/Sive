import { Client, SSEClientTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { McpConnectionInput } from '@shared/mcp';
import { i18n } from './i18n';

async function resolveProxy(command: string) {
  const windows = process.platform === 'win32';
  const candidates: string[] = [];
  if (path.isAbsolute(command) && !command.startsWith('\\\\') && !command.startsWith('//'))
    candidates.push(command);
  else if (/^[\w][\w.-]*$/.test(command)) {
    const filename = windows && !command.toLowerCase().endsWith('.exe') ? `${command}.exe` : command;
    const dirs = [
      ...(process.env.PATH ?? '').split(path.delimiter),
      path.join(homedir(), `.${command}`),
      path.join(homedir(), '.local', 'bin'),
    ];
    for (const dir of dirs) if (path.isAbsolute(dir)) candidates.push(path.join(dir, filename));
  }
  for (const file of candidates) {
    try {
      const resolved = await realpath(file);
      if (windows && !resolved.toLowerCase().endsWith('.exe')) continue;
      if (!(await stat(resolved)).isFile()) continue;
      await access(resolved, constants.X_OK);
      return resolved;
    } catch {
      /* Try the next installation directory. */
    }
  }
  throw new Error(i18n('errors.mcp.proxyMissing', [command]));
}

export async function withMcpClient<T>(
  input: McpConnectionInput,
  version: string,
  confirmProxy: ((file: string) => Promise<boolean>) | undefined,
  action: (client: Client) => Promise<T>,
) {
  const url = new URL(input.url);
  const executable = input.transport === 'sse-proxy' ? await resolveProxy(input.command) : undefined;
  if (executable && !(await confirmProxy?.(executable))) return null;
  const handshake = new AbortController();
  const deadline = handshake.signal;
  const timer = setTimeout(() => handshake.abort(), 10000);
  let connected = false;
  let responseStatus: number | undefined;
  const options = {
    fetch: async (resource: string | URL, init?: RequestInit) => {
      const limit = init?.method === 'DELETE' ? AbortSignal.timeout(3000) : deadline;
      const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
      responseStatus = undefined;
      const response = await fetch(resource, { ...init, signal, redirect: 'error' });
      responseStatus = response.status;
      return response;
    },
  };
  const transport = executable
    ? new StdioClientTransport({ command: executable, args: [input.url, '-t SSE'], stderr: 'ignore' })
    : input.transport === 'sse'
      ? new SSEClientTransport(url, options)
      : new StreamableHTTPClientTransport(url, options);
  const client = new Client(
    { name: 'Sive', version },
    input.transport === 'streamable-http' ? { versionNegotiation: { mode: 'auto' } } : {},
  );
  try {
    // An SSE endpoint can open its stream without ever announcing the POST endpoint.
    await Promise.race([
      client.connect(transport, { signal: deadline }),
      new Promise<never>((_, reject) =>
        deadline.addEventListener('abort', () => reject(deadline.reason), { once: true }),
      ),
    ]);
    connected = true;
    clearTimeout(timer);
    return await action(client);
  } catch (error) {
    if (connected) throw error;
    if (deadline.aborted) throw new Error(i18n('errors.mcp.timeout'));
    if (responseStatus === 401) throw new Error(i18n('errors.mcp.unauthorized'));
    if (responseStatus === 403) throw new Error(i18n('errors.mcp.denied'));
    if (executable) throw new Error(i18n('errors.mcp.proxyFailed'));
    throw new Error(i18n('errors.mcp.failed'));
  } finally {
    clearTimeout(timer);
    if (transport instanceof StreamableHTTPClientTransport && transport.sessionId) {
      await transport.terminateSession().catch(() => {});
    }
    await client.close().catch(() => {});
  }
}

export async function testMcpConnection(
  input: McpConnectionInput,
  version: string,
  confirmProxy?: (file: string) => Promise<boolean>,
) {
  return (await withMcpClient(input, version, confirmProxy, async () => true)) === true;
}
