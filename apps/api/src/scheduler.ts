import type { CheckResult, Monitor } from "@pulse/shared";
import type { MonitorRepository } from "./repository";

export interface SchedulerOptions {
  /** How often we look for due monitors. Not the check interval itself. */
  tickMs?: number;
  now?: () => Date;
  onError?: (err: unknown) => void;
}

/**
 * Polls the repository and runs checks that are due.
 *
 * Guarantees:
 *  - a monitor is never checked concurrently with itself (in-flight guard),
 *    so a slow endpoint cannot pile up overlapping requests;
 *  - a never-checked monitor is due immediately;
 *  - one failing check does not affect the others.
 *
 * `tick()` is public so tests can drive time deterministically.
 */
export class Scheduler {
  private inFlight = new Set<string>();
  private timer: NodeJS.Timeout | undefined;
  private readonly tickMs: number;
  private readonly now: () => Date;
  private readonly onError: (err: unknown) => void;

  constructor(
    private readonly repo: MonitorRepository,
    private readonly runCheck: (monitor: Monitor) => Promise<CheckResult>,
    { tickMs = 1000, now = () => new Date(), onError = console.error }: SchedulerOptions = {},
  ) {
    this.tickMs = tickMs;
    this.now = now;
    this.onError = onError;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick().catch(this.onError), this.tickMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async tick(): Promise<void> {
    const nowMs = this.now().getTime();
    const monitors = await this.repo.listMonitors();
    const due: Monitor[] = [];

    for (const monitor of monitors) {
      if (this.inFlight.has(monitor.id)) continue;
      const last = await this.repo.getLatestCheck(monitor.id);
      const isDue = !last || nowMs - Date.parse(last.checkedAt) >= monitor.intervalSeconds * 1000;
      if (isDue) due.push(monitor);
    }

    await Promise.allSettled(due.map((monitor) => this.runOne(monitor)));
  }

  private async runOne(monitor: Monitor): Promise<void> {
    this.inFlight.add(monitor.id);
    try {
      const result = await this.runCheck(monitor);
      await this.repo.addCheck(result);
    } catch (err) {
      this.onError(err);
    } finally {
      this.inFlight.delete(monitor.id);
    }
  }
}
