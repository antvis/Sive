import { describe, expect, it } from 'vitest';
import { sourceEngine } from '../../../src/main/util/engine';
import type { DataSourceConfig } from '@shared/schema';

describe('sourceEngine', () => {
  it('routes sqlserver to its dedicated engine', () => {
    const source: DataSourceConfig = {
      type: 'sqlserver',
      options: { host: 'localhost', database: 'db', user: 'u', password: 'p' },
    };
    expect(sourceEngine(source)).toEqual({ type: 'sqlserver' });
  });

  it('routes clickhouse and supabase to their dedicated engines', () => {
    expect(
      sourceEngine({ type: 'clickhouse', options: { url: 'http://localhost:8123', database: 'default', username: 'default' } }),
    ).toEqual({ type: 'clickhouse' });
    expect(sourceEngine({ type: 'supabase', options: { projectRef: 'abc', accessToken: 't' } })).toEqual({
      type: 'supabase',
    });
  });

  it('keeps mysql-protocol and document sources on the DuckDB engine', () => {
    const duckdb = { type: 'duckdb' as const, memoryLimit: '1GB', threads: 1, queryTimeoutMs: 30000, maxTempDirectorySize: '1GB' };
    expect(sourceEngine({ type: 'starrocks', options: { host: 'localhost', database: 'db' } })).toEqual(duckdb);
    expect(sourceEngine({ type: 'mysql', options: { host: 'localhost', database: 'db' } })).toEqual(duckdb);
    expect(sourceEngine({ type: 'mongodb', options: { host: 'localhost', database: 'db' } })).toEqual(duckdb);
  });
});
