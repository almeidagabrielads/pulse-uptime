import { describe, expect, it } from "vitest";
import type { Monitor } from "@pulse/shared";
import { performCheck, type FetchLike } from "../src/checker";

const monitor: Monitor = {
  id: "m1",
  name: "Example",
  url: "https://example.com",
  intervalSeconds: 60,
  timeoutMs: 50,
  expectedStatus: 200,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const fixedNow = () => new Date("2026-01-01T12:00:00.000Z");

describe("performCheck", () => {
  it("reports up when the status matches", async () => {
    const fetchImpl: FetchLike = async () => ({ status: 200 });
    const result = await performCheck(monitor, { fetchImpl, now: fixedNow });

    expect(result).toMatchObject({
      monitorId: "m1",
      status: "up",
      statusCode: 200,
      error: null,
      checkedAt: "2026-01-01T12:00:00.000Z",
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("reports down with a clear message when the status differs", async () => {
    const fetchImpl: FetchLike = async () => ({ status: 503 });
    const result = await performCheck(monitor, { fetchImpl });

    expect(result.status).toBe("down");
    expect(result.statusCode).toBe(503);
    expect(result.error).toBe("Expected 200, got 503");
  });

  it("honours a non-200 expected status", async () => {
    const fetchImpl: FetchLike = async () => ({ status: 301 });
    const result = await performCheck({ ...monitor, expectedStatus: 301 }, { fetchImpl });
    expect(result.status).toBe("up");
  });

  it("reports down on network errors without throwing", async () => {
    const fetchImpl: FetchLike = async () => {
      throw new Error("getaddrinfo ENOTFOUND example.com");
    };
    const result = await performCheck(monitor, { fetchImpl });

    expect(result.status).toBe("down");
    expect(result.statusCode).toBeNull();
    expect(result.error).toContain("ENOTFOUND");
  });

  it("aborts and reports a timeout when the server is too slow", async () => {
    const fetchImpl: FetchLike = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const result = await performCheck(monitor, { fetchImpl });

    expect(result.status).toBe("down");
    expect(result.error).toBe("Timed out after 50ms");
  });
});
