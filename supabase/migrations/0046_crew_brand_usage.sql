-- Busmo Crew: brand kit (used in posts, documents, invoices) and daily usage caps.
CREATE TABLE IF NOT EXISTS crew_brand (
  business_id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE crew_brand ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS crew_usage (
  business_id text NOT NULL,
  day date NOT NULL,
  kind text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, day, kind)
);
ALTER TABLE crew_usage ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
