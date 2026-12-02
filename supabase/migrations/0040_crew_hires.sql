-- Busmo Crew: owner-created ("hired") crew members with their own job.
CREATE TABLE IF NOT EXISTS crew_hires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id text NOT NULL,
  name text NOT NULL,
  job_title text NOT NULL,
  instructions text NOT NULL,
  character_key text,
  personality text CHECK (personality IS NULL OR personality IN ('warm', 'precise', 'straight', 'hype', 'patient')),
  template_key text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crew_hires_biz_idx ON crew_hires (business_id, created_at);
ALTER TABLE crew_hires ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
