# 0003. PostgreSQL persistence with plain SQL migrations

## Context
ADR 0001 left room for a database behind `MonitorRepository`. Data was lost on every restart, and later features (uptime %, incidents, the public page) need durable history.

## Decision
- `PostgresMonitorRepository` implements the existing interface using `pg` and hand-written SQL. The API and scheduler are unchanged.
- Migrations are numbered `.sql` files in `apps/api/migrations`, applied in order by a ~40-line runner (`src/db/migrate.ts`). Each runs in a transaction and is recorded in `schema_migrations`; an advisory lock serializes concurrent runners.
- `server.ts` picks the implementation from `DATABASE_URL` and migrates on boot. Without it, the in-memory repository is used (handy for tests and quick demos).
- `docker-compose.yml` runs only Postgres for local development.

## Alternatives considered
- **ORM or query builder (Prisma, Drizzle, Kysely).** More tooling than a four-method-per-table repository needs. Revisit if queries multiply (uptime aggregations, incidents).
- **A migration library (node-pg-migrate, etc.).** Reasonable, but the runner is small and has no down-migrations to maintain. Forward-only: fix mistakes with a new file.

## Consequences
- Unlike the in-memory version, the full check history is kept (no 1000-check cap). Retention or rollup will be needed eventually.
- Malformed ids are "not found" rather than a database error.
- A check finishing after its monitor was deleted is dropped, matching the in-memory behavior.
- Migrating on boot is fine for one instance; with several, the advisory lock keeps it safe.
- Repository tests need a real database: set `TEST_DATABASE_URL` (they are skipped otherwise). They drop and recreate the tables.
