# 0001. Storage behind a repository interface

## Context
The API and the scheduler need to read and write monitors and check results. I want to ship the monitoring core quickly and add PostgreSQL afterwards, without rewriting the logic that depends on storage.

## Decision
Define a `MonitorRepository` interface and start with an in-memory implementation. The API and scheduler depend only on the interface.

## Consequences
- Tests run fast and need no database.
- Swapping in Postgres is a new class, not a refactor.
- The in-memory version loses data on restart and caps history per monitor (1000 checks), which is acceptable until persistence lands.
- The interface must stay small. Anything Postgres-specific (transactions, aggregations) will be added deliberately.
