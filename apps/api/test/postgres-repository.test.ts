import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import type { CheckResult } from "@pulse/shared";
import { migrate } from "../src/db/migrate";
import { PostgresMonitorRepository } from "../src/postgres-repository";

// Needs a real database: set TEST_DATABASE_URL (see .env.example). Skipped otherwise.
// WARNING: the tables are dropped and recreated, point it at a throwaway database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("PostgresMonitorRepository", () => {
  let pool: pg.Pool;
  let repo: PostgresMonitorRepository;

  const config = { name: "Site", url: "https://example.com", intervalSeconds: 60, timeoutMs: 10_000, expectedStatus: 200 };
  const check = (monitorId: string, checkedAt: string, over: Partial<CheckResult> = {}): CheckResult => ({
    monitorId, status: "up", statusCode: 200, latencyMs: 42, error: null, checkedAt, ...over,
  });

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await pool.query("DROP TABLE IF EXISTS checks, monitors, schema_migrations CASCADE");
    await migrate(pool);
    repo = new PostgresMonitorRepository(pool);
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE checks, monitors CASCADE");
  });
  afterAll(async () => {
    await pool.end();
  });

  it("migrate is idempotent", async () => {
    expect(await migrate(pool)).toEqual([]);
  });

  it("creates, gets, lists and deletes monitors", async () => {
    const a = await repo.createMonitor(config);
    const b = await repo.createMonitor({ ...config, name: "Other" });

    expect(a).toMatchObject({ ...config, id: expect.any(String) });
    expect(Date.parse(a.createdAt)).not.toBeNaN();
    expect(await repo.getMonitor(a.id)).toEqual(a);
    expect((await repo.listMonitors()).map((m) => m.id)).toEqual([a.id, b.id]);
    expect(await repo.deleteMonitor(a.id)).toBe(true);
    expect(await repo.deleteMonitor(a.id)).toBe(false);
    expect(await repo.getMonitor(a.id)).toBeNull();
  });

  it("treats malformed or unknown ids as not found", async () => {
    expect(await repo.getMonitor("nope")).toBeNull();
    expect(await repo.deleteMonitor("nope")).toBe(false);
    expect(await repo.listChecks("nope", 10)).toEqual([]);
    expect(await repo.getMonitor("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("returns checks most recent first, honoring limit, and the latest one", async () => {
    const m = await repo.createMonitor(config);
    await repo.addCheck(check(m.id, "2026-01-01T00:00:00.000Z"));
    await repo.addCheck(check(m.id, "2026-01-01T00:02:00.000Z", { status: "down", statusCode: null, error: "timeout" }));
    await repo.addCheck(check(m.id, "2026-01-01T00:01:00.000Z"));

    const list = await repo.listChecks(m.id, 2);
    expect(list.map((c) => c.checkedAt)).toEqual(["2026-01-01T00:02:00.000Z", "2026-01-01T00:01:00.000Z"]);
    expect(list[0]).toMatchObject({ status: "down", statusCode: null, error: "timeout" });
    expect(await repo.getLatestCheck(m.id)).toEqual(list[0]);
  });

  it("has no latest check for a fresh monitor", async () => {
    const m = await repo.createMonitor(config);
    expect(await repo.getLatestCheck(m.id)).toBeNull();
  });

  it("silently drops a check for a deleted monitor", async () => {
    const m = await repo.createMonitor(config);
    await repo.deleteMonitor(m.id);
    await expect(repo.addCheck(check(m.id, "2026-01-01T00:00:00.000Z"))).resolves.toBeUndefined();
    expect((await pool.query("SELECT count(*)::int AS n FROM checks")).rows[0].n).toBe(0);
  });

  it("deleting a monitor removes its checks", async () => {
    const m = await repo.createMonitor(config);
    await repo.addCheck(check(m.id, "2026-01-01T00:00:00.000Z"));
    await repo.deleteMonitor(m.id);
    expect((await pool.query("SELECT count(*)::int AS n FROM checks")).rows[0].n).toBe(0);
  });

  it("rounds fractional latency", async () => {
    const m = await repo.createMonitor(config);
    await repo.addCheck(check(m.id, "2026-01-01T00:00:00.000Z", { latencyMs: 12.6 }));
    expect((await repo.getLatestCheck(m.id))?.latencyMs).toBe(13);
  });
});
