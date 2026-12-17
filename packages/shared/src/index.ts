import { z } from "zod";

/**
 * Contract shared by the API and the web app.
 * Runtime schemas live here so both sides validate the same rules.
 */

export const createMonitorSchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z
    .string()
    .url()
    // Only http(s): other schemes (file:, ftp:, ...) make no sense for an uptime check.
    .refine((u) => /^https?:\/\//i.test(u), "Only http(s) URLs are allowed"),
  intervalSeconds: z.number().int().min(10).max(3600).default(60),
  timeoutMs: z.number().int().min(500).max(30_000).default(10_000),
  expectedStatus: z.number().int().min(100).max(599).default(200),
});

export type CreateMonitorInput = z.input<typeof createMonitorSchema>;
export type MonitorConfig = z.output<typeof createMonitorSchema>;

export interface Monitor extends MonitorConfig {
  id: string;
  createdAt: string; // ISO 8601
}

export type CheckStatus = "up" | "down";

export interface CheckResult {
  monitorId: string;
  status: CheckStatus;
  statusCode: number | null;
  latencyMs: number;
  error: string | null;
  checkedAt: string; // ISO 8601
}

/** "unknown" = the monitor has not been checked yet. */
export type MonitorState = CheckStatus | "unknown";

export interface MonitorView extends Monitor {
  state: MonitorState;
  lastCheck: CheckResult | null;
}
