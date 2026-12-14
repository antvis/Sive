import { DEFAULT_PREFERENCES } from '../../../src/shared/api';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { mcpConnectionInput } from '../../../src/shared/mcp';
import { mcpResultKind, mcpRowTarget, parseProxySetup } from '../../../src/renderer/utils/mcp';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { McpService } from '../../../src/main/services/mcp';
import * as mcpClient from '../../../src/main/util/mcp';
import type { Client } from '@modelcontextprotocol/client';
import { createRepositories } from '../../../src/main/db/repository';
import { SettingsService } from '../../../src/main/services/settings';
import { createTestDb } from '../../helpers/db';

async function createMcpService() {
  const db = await createTestDb();
  onTestFinished(() => db.close());
  return new McpService(db.database, createRepositories(db.database));
}

describe('MCP data import', () => {
  const access = { owner: 1, version: '1', confirmProxy: async () => false };
  const close = vi.fn(async () => {});
  const callTool = vi.fn<Client['callTool']>();
  let service: McpService;
  let id: string;

  beforeEach(async () => {
    service = await createMcpService();
    id = service.save({ name: 'Example', transport: 'sse', url: 'https://example.test/sse' }).id;
    const client = {
      callTool: callTool.mockReset(),
      listTools: async () => ({
        tools: [{ name: 'retrieve_assets' }, { name: 'get_edit', annotations: { readOnlyHint: false } }],
      }),
    } as unknown as Client;
    const spy = vi.spyOn(mcpClient, 'openMcpClient').mockResolvedValue({ client, close: close.mockClear() });
    await service.listTools(id, access);
    return () => {
      service.closeImport(access.owner);
      spy.mockRestore();
    };
  });

  async function fetchResult(response: Awaited<ReturnType<Client['callTool']>>) {
    callTool.mockResolvedValueOnce(response);
    const result = await service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true);
    if (!result) throw new Error('Expected MCP data');
    return result;
  }

  it('preserves complementary text and structured results without duplicating mirrored records', async () => {
    const rows = [{ total: 5 }];
    const note = 'Only the selected partition was read.';
    const result = await fetchResult({
      structuredContent: { rows },
      content: [
        { type: 'text', text: JSON.stringify(rows) },
        { type: 'text', text: note },
        { type: 'text', text: '[{"schema":"v1"}]' },
      ],
    });
    expect(result.tables.map((t) => t.rows)).toEqual([rows, [{ schema: 'v1' }]]);
    expect(result.responseText).toContain(note);
    expect(result.responseText).toContain(JSON.stringify({ rows }));
  });

  it('offers targeted row retrieval only for an explicit row reader with one string table parameter', () => {
    const reader = {
      name: 'readTableRows',
      description: '',
      inputSchema: { properties: { table_id: { type: 'string' }, limit: { type: 'integer' } } },
    };
    expect(mcpRowTarget(reader)).toBe('table_id');
    expect(mcpResultKind(reader)).toBe('rows');
    expect(mcpResultKind({ ...reader, name: 'search_assets' })).toBe('catalog');
    expect(mcpResultKind({ ...reader, name: 'get_count_of_rows' })).toBe('unknown');
    expect(mcpResultKind({ ...reader, inputSchema: { properties: { table_id: { type: 'number' } } } })).toBe(
      'unknown',
    );
    expect(
      mcpRowTarget({
        ...reader,
        inputSchema: { properties: { table_id: { type: 'string' }, table_name: { type: 'string' } } },
      }),
    ).toBeUndefined();
  });

  it('finds records inside serialized JSON without flattening text cells', async () => {
    const rows = [{ resource: '', knowledge: 'Example\n[1,2]' }];
    const encoded = JSON.stringify(JSON.stringify({ notes: rows }));
    const result = await fetchResult({ content: [], structuredContent: { result: encoded } });
    expect(result.tables).toEqual([{ path: '$["result"]["notes"]', rows }]);
  });

  it('checks text blocks when the structured response contains no rows', async () => {
    const rows = [{ total: 7 }];
    const text = '```json\n' + JSON.stringify(rows) + '\n```';
    const result = await fetchResult({
      structuredContent: { status: 'ok' },
      content: [{ type: 'text', text }],
    });
    expect(result.tables[0]?.rows).toEqual(rows);
  });

  it('keeps the entire plain text response for explicit import, but not an empty result', async () => {
    const text = 'x'.repeat(5000) + '\nlast line';
    expect(await fetchResult({ content: [{ type: 'text', text }] })).toEqual({
      tables: [],
      responseText: text,
    });
    expect(await fetchResult({ content: [] })).toEqual({ tables: [], responseText: '' });
  });

  it('never calls a blocked or unconfirmed tool', async () => {
    const decline = vi.fn(async () => false);
    await expect(service.fetchData(id, 'get_edit', '{}', access.owner, decline)).rejects.toThrow();
    expect(decline).not.toHaveBeenCalled();
    await expect(service.fetchData(id, 'retrieve_assets', '{}', access.owner, decline)).resolves.toBeNull();
    expect(decline).toHaveBeenCalledOnce();
    expect(callTool).not.toHaveBeenCalled();
  });

  it('reuses discovery for refresh and fetch only within the active import window', async () => {
    await service.listTools(id, access);
    await fetchResult({ content: [] });
    expect(mcpClient.openMcpClient).toHaveBeenCalledOnce();
    await expect(service.fetchData(id, 'retrieve_assets', '{}', 2, async () => true)).rejects.toThrow();
    service.closeImport(access.owner, id);
    await expect(
      service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true),
    ).rejects.toThrow();
    expect(close).toHaveBeenCalledOnce();
    expect(callTool).toHaveBeenCalledOnce();
  });

  it('expires idle imports and allows a fresh discovery after canceling proxy access', async () => {
    vi.useFakeTimers();
    try {
      await service.listTools(id, access);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(close).toHaveBeenCalledOnce();
      await expect(
        service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true),
      ).rejects.toThrow();
      vi.mocked(mcpClient.openMcpClient).mockResolvedValueOnce(null);
      await expect(service.listTools(id, access)).resolves.toBeNull();
      await expect(service.listTools(id, access)).resolves.toHaveLength(1);
      expect(callTool).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not let cleanup of the previous connection close its replacement', async () => {
    const next = service.save({ name: 'New', transport: 'sse', url: 'https://example.test/other' });
    await service.listTools(next.id, access);
    service.closeImport(access.owner, id);
    expect(close).toHaveBeenCalledOnce();
    await expect(
      service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true),
    ).rejects.toThrow();
    await expect(service.listTools(next.id, access)).resolves.toHaveLength(1);
    expect(mcpClient.openMcpClient).toHaveBeenCalledTimes(2);
  });

  it('invalidates a session when its connection is edited or removed', async () => {
    service.save({ ...service.list()[0], name: 'Renamed' });
    await expect(
      service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true),
    ).rejects.toThrow();
    await service.listTools(id, access);
    service.remove(id);
    await expect(
      service.fetchData(id, 'retrieve_assets', '{}', access.owner, async () => true),
    ).rejects.toThrow();
    expect(close).toHaveBeenCalledTimes(2);
    expect(callTool).not.toHaveBeenCalled();
  });

  it('keeps returned tables separate and does not zip field samples into records', async () => {
    const result = await fetchResult({
      content: [],
      structuredContent: {
        rows: [{ region: 'A', total: 12 }],
        other: { rows: [{ region: 'B', total: 21 }] },
        samples: { region: ['A', 'B'], total: [12, 21] },
      },
    });
    expect(result.tables.map((t) => t.rows)).toEqual([
      [{ region: 'A', total: 12 }],
      [{ region: 'B', total: 21 }],
    ]);
    expect((await fetchResult({ content: [{ type: 'text', text: 'no records' }] })).tables).toEqual([]);
  });
});

