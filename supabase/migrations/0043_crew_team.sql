-- Busmo Crew: which crew members each business has hired.
CREATE TABLE IF NOT EXISTS crew_team (
  business_id text NOT NULL,
  agent_id text NOT NULL,
  hired_by text,
  hired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, agent_id)
);
ALTER TABLE crew_team ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
