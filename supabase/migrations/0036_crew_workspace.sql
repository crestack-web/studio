-- Busmo Crew workspace: persistent threads, messages and scheduled routines.
-- Builds on 0034_busmo_crew (memories, tasks, activities, permissions, schedules).

CREATE TABLE IF NOT EXISTS crew_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id text NOT NULL,
  client_key text,
  agent_id text NOT NULL DEFAULT 'mo',
  title text NOT NULL DEFAULT 'New chat',
  kind text NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'routine')),
  routine_id uuid,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS crew_threads_biz_key_idx
  ON crew_threads (business_id, client_key) WHERE client_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_threads_biz_updated_idx
  ON crew_threads (business_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS crew_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES crew_threads(id) ON DELETE CASCADE,
  business_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'agent')),
  agent_id text,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crew_messages_thread_idx
  ON crew_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS crew_routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id text NOT NULL,
  agent_id text NOT NULL DEFAULT 'mo',
  name text NOT NULL,
  instructions text NOT NULL,
  cadence text NOT NULL DEFAULT 'daily' CHECK (cadence IN ('hourly', 'daily', 'weekly')),
  run_hour smallint NOT NULL DEFAULT 8 CHECK (run_hour BETWEEN 0 AND 23),
  run_weekday smallint NOT NULL DEFAULT 1 CHECK (run_weekday BETWEEN 0 AND 6),
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  enabled boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  last_status text,
  next_run_at timestamptz,
  thread_id uuid REFERENCES crew_threads(id) ON DELETE SET NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crew_routines_due_idx
  ON crew_routines (enabled, next_run_at);
CREATE INDEX IF NOT EXISTS crew_routines_biz_idx
  ON crew_routines (business_id, created_at DESC);

ALTER TABLE crew_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE crew_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE crew_routines ENABLE ROW LEVEL SECURITY;

-- Server routes use the service-role client and scope every query by business_id.
