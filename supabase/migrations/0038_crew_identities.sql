-- Busmo Crew: per-business identity for each crew member (name, look, personality).
CREATE TABLE IF NOT EXISTS crew_identities (
  business_id text NOT NULL,
  agent_id text NOT NULL,
  display_name text,
  character_key text,
  personality text CHECK (personality IS NULL OR personality IN ('warm', 'precise', 'straight', 'hype', 'patient')),
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, agent_id)
);

ALTER TABLE crew_identities ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
