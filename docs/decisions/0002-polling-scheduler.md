# 0002. Polling scheduler with an in-flight guard

## Context
Each monitor has its own interval. Checks can be slow (up to the timeout) and must not stack up if an endpoint hangs.

## Decision
A single loop ticks every second, asks the repository which monitors are due (never checked, or last check older than the interval), and runs them concurrently. A set of in-flight monitor ids prevents a monitor from being checked while a previous check is still running.

## Alternatives considered
- **One `setInterval` per monitor.** Simple, but needs bookkeeping when monitors are created, edited or deleted, and drifts over time.
- **Job queue (BullMQ + Redis).** The right choice for multiple workers and retries. Overkill for a single process today.

## Consequences
- Easy to test: `tick()` is public and time is injectable.
- Interval accuracy is bounded by the tick (1s), which is fine for a minimum interval of 10s.
- Single process only. Running several API instances would duplicate checks. When horizontal scaling matters, move to a queue with a distributed lock.
