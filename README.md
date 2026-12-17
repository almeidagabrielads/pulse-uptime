# Pulse

Uptime monitoring with a clean dashboard and (soon) a public status page.
Built as a TypeScript monorepo: React on the front, Node on the back.

> Status: early. The monitoring core works end to end; persistence, incidents and the public page are next. See the [roadmap](#roadmap).

## What it does today

- Create HTTP monitors (URL, interval, timeout, expected status code)
- A scheduler checks each monitor when it is due and records latency and errors
- A dashboard shows live state for every monitor and refreshes automatically

## Architecture

```
apps/web         React + Vite dashboard
apps/api         Fastify API + scheduler + HTTP checker
packages/shared  Zod schemas and types used by both sides
```

Key design points:

- **Shared contract.** Validation schemas live in `packages/shared`, so the API and the UI agree on the same rules and types.
- **Storage behind an interface.** `MonitorRepository` has in-memory and PostgreSQL implementations; the API and scheduler only know the interface ([ADR 0001](docs/decisions/0001-repository-interface.md), [ADR 0003](docs/decisions/0003-postgres-persistence.md)).
- **Scheduler that cannot pile up.** A monitor is never checked concurrently with itself, even when the endpoint is slow ([ADR 0002](docs/decisions/0002-polling-scheduler.md)).
- **The checker never throws.** Network errors, timeouts and unexpected statuses all become a `down` result with a readable reason.

## Run it

Requires Node 20+ and pnpm.

```bash
pnpm install
docker compose up -d                                              # Postgres only
export DATABASE_URL=postgres://pulse:pulse@localhost:5432/pulse   # see .env.example
pnpm dev          # API on :3001 (migrates on boot), web on :5173
pnpm test         # API unit and route tests
pnpm typecheck
```

Without `DATABASE_URL` the API falls back to in-memory storage (data resets on restart).
Migrations live in `apps/api/migrations`; run them manually with `pnpm --filter @pulse/api migrate`.
The Postgres repository tests run only when `TEST_DATABASE_URL` points at a throwaway database.

## Roadmap

- [x] Monitors CRUD, HTTP checker, scheduler, dashboard
- [x] PostgreSQL persistence (migrations, repository implementation)
- [ ] Uptime percentage and latency charts per monitor
- [ ] Automatic incidents with consecutive-failure threshold
- [ ] Public status page with live updates (SSE)
- [ ] Webhook and email alerts without duplicates
- [ ] CI deploy, live demo (Docker Compose for Postgres is done)

## Known limitations

- Check history is never pruned in Postgres; retention/rollup is still to do.
- Monitors accept any http(s) URL, including private addresses. Before exposing this publicly, outbound checks must block internal IP ranges to avoid SSRF.
