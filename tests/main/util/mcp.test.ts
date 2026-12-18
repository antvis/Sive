import { describe, expect, it } from 'vitest';
import { i18n } from '../../../src/main/util/i18n';
import { mcpConnectionInfo, parseConfig } from '../../../src/main/util/mcp';

const oversized = JSON.stringify({ command: 'npx', args: ['x'.repeat(70_000)] });

describe('mcp parseConfig', () => {
  it('parses a plain stdio server', () => {
    expect(parseConfig(JSON.stringify({ command: 'npx', args: ['-y', 'server'] }))).toEqual({
      command: 'npx',
      args: ['-y', 'server'],
      protocol: 'stdio',
      name: 'npx',
    });
  });

  it('parses a single server wrapped in mcpServers', () => {
    const config = parseConfig(
      JSON.stringify({ mcpServers: { sales: { command: 'node', args: ['main.js'] } } }),
    );
    expect(config.name).toBe('sales');
    expect(config.protocol).toBe('stdio');
  });

  it('rejects multiple servers in mcpServers', () => {
    const json = JSON.stringify({
      mcpServers: { a: { command: 'a' }, b: { command: 'b' } },
    });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.single'));
  });

  it('rejects invalid JSON and oversized configs', () => {
    expect(() => parseConfig('{oops')).toThrow(i18n('errors.mcp.json'));
    expect(() => parseConfig(oversized)).toThrow(i18n('errors.mcp.config'));
  });

  it('rejects URLs with embedded credentials', () => {
    const json = JSON.stringify({ url: 'https://user:secret@example.com/mcp' });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.config'));
  });

  it('rejects command servers with custom headers', () => {
    const json = JSON.stringify({
      command: 'npx',
      headers: { Authorization: 'Bearer token' },
    });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.config'));
  });

  it('rejects remote servers that also pass args', () => {
    const json = JSON.stringify({ url: 'https://example.com/mcp', args: ['x'] });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.config'));
  });

  it('rejects stdio type without a command', () => {
    const json = JSON.stringify({ type: 'stdio', url: 'https://example.com/mcp' });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.config'));
  });

  it('detects SSE from an explicit type or an /sse URL suffix', () => {
    expect(parseConfig(JSON.stringify({ url: 'https://example.com/mcp', type: 'sse' })).protocol).toBe('SSE');
    expect(parseConfig(JSON.stringify({ url: 'https://example.com/sse' })).protocol).toBe('SSE');
    expect(parseConfig(JSON.stringify({ url: 'https://example.com/mcp' })).protocol).toBe('HTTP');
  });

  it('falls back to the URL as a stdio argument when command and url are combined', () => {
    // Current behavior: the URL is appended as a command argument and the
    // reported protocol stays remote even though the transport is stdio.
    const config = parseConfig(JSON.stringify({ command: 'npx', url: 'https://example.com/mcp' }));
    expect(config.args).toEqual(['https://example.com/mcp']);
    expect(config.protocol).not.toBe('stdio');
  });

  it('rejects a misspelled type instead of silently downgrading', () => {
    // type is enum-validated again (see #201); unknown values fail fast.
    const json = JSON.stringify({ url: 'https://example.com/mcp', type: 'ssee' });
    expect(() => parseConfig(json)).toThrow(i18n('errors.mcp.config'));
  });

  it('accepts the type case-insensitively', () => {
    const config = parseConfig(JSON.stringify({ url: 'https://example.com/mcp', type: 'SSE' }));
    expect(config.protocol).toBe('SSE');
  });

  it('reports connection info and stays silent on broken configs', () => {
    expect(mcpConnectionInfo(JSON.stringify({ command: 'npx' }))).toEqual({
      proxy: false,
      protocol: 'stdio',
    });
    expect(mcpConnectionInfo('{oops')).toBeUndefined();
  });
});
