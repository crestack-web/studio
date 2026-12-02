-- Busmo Crew: connectors (website, RSS feed, read-only API, MCP server) per business.
CREATE TABLE IF NOT EXISTS crew_connectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('website', 'rss', 'api', 'mcp')),
  name text NOT NULL,
  url text NOT NULL,
  header_name text,
  secret_enc text,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'ok',
  status_detail text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_connectors_business_idx ON crew_connectors (business_id);
ALTER TABLE crew_connectors ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
-- Tokens are stored encrypted (AES-256-GCM) and are never returned to the browser.
