-- Busmo Crew first-run onboarding answers (one row per business).
CREATE TABLE IF NOT EXISTS crew_profiles (
  business_id text PRIMARY KEY,
  use_type text NOT NULL CHECK (use_type IN ('business', 'side_hustle', 'personal')),
  focus_areas text[] NOT NULL DEFAULT '{}',
  wanted_characters text[] NOT NULL DEFAULT '{}',
  privacy_ack_at timestamptz,
  completed_at timestamptz,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE crew_profiles ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
