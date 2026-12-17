CREATE TABLE monitors (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  url              text        NOT NULL,
  interval_seconds integer     NOT NULL CHECK (interval_seconds BETWEEN 10 AND 3600),
  timeout_ms       integer     NOT NULL CHECK (timeout_ms BETWEEN 500 AND 30000),
  expected_status  integer     NOT NULL CHECK (expected_status BETWEEN 100 AND 599),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE checks (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  monitor_id  uuid        NOT NULL REFERENCES monitors (id) ON DELETE CASCADE,
  status      text        NOT NULL CHECK (status IN ('up', 'down')),
  status_code integer,
  latency_ms  integer     NOT NULL,
  error       text,
  checked_at  timestamptz NOT NULL
);

-- Serves "latest check" and "recent checks" for a monitor.
CREATE INDEX checks_monitor_checked_at_idx ON checks (monitor_id, checked_at DESC, id DESC);
