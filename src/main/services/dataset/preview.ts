import { stat } from 'node:fs/promises';
import { AVA, type DataSourceConfig as AvaSource } from '@antv/ava';
import type { DatasetRow } from '../../db/schema/datasets';
import { sourceEngine } from '../../util/engine';
import { checkLocalFile, localFilePath } from '../../util/localFile';
import log from '../../util/log';

const MAX_PREVIEWS = 2;
const IDLE_MS = 2 * 60 * 1000;

type Preview = {
  ava: AVA;
  version?: string;
  pending: Promise<void>;
  timer?: NodeJS.Timeout;
};

async function sourceVersion(dataset: DatasetRow) {
  const file = localFilePath(dataset.sourceConfig);
  if (!file) return dataset.updatedAt;
  await checkLocalFile(file);
  const { ino, size, mtimeMs } = await stat(file);
  return `${ino}:${size}:${mtimeMs}`;
}

export class PreviewCache {
  private entries = new Map<string, Preview>();

  private acquire({ id, sourceConfig }: DatasetRow) {
    const entry: Preview = this.entries.get(id) ?? {
      ava: new AVA({ llm: { model: 'preview-only' }, engine: sourceEngine(sourceConfig) }),
      pending: Promise.resolve(),
    };
    clearTimeout(entry.timer);
    this.entries.delete(id);
    this.entries.set(id, entry);
    if (this.entries.size > MAX_PREVIEWS) this.evict(this.entries.keys().next().value!);
    return entry;
  }

  async query(dataset: DatasetRow, sql: string, maxRows: number) {
    const { id, sourceConfig } = dataset;
    const entry = this.acquire(dataset);
    // Serialize loading and queries so a changed file never reloads under an active reader.
    const query = entry.pending.then(async () => {
      const version = await sourceVersion(dataset);
      if (entry.version !== version) {
        await entry.ava.source(sourceConfig as AvaSource);
        entry.version = version;
      }
      return entry.ava.query(sql, { maxRows });
    });
    const pending = query.then(
      () => {
        if (this.entries.get(id) === entry && entry.pending === pending) {
          entry.timer = setTimeout(() => this.evict(id), IDLE_MS).unref();
        }
      },
      () => {
        // Queued requests must reload, not inherit this query's error.
        entry.version = undefined;
        if (this.entries.get(id) === entry) this.evict(id);
      },
    );
    entry.pending = pending;
    return (await query).data;
  }

  evict(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    clearTimeout(entry.timer);
    // Detach immediately, but let requests already using this engine finish first.
    void entry.pending
      .then(() => entry.ava.dispose())
      .catch(() => log.warn('Failed to dispose preview engine.'));
  }

  clear() {
    for (const id of this.entries.keys()) this.evict(id);
  }
}
