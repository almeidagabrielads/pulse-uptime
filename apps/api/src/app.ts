import Fastify, { type FastifyInstance } from "fastify";
import { createMonitorSchema, type Monitor, type MonitorView } from "@pulse/shared";
import type { MonitorRepository } from "./repository";

export interface AppDeps {
  repo: MonitorRepository;
  logger?: boolean;
}

export function buildApp({ repo, logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({ logger });

  const toView = async (monitor: Monitor): Promise<MonitorView> => {
    const lastCheck = await repo.getLatestCheck(monitor.id);
    return { ...monitor, lastCheck, state: lastCheck?.status ?? "unknown" };
  };

  app.get("/api/health", async () => ({ status: "ok" }));

  app.get("/api/monitors", async () => {
    const monitors = await repo.listMonitors();
    return Promise.all(monitors.map(toView));
  });

  app.post("/api/monitors", async (req, reply) => {
    const parsed = createMonitorSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "validation_error", issues: parsed.error.issues });
    }
    const monitor = await repo.createMonitor(parsed.data);
    return reply.code(201).send(await toView(monitor));
  });

  app.get<{ Params: { id: string } }>("/api/monitors/:id", async (req, reply) => {
    const monitor = await repo.getMonitor(req.params.id);
    if (!monitor) return reply.code(404).send({ error: "not_found" });
    return toView(monitor);
  });

  app.delete<{ Params: { id: string } }>("/api/monitors/:id", async (req, reply) => {
    const deleted = await repo.deleteMonitor(req.params.id);
    return deleted ? reply.code(204).send() : reply.code(404).send({ error: "not_found" });
  });

  app.get<{ Params: { id: string }; Querystring: { limit?: string } }>(
    "/api/monitors/:id/checks",
    async (req, reply) => {
      const monitor = await repo.getMonitor(req.params.id);
      if (!monitor) return reply.code(404).send({ error: "not_found" });
      const requested = Number.parseInt(req.query.limit ?? "50", 10);
      const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 500) : 50;
      return repo.listChecks(monitor.id, limit);
    },
  );

  return app;
}
