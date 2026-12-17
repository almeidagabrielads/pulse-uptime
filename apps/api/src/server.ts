import { buildApp } from "./app";
import { performCheck } from "./checker";
import { InMemoryMonitorRepository } from "./repository";
import { Scheduler } from "./scheduler";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";

const repo = new InMemoryMonitorRepository();
const app = buildApp({ repo, logger: true });
const scheduler = new Scheduler(repo, (monitor) => performCheck(monitor), {
  onError: (err) => app.log.error(err),
});

async function shutdown(signal: string) {
  app.log.info(`${signal} received, shutting down`);
  scheduler.stop();
  await app.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ port, host });
scheduler.start();
