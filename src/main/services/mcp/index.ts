import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import type { Client } from '@modelcontextprotocol/client';
import { z } from 'zod';
import {
  mcpConnectionInput,
  type McpConnection,
  type McpConnectionInput,
  type McpDataResult,
  type McpDataTool,
} from '@shared/mcp';
import type { Repositories } from '../../db/repository';
import type { DBConnection } from '../../db/repository/db-connection';
import { i18n } from '../../util/i18n';
import { openMcpClient, testMcpConnection } from '../../util/mcp';

const CONNECTIONS_KEY = 'mcpConnections';
const MAX_CONFIG_BYTES = 1024 * 1024;

const config = z.object({ mcpServers: z.record(z.string(), z.unknown()) });
const server = z.strictObject({
  type: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['sse', 'http', 'streamable-http'])),
  url: z.string(),
  command: z.string().optional(),
});

type DataAccess = {
  owner: number;
  version: string;
  confirmProxy: (file: string, url: string) => Promise<boolean>;
};

type ImportSession = {
  connection: McpConnection;
  opening: ReturnType<typeof openMcpClient>;
  idle?: NodeJS.Timeout;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function parseMcpConfig(text: string) {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(i18n('errors.mcp.jsonSyntax'));
  }
  const document = config.safeParse(json);
  if (!document.success || !Object.keys(document.data.mcpServers).length)
    throw new Error(i18n('errors.mcp.jsonServers'));

  return Object.entries(document.data.mcpServers).map(([name, value]) => {
    const entry = server.safeParse(value);
    if (entry.success) {
      const { type, url, command } = entry.data;
      const transport =
        type === 'sse' && command !== undefined ? 'sse-proxy' : type === 'http' ? 'streamable-http' : type;
      const parsed = mcpConnectionInput.safeParse({
        name,
        transport,
        url,
        ...(command === undefined ? {} : { command }),
      });
      if (parsed.success) return parsed.data;
    }
    throw new Error(i18n('errors.mcp.jsonServer', [name.slice(0, 100)]));
  });
}

async function readMcpConfig(file: string) {
  let data: Buffer;
  try {
    if (!(await stat(file)).isFile()) throw new Error();
    // Read at most one extra byte to distinguish an oversized file from a valid one.
    data = await buffer(createReadStream(file, { end: MAX_CONFIG_BYTES }));
  } catch {
    throw new Error(i18n('errors.mcp.jsonRead'));
  }
  if (data.length > MAX_CONFIG_BYTES) throw new Error(i18n('errors.mcp.jsonSize'));
  return parseMcpConfig(data.toString('utf8'));
}

async function listDataTools(client: Client) {
  const { tools } = await client.listTools({}, { signal: AbortSignal.timeout(20000) });
  return tools.filter(({ name, annotations }) => {
    if (annotations?.destructiveHint || annotations?.readOnlyHint === false) return false;
    // Legacy servers may omit annotations. These candidates still require per-call consent.
    return (
      annotations?.readOnlyHint ||
      /^(get|list|search|retrieve|fetch|read|describe|lookup)(?:[_.-]|[A-Z]|$)/.test(name)
    );
  });
}

function parseMcpArguments(json: string) {
  try {
    const args: unknown = JSON.parse(json);
    if (isRecord(args)) return args;
  } catch {
    /* Use the same validation message for malformed JSON and non-objects. */
  }
  throw new Error(i18n('mcpData.invalidArgs'));
}

function extractMcpData(result: Awaited<ReturnType<Client['callTool']>>): McpDataResult {
  const texts = result.content.flatMap((item) => (item.type === 'text' ? [item.text] : []));
  if (result.isError) throw new Error(texts[0]?.slice(0, 1000) || i18n('mcpData.toolFailed'));
  const root = result.structuredContent;
  const structuredText = root === undefined ? '' : JSON.stringify(root);

  const text = texts.join('\n');
  const responseText = [structuredText, text === structuredText ? '' : text].filter(Boolean).join('\n\n');
  if (Buffer.byteLength(responseText) > 2 * 1024 * 1024) throw new Error(i18n('mcpData.tooLarge'));
  const tables: McpDataResult['tables'] = [];
  let structuredRows: Set<string> | undefined;

  const visit = (value: unknown, path: string, depth: number) => {
    if (depth > 12) return;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      const json = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(trimmed)?.[1] ?? trimmed;
      if (!['[', '{', '"'].some((start) => json.startsWith(start))) return;
      let decoded: unknown;
      try {
        decoded = JSON.parse(json);
      } catch {
        return;
      }
      visit(decoded, path, depth + 1);
    } else if (Array.isArray(value)) {
      if (value.length && value.every(isRecord) && value.some((row) => Object.keys(row).length)) {
        if (value.length > 10000) throw new Error(i18n('mcpData.tooLarge'));
        if (new Set(value.flatMap(Object.keys)).size > 256) throw new Error(i18n('mcpData.tooLarge'));
        const rows = value.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([key, cell]) => [
              key,
              cell !== null && typeof cell === 'object' ? JSON.stringify(cell) : cell,
            ]),
          ),
        );
        if (structuredRows?.has(JSON.stringify(rows))) return;
        if (tables.length >= 64) throw new Error(i18n('mcpData.tooLarge'));
        tables.push({ path, rows });
      }
    } else if (isRecord(value)) {
      for (const [key, child] of Object.entries(value))
        visit(child, `${path}[${JSON.stringify(key)}]`, depth + 1);
    }
  };
  if (root !== undefined) visit(root, '$', 0);
  // Some servers mirror structured records for text-only clients.
  if (tables.length && texts.length) structuredRows = new Set(tables.map((t) => JSON.stringify(t.rows)));
  texts.forEach((block, index) => {
    if (block !== structuredText)
      visit(block, root === undefined && texts.length === 1 ? '$' : `text[${index}]`, 0);
  });
  return { tables, responseText };
}

