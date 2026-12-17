import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { InMemoryMonitorRepository } from "../src/repository";

let app: FastifyInstance;
let repo: InMemoryMonitorRepository;

beforeEach(() => {
  repo = new InMemoryMonitorRepository();
  app = buildApp({ repo });
});

const create = (payload: unknown) => app.inject({ method: "POST", url: "/api/monitors", payload: payload as object });

describe("monitors API", () => {
  it("creates a monitor applying defaults", async () => {
    const res = await create({ name: "Site", url: "https://example.com" });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      name: "Site",
      intervalSeconds: 60,
      timeoutMs: 10000,
      expectedStatus: 200,
      state: "unknown",
      lastCheck: null,
    });
  });

  it.each([
    ["empty name", { name: " ", url: "https://example.com" }],
    ["invalid url", { name: "x", url: "not a url" }],
    ["non-http scheme", { name: "x", url: "ftp://example.com" }],
    ["interval too low", { name: "x", url: "https://example.com", intervalSeconds: 1 }],
  ])("rejects %s with 400", async (_label, payload) => {
    const res = await create(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("validation_error");
  });

  it("lists monitors with their latest state", async () => {
    const m = await repo.createMonitor({
      name: "Site",
      url: "https://example.com",
      intervalSeconds: 60,
      timeoutMs: 1000,
      expectedStatus: 200,
    });
    await repo.addCheck({
      monitorId: m.id,
      status: "down",
      statusCode: 500,
      latencyMs: 120,
      error: "Expected 200, got 500",
      checkedAt: new Date().toISOString(),
    });

    const res = await app.inject({ method: "GET", url: "/api/monitors" });

    expect(res.json()).toHaveLength(1);
    expect(res.json()[0]).toMatchObject({ id: m.id, state: "down" });
  });

  it("returns 404 for unknown ids", async () => {
    expect((await app.inject({ method: "GET", url: "/api/monitors/nope" })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: "/api/monitors/nope" })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/monitors/nope/checks" })).statusCode).toBe(404);
  });

  it("deletes a monitor", async () => {
    const created = (await create({ name: "Site", url: "https://example.com" })).json();

    const del = await app.inject({ method: "DELETE", url: `/api/monitors/${created.id}` });
    expect(del.statusCode).toBe(204);

    const list = await app.inject({ method: "GET", url: "/api/monitors" });
    expect(list.json()).toEqual([]);
  });

  it("returns check history newest first, honouring limit", async () => {
    const m = await repo.createMonitor({
      name: "Site",
      url: "https://example.com",
      intervalSeconds: 60,
      timeoutMs: 1000,
      expectedStatus: 200,
    });
    for (let i = 1; i <= 3; i++) {
      await repo.addCheck({
        monitorId: m.id,
        status: "up",
        statusCode: 200,
        latencyMs: i,
        error: null,
        checkedAt: new Date(2026, 0, i).toISOString(),
      });
    }

    const res = await app.inject({ method: "GET", url: `/api/monitors/${m.id}/checks?limit=2` });

    expect(res.json().map((c: { latencyMs: number }) => c.latencyMs)).toEqual([3, 2]);
  });
});
