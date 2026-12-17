import type { CheckResult, Monitor } from "@pulse/shared";

/** Minimal fetch surface we depend on, so tests can inject a fake. */
export type FetchLike = (
  url: string,
  init: { signal: AbortSignal; method: string; redirect: "manual" | "follow" },
) => Promise<{ status: number }>;

export interface CheckerOptions {
  fetchImpl?: FetchLike;
  now?: () => Date;
}

/**
 * Runs a single HTTP check. Never throws: every failure mode becomes a
 * "down" result, because a monitor that crashes the checker is useless.
 *
 * Redirects are NOT followed: the status the server returns for the
 * configured URL is what we compare against `expectedStatus`.
 */
export async function performCheck(
  monitor: Monitor,
  { fetchImpl = fetch as unknown as FetchLike, now = () => new Date() }: CheckerOptions = {},
): Promise<CheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutMs);
  const startedAt = performance.now();

  const finish = (partial: Pick<CheckResult, "status" | "statusCode" | "error">): CheckResult => ({
    monitorId: monitor.id,
    latencyMs: Math.round(performance.now() - startedAt),
    checkedAt: now().toISOString(),
    ...partial,
  });

  try {
    const res = await fetchImpl(monitor.url, {
      signal: controller.signal,
      method: "GET",
      redirect: "manual",
    });

    if (res.status === monitor.expectedStatus) {
      return finish({ status: "up", statusCode: res.status, error: null });
    }
    return finish({
      status: "down",
      statusCode: res.status,
      error: `Expected ${monitor.expectedStatus}, got ${res.status}`,
    });
  } catch (err) {
    const timedOut = controller.signal.aborted;
    return finish({
      status: "down",
      statusCode: null,
      error: timedOut
        ? `Timed out after ${monitor.timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : "Unknown error",
    });
  } finally {
    clearTimeout(timer);
  }
}
