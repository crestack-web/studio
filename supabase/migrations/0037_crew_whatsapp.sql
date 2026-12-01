-- Busmo Crew: deliver routine results to the owner's WhatsApp.
ALTER TABLE crew_routines ADD COLUMN IF NOT EXISTS deliver_whatsapp boolean NOT NULL DEFAULT false;
ALTER TABLE crew_routines ADD COLUMN IF NOT EXISTS whatsapp_to text;
ALTER TABLE crew_routines ADD COLUMN IF NOT EXISTS last_delivery_status text;
ALTER TABLE crew_routines ADD COLUMN IF NOT EXISTS last_delivery_at timestamptz;
