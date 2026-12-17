import { describe, expect, it, vi } from "vitest";
import type { CheckResult, Monitor } from "@pulse/shared";
import { InMemoryMonitorRepository } from "../src/repository";
import { Scheduler } from "../src/scheduler";

const config = {
  name: "Example",
  url: "https://example.com",
  intervalSeconds: 60,
  timeoutMs: 1000,
  expectedStatus: 200,
};

const resultFor = (monitor: Monitor, at: Date): CheckResult => ({
  monitorId: monitor.id,
  status: "up",
  statusCode: 200,
  latencyMs: 10,
  error: null,
  checkedAt: at.toISOString(),
});

function setup() {
  let current = new Date("2026-01-01T00:00:00.000Z");
  const advance = (seconds: number) => {
    current = new Date(current.getTime() + seconds * 1000);
  };
  const repo = new InMemoryMonitorRepository();
  const runCheck = vi.fn(async (m: Monitor) => resultFor(m, current));
  const scheduler = new Scheduler(repo, runCheck, { now: () => current, onError: () => {} });
  return { repo, runCheck, scheduler, advance };
}

describe("Scheduler", () => {
  it("checks a never-checked monitor immediately", async () => {
    const { repo, runCheck, scheduler } = setup();
    await repo.createMonitor(config);

    await scheduler.tick();

    expect(runCheck).toHaveBeenCalledTimes(1);
  });

  it("waits for the interval before checking again", async () => {
    const { repo, runCheck, scheduler, advance } = setup();
    await repo.createMonitor(config);

    await scheduler.tick(); // t=0 -> runs
    advance(59);
    await scheduler.tick(); // t=59 -> not due
    expect(runCheck).toHaveBeenCalledTimes(1);

    advance(1);
    await scheduler.tick(); // t=60 -> due
    expect(runCheck).toHaveBeenCalledTimes(2);
  });

  it("never runs two checks for the same monitor at once", async () => {
    const { repo } = setup();
    const monitor = await repo.createMonitor(config);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slowCheck = vi.fn(async (m: Monitor) => {
      await gate;
      return resultFor(m, new Date());
    });
    const slowScheduler = new Scheduler(repo, slowCheck, { onError: () => {} });

    const first = slowScheduler.tick(); // starts the slow check
    await new Promise((r) => setTimeout(r, 0));
    await slowScheduler.tick(); // overlaps: must skip the in-flight monitor

    expect(slowCheck).toHaveBeenCalledTimes(1);
    release();
    await first;
    expect(await repo.getLatestCheck(monitor.id)).not.toBeNull();
  });

  it("keeps going when one check throws", async () => {
    const { repo } = setup();
    const bad = await repo.createMonitor({ ...config, name: "bad" });
    const good = await repo.createMonitor({ ...config, name: "good" });
    const onError = vi.fn();

    const scheduler = new Scheduler(
      repo,
      async (m) => {
        if (m.id === bad.id) throw new Error("boom");
        return resultFor(m, new Date());
      },
      { onError },
    );
    await scheduler.tick();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(await repo.getLatestCheck(good.id)).not.toBeNull();
    expect(await repo.getLatestCheck(bad.id)).toBeNull();
  });
});
