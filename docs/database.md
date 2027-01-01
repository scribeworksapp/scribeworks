# Database

The built-in [backups](backups.md) copy the database, SQLite or Postgres, and restoring it is described there.

## `SCRIBEWORKS_DB_CONNECTION`

PostgreSQL **17 or later** is required when this is set. Transcript search functions rely on the built-in `pg_c_utf8` collation for locale-independent Unicode folding and token boundaries.

An Npgsql connection string. When it is set, ScribeWorks uses PostgreSQL for application data and stores sign-in (data-protection) keys in the database, so several containers can share one database and a restart does not sign people out. When it is unset, the default is SQLite at `SCRIBEWORKS_DB_PATH` with keys in a folder beside that file — suitable for a single container with a persistent volume.

Example:

```text
Host=postgres;Port=5432;Database=scribeworks;Username=scribeworks;Password=replace-me
```

## Migrations

Pending migrations run automatically on startup. The database user must be able to create objects in its schema (typically `CREATE` on the schema).

The EF migrations history table is created in the first schema on the connection's PostgreSQL `Search Path` (same as `dotnet ef database update` with `SCRIBEWORKS_TEST_POSTGRES`). Set `Search Path` when you want objects in a non-`public` schema.

### Adding a migration

A schema change needs two migrations with the same name, one for SQLite and one for Postgres. `dotnet ef` finds two
contexts (`AppDbContext` and `PostgresAppDbContext`), so a plain `dotnet ef migrations add <Name>` stops with "More than one
DbContext was found". Name the context each time, and make the SQLite one first, because a migration name can exist only
once per assembly.

1. SQLite. Move `src/ScribeWorks.WebApi/Data/PostgresAppDbContextFactory.cs` out of the folder and unset
   `SCRIBEWORKS_TEST_POSTGRES`. Run
   `SCRIBEWORKS_DB_PATH=/tmp/x.db dotnet ef migrations add <Name> --context AppDbContext --project src/ScribeWorks.WebApi`,
   then move the file back. With the factory in place, `AppDbContext` stops with "SCRIBEWORKS_TEST_POSTGRES must be set to
   add Postgres migrations", and with the variable set the migration lands in the Postgres folder.
2. Postgres. Set `SCRIBEWORKS_TEST_POSTGRES` to any connection string (nothing connects to it) and run
   `dotnet ef migrations add <Name> --context PostgresAppDbContext --output-dir Migrations/Postgres --project src/ScribeWorks.WebApi`.

Dropping a column from `RecordingSegments` on SQLite with EF's `DropColumn` rebuilds the table and loses the triggers that keep
transcript search in step. Drop the column with plain SQL in the migration's `Down`, as the `RecordingLanguages` migration does.

## Connection pooling and multiplexing

Do not set `Multiplexing=true` on `SCRIBEWORKS_DB_CONNECTION`. Startup runs migrations and PostgreSQL advisory locks on the open connection; multiplexing shares physical sessions across logical operations and breaks that session affinity. Ordinary pooling (`Pooling=true`, the default) is fine.

## Sign-in keys

On PostgreSQL, session-cookie encryption keys are stored in the `DataProtectionKeys` table. On SQLite, they remain in the keys folder next to the database file (`<db-path>-keys`). Voice-print keys are never in the database on either provider; see [voice-profiles.md](voice-profiles.md).

## Search on Postgres

Agent transcript search on PostgreSQL mirrors SQLite FTS5 (`unicode61 remove_diacritics 2`) via SQL functions `scribeworks_search_*`. Indexing and query parsing share the same folding and separator rules, pinned to `pg_c_utf8` so behaviour does not depend on the database `LOCALE`.

Documented differences from SQLite FTS5 (see SCR-634 decisions D3–D5):

- **Long tokens:** terms longer than 2,046 bytes are skipped on the index so segment writes never fail; SQLite still indexes them.
- **Prefix queries:** a trailing `*` is not a prefix operator on either provider.
- **Thai symbol boundaries:** when Thai syllables are glued to a symbol (for example ฿), SQLite may split there differently from Postgres (D3).
- **Huge segments (D5):** word positions above 16,383 are stored at position 16,383 so late words stay searchable (rank for those words is approximate). If distinct terms would exceed PostgreSQL’s ~1 MB `tsvector` limit, terms are indexed in order until a safe byte budget and the rest are skipped — writes and backfill never fail on vector size.
- **Ranking:** results use `ts_rank_cd` with length normalisation, not FTS5 bm25; short-vs-long limit-1 regressions must still pass.
- **Combining marks in some scripts:** SQLite may return hits on substrings split at marks inside Arabic, Hebrew, Devanagari, or Thai words; Postgres keeps the full syllable/word token.
- **Greek and Cyrillic folding:** Postgres strips combining marks in the U+0300–U+036F range on index and query, so some queries match indexed text that SQLite would not fold the same way.