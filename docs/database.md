# Database

## `SCRIBEWORKS_DB_CONNECTION`

An Npgsql connection string. When it is set, ScribeWorks uses PostgreSQL for application data and stores sign-in (data-protection) keys in the database, so several containers can share one database and a restart does not sign people out. When it is unset, the default is SQLite at `SCRIBEWORKS_DB_PATH` with keys in a folder beside that file — suitable for a single container with a persistent volume.

Example:

```text
Host=postgres;Port=5432;Database=scribeworks;Username=scribeworks;Password=replace-me
```

## Migrations

Pending migrations run automatically on startup. The database user must be able to create objects in its schema (typically `CREATE` on the schema).

The EF migrations history table is created in the first schema on the connection's PostgreSQL `Search Path` (same as `dotnet ef database update` with `SCRIBEWORKS_TEST_POSTGRES`). Set `Search Path` when you want objects in a non-`public` schema.

## Connection pooling and multiplexing

Do not set `Multiplexing=true` on `SCRIBEWORKS_DB_CONNECTION`. Startup runs migrations and PostgreSQL advisory locks on the open connection; multiplexing shares physical sessions across logical operations and breaks that session affinity. Ordinary pooling (`Pooling=true`, the default) is fine.

## Sign-in keys

On PostgreSQL, session-cookie encryption keys are stored in the `DataProtectionKeys` table. On SQLite, they remain in the keys folder next to the database file (`<db-path>-keys`).