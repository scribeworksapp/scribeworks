# Database

## `SCRIBEWORKS_DB_CONNECTION`

An Npgsql connection string. When it is set, ScribeWorks uses PostgreSQL for application data and stores sign-in (data-protection) keys in the database, so several containers can share one database and a restart does not sign people out. When it is unset, the default is SQLite at `SCRIBEWORKS_DB_PATH` with keys in a folder beside that file — suitable for a single container with a persistent volume.

Example:

```text
Host=postgres;Port=5432;Database=scribeworks;Username=scribeworks;Password=replace-me
```

## Migrations

Pending migrations run automatically on startup. The database user must be able to create objects in its schema (typically `CREATE` on the schema).

## Sign-in keys

On PostgreSQL, session-cookie encryption keys are stored in the `DataProtectionKeys` table. On SQLite, they remain in the keys folder next to the database file (`<db-path>-keys`).