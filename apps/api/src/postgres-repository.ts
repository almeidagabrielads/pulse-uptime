import type { Pool } from "pg";
import type { CheckResult, Monitor, MonitorConfig } from "@pulse/shared";
import type { MonitorRepository } from "./repository";

interface MonitorRow {
  id: string;
  name: string;
  url: string;
  interval_seconds: number;
  timeout_ms: number;
  expected_status: number;
  created_at: Date;
}

interface CheckRow {
  monitor_id: string;
  status: "up" | "down";
  status_code: number | null;
  latency_ms: number;
  error: string | null;
  checked_at: Date;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const toMonitor = (r: MonitorRow): Monitor => ({
  id: r.id,
  name: r.name,
  url: r.url,
  intervalSeconds: r.interval_seconds,
  timeoutMs: r.timeout_ms,
  expectedStatus: r.expected_status,
  createdAt: r.created_at.toISOString(),
});

const toCheck = (r: CheckRow): CheckResult => ({
  monitorId: r.monitor_id,
  status: r.status,
  statusCode: r.status_code,
  latencyMs: r.latency_ms,
  error: r.error,
  checkedAt: r.checked_at.toISOString(),
});

const MONITOR_COLUMNS = "id, name, url, interval_seconds, timeout_ms, expected_status, created_at";
const CHECK_COLUMNS = "monitor_id, status, status_code, latency_ms, error, checked_at";

/**
 * Postgres implementation of the storage boundary (see docs/decisions/0001, 0003).
 * Unlike the in-memory version it keeps the full check history.
 */
export class PostgresMonitorRepository implements MonitorRepository {
  constructor(private readonly pool: Pool) {}

  async listMonitors(): Promise<Monitor[]> {
    const { rows } = await this.pool.query<MonitorRow>(
      `SELECT ${MONITOR_COLUMNS} FROM monitors ORDER BY created_at, id`,
    );
    return rows.map(toMonitor);
  }

  async getMonitor(id: string): Promise<Monitor | null> {
    if (!UUID.test(id)) return null; // a malformed id is "not found", not a 500
    const { rows } = await this.pool.query<MonitorRow>(`SELECT ${MONITOR_COLUMNS} FROM monitors WHERE id = $1`, [id]);
    return rows[0] ? toMonitor(rows[0]) : null;
  }

  async createMonitor(config: MonitorConfig): Promise<Monitor> {
    const { rows } = await this.pool.query<MonitorRow>(
      `INSERT INTO monitors (name, url, interval_seconds, timeout_ms, expected_status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${MONITOR_COLUMNS}`,
      [config.name, config.url, config.intervalSeconds, config.timeoutMs, config.expectedStatus],
    );
    return toMonitor(rows[0]!);
  }

  async deleteMonitor(id: string): Promise<boolean> {
    if (!UUID.test(id)) return false;
    const res = await this.pool.query("DELETE FROM monitors WHERE id = $1", [id]); // checks cascade
    return (res.rowCount ?? 0) > 0;
  }

  async addCheck(result: CheckResult): Promise<void> {
    // A check can finish after its monitor was deleted: insert nothing instead of
    // violating the foreign key (same behavior as the in-memory repository).
    await this.pool.query(
      `INSERT INTO checks (monitor_id, status, status_code, latency_ms, error, checked_at)
       SELECT $1::uuid, $2, $3, $4, $5, $6
       WHERE EXISTS (SELECT 1 FROM monitors WHERE id = $1::uuid)`,
      [
        result.monitorId,
        result.status,
        result.statusCode,
        Math.round(result.latencyMs),
        result.error,
        result.checkedAt,
      ],
    );
  }

  async getLatestCheck(monitorId: string): Promise<CheckResult | null> {
    return (await this.listChecks(monitorId, 1))[0] ?? null;
  }

  async listChecks(monitorId: string, limit: number): Promise<CheckResult[]> {
    if (!UUID.test(monitorId)) return [];
    const { rows } = await this.pool.query<CheckRow>(
      `SELECT ${CHECK_COLUMNS} FROM checks
       WHERE monitor_id = $1
       ORDER BY checked_at DESC, id DESC
       LIMIT $2`,
      [monitorId, limit],
    );
    return rows.map(toCheck);
  }
}
