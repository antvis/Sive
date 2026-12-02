import { and, desc, eq, isNull } from 'drizzle-orm';
import type { SqlCollection } from '@shared/sql-collection';
import { sqlCollections } from '../schema/sql-collections';
import type { DBConnection } from './db-connection';

export class SqlCollectionRepo {
  constructor(private database: DBConnection) {}

  list(datasetId: string) {
    return this.database.connection
      .select()
      .from(sqlCollections)
      .where(and(eq(sqlCollections.datasetId, datasetId), isNull(sqlCollections.deletedAt)))
      .orderBy(desc(sqlCollections.updatedAt), sqlCollections.id)
      .all();
  }

  get(datasetId: string, id: string) {
    return this.database.connection
      .select()
      .from(sqlCollections)
      .where(
        and(
          eq(sqlCollections.datasetId, datasetId),
          eq(sqlCollections.id, id),
          isNull(sqlCollections.deletedAt),
        ),
      )
      .get();
  }

  save(value: SqlCollection) {
    return this.database.connection
      .insert(sqlCollections)
      .values(value)
      .onConflictDoUpdate({
        target: sqlCollections.id,
        set: { name: value.name, sql: value.sql, updatedAt: value.updatedAt },
        setWhere: isNull(sqlCollections.deletedAt),
      })
      .returning()
      .get();
  }

  remove(datasetId: string, id: string) {
    const now = new Date().toISOString();
    this.database.connection
      .update(sqlCollections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(sqlCollections.datasetId, datasetId),
          eq(sqlCollections.id, id),
          isNull(sqlCollections.deletedAt),
        ),
      )
      .run();
  }

  removeByDatasetId(datasetId: string) {
    const now = new Date().toISOString();
    this.database.connection
      .update(sqlCollections)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(sqlCollections.datasetId, datasetId), isNull(sqlCollections.deletedAt)))
      .run();
  }
}