describe('SettingsService', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;
  let service: SettingsService;

  beforeEach(async () => {
    testDb = await createTestDb();
    service = new SettingsService(testDb.database, createRepositories(testDb.database));
  });

  afterEach(() => testDb.close());

  it('returns default preferences', () => {
    expect(service.getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps manually configured MCP connections local and separate from preferences', () => {
    const mcp = new McpService(testDb.database, createRepositories(testDb.database));
    const entry = mcp.save(
      mcpConnectionInput.parse({
        name: 'First',
        transport: 'sse',
        url: 'https://example.test/sse?catalog=A',
      }),
    );
    const updated = mcp.save({ ...entry, name: 'Edited' });
    const reopened = new McpService(testDb.database, createRepositories(testDb.database));
    expect(reopened.list()).toEqual([updated]);
    expect(reopened.listSources()).toEqual([{ id: entry.id, name: 'Edited' }]);
    expect(service.getPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(reopened.remove(entry.id)).toEqual([]);
    expect(() => mcp.save(updated)).toThrow();
    expect(mcp.list()).toEqual([]);
  });

  it.each([
    [undefined, 14],
    [12, 13],
    [13, 13],
    [14, 14],
    [16, 15],
    [18, 15],
    [20, 15],
  ])('loads a stored font size of %s as %s', (stored, expected) => {
    const now = new Date().toISOString();
    createRepositories(testDb.database).settings.insert({
      key: 'theme',
      value: { mode: 'dark', fontSize: stored },
      createdAt: now,
      updatedAt: now,
    });

    expect(service.getPreferences().theme).toEqual({ mode: 'dark', fontSize: expected });
  });

  it('saves preferences as separate JSON records', () => {
    service.savePreferences({
      language: 'en-US',
      theme: DEFAULT_PREFERENCES.theme,
      agent: { maxSteps: 15 },
      strategy: { type: 'loop', maxSteps: 6 },
      engine: { ...DEFAULT_PREFERENCES.engine, memoryLimit: '2GB' },
      diagnostics: { nativeCrashReporting: true },
      autoCheckUpdates: false,
    });

    const settings = createRepositories(testDb.database).settings;
    expect(settings.get('language')?.value).toBe('en-US');
    expect(settings.get('theme')?.value).toEqual(DEFAULT_PREFERENCES.theme);
    expect(settings.get('agent')?.value).toEqual({ maxSteps: 15 });
    expect(settings.get('strategy')?.value).toEqual({ type: 'loop', maxSteps: 6 });
    expect(settings.get('engine')?.value).toEqual({ ...DEFAULT_PREFERENCES.engine, memoryLimit: '2GB' });
    expect(settings.get('diagnostics')?.value).toEqual({ nativeCrashReporting: true });
    expect(settings.get('autoCheckUpdates')?.value).toBe(false);
    expect(service.getPreferences().autoCheckUpdates).toBe(false);
  });
});

describe('MCP JSON import', () => {
  const url = 'https://example.test/sse?catalog=A';
  const entry = { type: 'SSE', command: 'example-proxy', url };

  async function importConfig(input: string | Buffer) {
    const service = await createMcpService();
    const dir = await mkdtemp(path.join(tmpdir(), 'sive-mcp-config-'));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'connections.json');
    await writeFile(file, input);
    return service.importConfig(file);
  }

  it('reads a UTF-8 JSON file into unsaved connection drafts and enforces the size limit', async () => {
    const text =
      '\uFEFF' +
      JSON.stringify({
        mcpServers: { assets: entry, remote: { type: 'sse', url }, another: { type: 'http', url } },
      });
    expect(await importConfig(text)).toEqual([
      { name: 'assets', command: 'example-proxy', transport: 'sse-proxy', url },
      { name: 'remote', transport: 'sse', url },
      { name: 'another', transport: 'streamable-http', url },
    ]);
    await expect(importConfig(Buffer.alloc(1024 * 1024 + 1))).rejects.toThrow(/1 MiB/);
  });

  it.each(['not JSON', '{}', '{"mcpServers":{}}', '{"mcpServers":[]}'])(
    'rejects malformed or empty configurations: %s',
    async (text) => {
      await expect(importConfig(text)).rejects.toThrow();
    },
  );

  it.each([
    { args: ['ignored'] },
    { env: { EXAMPLE: 'unused' } },
    { type: 'http' },
    { url: 'file:///tmp/local' },
    { type: 'unsupported' },
  ])('rejects unsupported server settings rather than silently ignoring them', async (fields) => {
    const text = JSON.stringify({ mcpServers: { assets: { ...entry, ...fields } } });
    await expect(importConfig(text)).rejects.toThrow(/assets/);
  });
});

