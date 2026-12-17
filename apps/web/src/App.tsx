import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MonitorView } from "@pulse/shared";
import { api } from "./api";

export function App() {
  const { data: monitors = [], isLoading, error } = useQuery({
    queryKey: ["monitors"],
    queryFn: api.listMonitors,
    refetchInterval: 5000,
  });

  const downCount = monitors.filter((m) => m.state === "down").length;
  const headline =
    monitors.length === 0 ? "No monitors yet" : downCount === 0 ? "All systems operational" : `${downCount} down`;

  return (
    <main className="page">
      <header className="header">
        <h1>Pulse</h1>
        <p className={`headline ${downCount > 0 ? "is-down" : ""}`}>{headline}</p>
      </header>

      <AddMonitor />

      {error && <p className="error">Could not reach the API.</p>}
      {isLoading ? null : (
        <ul className="grid">
          {monitors.map((m) => (
            <MonitorCard key={m.id} monitor={m} />
          ))}
        </ul>
      )}
    </main>
  );
}

function MonitorCard({ monitor }: { monitor: MonitorView }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.deleteMonitor(monitor.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["monitors"] }),
  });

  return (
    <li className={`card state-${monitor.state}`}>
      <span className="dot" aria-label={monitor.state} />
      <div className="card-body">
        <strong>{monitor.name}</strong>
        <span className="muted">{new URL(monitor.url).hostname}</span>
      </div>
      <span className="latency">{monitor.lastCheck ? `${monitor.lastCheck.latencyMs} ms` : "—"}</span>
      <button className="icon-btn" onClick={() => remove.mutate()} aria-label={`Delete ${monitor.name}`}>
        ×
      </button>
    </li>
  );
}

function AddMonitor() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");

  const create = useMutation({
    mutationFn: api.createMonitor,
    onSuccess: () => {
      setName("");
      setUrl("");
      setOpen(false);
      return queryClient.invalidateQueries({ queryKey: ["monitors"] });
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({ name, url });
  };

  if (!open) {
    return (
      <button className="btn" onClick={() => setOpen(true)}>
        + Add monitor
      </button>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <input placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)} required />
      <button className="btn" disabled={create.isPending}>
        Add
      </button>
      <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {create.error && <p className="error">{create.error.message}</p>}
    </form>
  );
}
