# SQLite migrations

Each schema version has a numbered file in `migrations/`. The ordered registry
in `migrations/index.ts` is append-only. The first migration brings an empty or
unversioned (`user_version = 0`) database to version 1 using the frozen baseline
in `migrations/0001-initialize-workspace.ts`. Schema versions are independent of
the app version. A database with a newer schema is rejected rather than modified.
SQLite reserves [`PRAGMA user_version`](https://www.sqlite.org/pragma.html#pragma_user_version)
for application use.

When changing the schema:

1. Update the Drizzle definitions in `schema/`, add a numbered file such as
   `migrations/0003-add-column.ts`, and register it at the end of the list in
   `migrations/index.ts`. Do not edit or reorder shipped migrations.
2. Put the schema changes and any data backfill in the same step. The runner
   commits all pending changes and `user_version` together, or rolls them back.
3. Test upgrading a database at the previous schema version with existing rows,
   initializing a fresh database, and reopening after the upgrade.
