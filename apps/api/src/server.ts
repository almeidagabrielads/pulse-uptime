import pg from "pg";
import { buildApp } from "./app";
import { performCheck } from "./checker";
import { migrate } from "./db/migrate";
import { PostgresMonitorRepository } from "./postgres-repository";
import { InMemoryMonitorRepository, type MonitorRepository } from "./repository";
import { Scheduler } from "./scheduler";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";

// With DATABASE_URL we persist to Postgres (migrating on boot); without it, in-memory.
const databaseUrl = process.env.DATABASE_URL;
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl }) : undefined;
if (pool) await migrate(pool);

const repo: MonitorRepository = pool ? new PostgresMonitorRepository(pool) : new InMemoryMonitorRepository();
const app = buildApp({ repo, logger: true });
if (!pool) app.log.warn("DATABASE_URL not set: using in-memory storage, data is lost on restart");
const scheduler = new Scheduler(repo, (monitor) => performCheck(monitor), {
  onError: (err) => app.log.error(err),
});

async function shutdown(signal: string) {
  app.log.info(`${signal} received, shutting down`);
  scheduler.stop();
  await app.close();
  await pool?.end();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ port, host });
scheduler.start();
