import { randomUUID } from "node:crypto";
import type { CheckResult, Monitor, MonitorConfig } from "@pulse/shared";

/**
 * Storage boundary. The API and the scheduler only know this interface,
 * so the in-memory implementation can be swapped for Postgres later
 * without touching them (see docs/decisions/0001).
 */
export interface MonitorRepository {
  listMonitors(): Promise<Monitor[]>;
  getMonitor(id: string): Promise<Monitor | null>;
  createMonitor(config: MonitorConfig): Promise<Monitor>;
  deleteMonitor(id: string): Promise<boolean>;
  addCheck(result: CheckResult): Promise<void>;
  getLatestCheck(monitorId: string): Promise<CheckResult | null>;
  /** Most recent first. */
  listChecks(monitorId: string, limit: number): Promise<CheckResult[]>;
}

const MAX_CHECKS_PER_MONITOR = 1000;

export class InMemoryMonitorRepository implements MonitorRepository {
  private monitors = new Map<string, Monitor>();
  private checks = new Map<string, CheckResult[]>(); // oldest -> newest

  async listMonitors(): Promise<Monitor[]> {
    return [...this.monitors.values()];
  }

  async getMonitor(id: string): Promise<Monitor | null> {
    return this.monitors.get(id) ?? null;
  }

  async createMonitor(config: MonitorConfig): Promise<Monitor> {
    const monitor: Monitor = { ...config, id: randomUUID(), createdAt: new Date().toISOString() };
    this.monitors.set(monitor.id, monitor);
    return monitor;
  }

  async deleteMonitor(id: string): Promise<boolean> {
    this.checks.delete(id);
    return this.monitors.delete(id);
  }

  async addCheck(result: CheckResult): Promise<void> {
    // A check can finish after its monitor was deleted: drop it silently.
    if (!this.monitors.has(result.monitorId)) return;
    const list = this.checks.get(result.monitorId) ?? [];
    list.push(result);
    if (list.length > MAX_CHECKS_PER_MONITOR) list.shift();
    this.checks.set(result.monitorId, list);
  }

  async getLatestCheck(monitorId: string): Promise<CheckResult | null> {
    return this.checks.get(monitorId)?.at(-1) ?? null;
  }

  async listChecks(monitorId: string, limit: number): Promise<CheckResult[]> {
    return (this.checks.get(monitorId) ?? []).slice(-limit).reverse();
  }
}