describe('MCP settings probe', () => {
  const { testMcpConnection } = mcpClient;
  const input = { name: 'Example', url: 'https://example.test/mcp', transport: 'streamable-http' } as const;
  afterEach(() => vi.unstubAllGlobals());

  it('imports only the supported local proxy command and preserves the URL query', () => {
    const setup =
      'claude mcp add --transport stdio assets -- example-proxy "https://example.test/sse?a=A&b=B" "-t SSE"';
    expect(parseProxySetup(setup)).toEqual({
      name: 'assets',
      transport: 'sse-proxy',
      command: 'example-proxy',
      url: 'https://example.test/sse?a=A&b=B',
    });
    expect(parseProxySetup(setup + ' --extra')).toBeUndefined();
    expect(parseProxySetup(setup.replace('example-proxy', '../example-proxy'))).toBeUndefined();
  });

  it('does not launch a proxy when its resolved path is not approved', async () => {
    const approve = vi.fn(async () => false);
    const connection = { ...input, transport: 'sse-proxy', command: process.execPath } as const;
    expect(await testMcpConnection(connection, '1', approve)).toBe(false);
    expect(approve).toHaveBeenCalledWith(await realpath(process.execPath));
  });

  it('offers a file selection hint when an installed proxy cannot be located', async () => {
    const approve = vi.fn(async () => true);
    await expect(
      testMcpConnection(
        { ...input, transport: 'sse-proxy', command: 'missing-sive-test-executable-73481' },
        '1',
        approve,
      ),
    ).rejects.toThrow(/文件夹|folder button/);
    expect(approve).not.toHaveBeenCalled();
  });

  it('rejects executable configuration, URL credentials, and non-local plain HTTP', () => {
    for (const fields of [
      { command: 'unused' },
      { url: 'https://user:secret@example.test' },
      { url: 'http://example.test' },
    ]) {
      expect(mcpConnectionInput.safeParse({ ...input, ...fields }).success).toBe(false);
    }
  });

  it.each(['sse', 'streamable-http'] as const)(
    'does not mistake HTTP 200 for a successful %s handshake',
    async (transport) => {
      vi.stubGlobal(
        'fetch',
        async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
      );
      await expect(testMcpConnection({ ...input, transport }, '1')).rejects.toThrow(
        /握手失败|handshake failed/,
      );
    },
  );

  it.each(['sse', 'streamable-http'] as const)('negotiates %s without invoking tools', async (transport) => {
    const methods: string[] = [];
    let sse: ReadableStreamDefaultController<Uint8Array>;

    const event = (text: string) => sse.enqueue(new TextEncoder().encode(text + '\n\n'));
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      if (init.method === 'GET' || !init.method) {
        if (transport !== 'sse') return new Response(null, { status: 405 });
        return new Response(
          new ReadableStream({
            start(controller) {
              sse = controller;
              event('event: endpoint\ndata: /messages');
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }
      const { id, method } = JSON.parse(String(init.body));
      methods.push(method);
      if (method === 'notifications/initialized') return new Response(null, { status: 202 });
      const reply = {
        jsonrpc: '2.0',
        id,
        ...(method === 'initialize'
          ? {
              result: {
                protocolVersion: '2025-11-25',
                capabilities: {},
                serverInfo: { name: 'fixture', version: '1' },
              },
            }
          : { error: { code: -32601, message: 'Method not found' } }),
      };
      if (transport !== 'sse') return Response.json(reply);
      event('data: ' + JSON.stringify(reply));
      return new Response(null, { status: 202 });
    });
    await testMcpConnection({ ...input, transport }, '1');
    expect(methods).toEqual([
      ...(transport === 'sse' ? [] : ['server/discover']),
      'initialize',
      'notifications/initialized',
    ]);
  });

  it.each(['sse', 'streamable-http'] as const)(
    'distinguishes authentication and access refusal for %s without exposing the response',
    async (transport) => {
      for (const status of [401, 403]) {
        vi.stubGlobal('fetch', async () => new Response('private details', { status }));
        const probe = testMcpConnection({ ...input, transport }, '1');
        await expect(probe).rejects.toThrow(`HTTP ${status}`);
        await expect(probe).rejects.not.toThrow(/private details|example\.test/);
      }
    },
  );
});