async function fetchMcpData(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  confirmUnverified: () => Promise<boolean>,
) {
  const definition = (await listDataTools(client)).find((item) => item.name === name);
  if (!definition) throw new Error(i18n('mcpData.unavailable'));
  if (!definition.annotations?.readOnlyHint && !(await confirmUnverified())) return null;
  return extractMcpData(
    await client.callTool({ name, arguments: args }, { signal: AbortSignal.timeout(60000) }),
  );
}

export class McpService {
  private sessions = new Map<number, ImportSession>();

  constructor(
    private database: DBConnection,
    private repositories: Repositories,
  ) {}

  readonly importConfig = readMcpConfig;

  readonly test = testMcpConnection;

  list(): McpConnection[] {
    return (this.repositories.settings.get(CONNECTIONS_KEY)?.value as McpConnection[] | undefined) ?? [];
  }

  listSources() {
    return this.list().map(({ id, name }) => ({ id, name }));
  }

  save(input: McpConnectionInput) {
    return this.database.write(() => {
      const connections = this.list();
      const entry = { ...input, id: input.id ?? randomUUID() };
      if (input.id) {
        const index = connections.findIndex(({ id }) => id === input.id);
        if (index < 0) throw new Error(i18n('errors.mcp.missing'));
        this.invalidate(input.id);
        connections[index] = entry;
      } else {
        connections.push(entry);
      }
      this.repositories.settings.set(CONNECTIONS_KEY, connections);
      return entry;
    });
  }

  remove(id: string) {
    this.invalidate(id);
    return this.database.write(() => {
      const next = this.list().filter((item) => item.id !== id);
      this.repositories.settings.set(CONNECTIONS_KEY, next);
      return next;
    });
  }

  private invalidate(id: string) {
    for (const owner of this.sessions.keys()) this.closeImport(owner, id);
  }

  closeImport(owner: number, id?: string) {
    const session = this.sessions.get(owner);
    if (!session || (id && session.connection.id !== id)) return;
    this.sessions.delete(owner);
    clearTimeout(session.idle);
    void session.opening.then((opened) => opened?.close()).catch(() => {});
  }

  private expireWhenIdle(owner: number, session: ImportSession) {
    if (this.sessions.get(owner) !== session) return;
    clearTimeout(session.idle);
    session.idle = setTimeout(() => this.closeImport(owner), 5 * 60_000);
    session.idle.unref();
  }

  async listTools(id: string, access: DataAccess): Promise<McpDataTool[] | null> {
    const { owner } = access;
    let session = this.sessions.get(owner);
    if (session?.connection.id !== id) {
      this.closeImport(owner);
      const connection = this.list().find((item) => item.id === id);
      if (!connection) throw new Error(i18n('errors.mcp.missing'));
      session = {
        connection,
        opening: openMcpClient(
          connection,
          access.version,
          async (file) =>
            this.sessions.get(owner) === session &&
            (await access.confirmProxy(file, connection.url)) &&
            this.sessions.get(owner) === session,
        ),
      };
      this.sessions.set(owner, session);
    }
    clearTimeout(session.idle);
    try {
      const opened = await session.opening;
      if (this.sessions.get(owner) !== session) return null;
      if (!opened) {
        this.closeImport(owner);
        return null;
      }
      const tools = await listDataTools(opened.client);
      if (this.sessions.get(owner) !== session) return null;
      this.expireWhenIdle(owner, session);
      return tools.map(({ name, description, inputSchema }) => ({
        name,
        description: description ?? '',
        inputSchema,
      }));
    } catch (cause) {
      if (this.sessions.get(owner) === session) this.closeImport(owner);
      throw cause;
    }
  }

  async fetchData(
    id: string,
    tool: string,
    json: string,
    owner: number,
    confirmUnverified: (name: string, args: Record<string, unknown>) => Promise<boolean>,
  ) {
    const args = parseMcpArguments(json);
    const session = this.sessions.get(owner);
    if (session?.connection.id !== id) throw new Error(i18n('mcpData.reconnect'));
    const opened = await session.opening;
    if (!opened || this.sessions.get(owner) !== session) return null;
    clearTimeout(session.idle);
    try {
      return await fetchMcpData(
        opened.client,
        tool,
        args,
        async () =>
          (await confirmUnverified(session.connection.name, args)) && this.sessions.get(owner) === session,
      );
    } finally {
      this.expireWhenIdle(owner, session);
    }
  }
}
