import type { CreateMonitorInput, MonitorView } from "@pulse/shared";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.issues?.[0]?.message ?? body?.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  listMonitors: () => request<MonitorView[]>("/monitors"),
  createMonitor: (input: CreateMonitorInput) =>
    request<MonitorView>("/monitors", { method: "POST", body: JSON.stringify(input) }),
  deleteMonitor: (id: string) => request<void>(`/monitors/${id}`, { method: "DELETE" }),
};
