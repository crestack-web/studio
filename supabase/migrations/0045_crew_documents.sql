-- Busmo Crew: documents and spreadsheets the crew creates (quotes, invoices, reports, lists).
CREATE TABLE IF NOT EXISTS crew_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id text NOT NULL,
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'document' CHECK (kind IN ('document', 'spreadsheet')),
  content text NOT NULL DEFAULT '',
  agent text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_documents_business_idx ON crew_documents (business_id, updated_at DESC);
ALTER TABLE crew_documents ENABLE ROW LEVEL SECURITY;
-- Server routes use the service-role client and scope every query by business_id.
