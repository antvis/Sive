import { and, desc, eq, isNull } from 'drizzle-orm';
import type { SavedQuery } from '@shared/query';
import { queries } from '../schema/queries';
import type { DBConnection } from './db-connection';

export class QueryRepo {
  constructor(private database: DBConnection) {}

  list(datasetId: string) {
    return this.database.connection
      .select()
      .from(queries)
      .where(and(eq(queries.datasetId, datasetId), isNull(queries.deletedAt)))
      .orderBy(desc(queries.updatedAt), queries.id)
      .all();
  }

  get(datasetId: string, id: string) {
    return this.database.connection
      .select()
      .from(queries)
      .where(and(eq(queries.datasetId, datasetId), eq(queries.id, id), isNull(queries.deletedAt)))
      .get();
  }

  save(value: SavedQuery) {
    return this.database.connection
      .insert(queries)
      .values(value)
      .onConflictDoUpdate({
        target: queries.id,
        set: { name: value.name, sql: value.sql, updatedAt: value.updatedAt },
        setWhere: isNull(queries.deletedAt),
      })
      .returning()
      .get();
  }

  remove(datasetId: string, id: string) {
    const now = new Date().toISOString();
    this.database.connection
      .update(queries)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(queries.datasetId, datasetId), eq(queries.id, id), isNull(queries.deletedAt)))
      .run();
  }

  removeByDatasetId(datasetId: string) {
    const now = new Date().toISOString();
    this.database.connection
      .update(queries)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(queries.datasetId, datasetId), isNull(queries.deletedAt)))
      .run();
  }
}
