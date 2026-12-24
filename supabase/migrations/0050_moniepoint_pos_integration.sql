-- ============================================================
-- BUSMO — Moniepoint POS integration (Lane A: push + webhook)
-- Merchant-connect: each business connects its OWN Moniepoint
-- account (ERP integration + API client). Busmo never holds
-- merchant funds; settlement stays with Moniepoint.
--
-- Security model:
--   * pos_connections holds ENCRYPTED credentials
--     (AES-256-GCM, key in POS_CREDENTIALS_ENCRYPTION_KEY env).
--     RLS enabled with NO policies for anon/authenticated:
--     only service_role (API routes) can read/write. The
--     browser never sees credentials, encrypted or not.
--   * pos_terminals / pos_payment_requests: business members
--     may SELECT their own business rows; all writes go
--     through service_role API routes.
--   * pos_webhook_events: service_role only (raw payloads).
--
-- Idempotent: safe to re-run. NOT applied to production until
-- majnun approves (ships as migration file in the PR).
-- ============================================================

create table if not exists public.pos_connections (
  id uuid primary key default gen_random_uuid(),
  business_id text not null references public.businesses(id) on delete cascade,
  provider text not null default 'moniepoint',
  provider_business_id text,
  provider_business_name text,
  -- AES-256-GCM ciphertext (iv.tag.data, base64url) of JSON
  -- { apiKey, clientId?, webhookSecret? }. Never plaintext.
  encrypted_credentials text not null,
  -- 'kobo' (minor units, default per docs examples) or 'naira'.
  -- Confirmed per connection with the ₦100 live test.
  amount_unit text not null default 'kobo'
    check (amount_unit in ('kobo', 'naira')),
  status text not null default 'connected'
    check (status in ('connected', 'disconnected', 'error')),
  last_verified_at timestamptz,
  last_webhook_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, provider)
);

create table if not exists public.pos_terminals (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.pos_connections(id) on delete cascade,
  business_id text not null references public.businesses(id) on delete cascade,
  terminal_serial text not null,
  label text,
  store_label text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, terminal_serial)
);
create index if not exists idx_pos_terminals_business
  on public.pos_terminals (business_id) where active;

create table if not exists public.pos_payment_requests (
  id uuid primary key default gen_random_uuid(),
  business_id text not null references public.businesses(id) on delete cascade,
  connection_id uuid not null references public.pos_connections(id) on delete cascade,
  terminal_id uuid references public.pos_terminals(id) on delete set null,
  terminal_serial text not null,
  -- Unique reference sent to Moniepoint; also the sale
  -- idempotency key (metadata.offlineId) so a sale can never
  -- be recorded twice for one payment.
  merchant_reference text not null unique,
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN',
  payment_method text not null default 'ANY'
    check (payment_method in ('ANY', 'CARD_PURCHASE', 'POS_TRANSFER')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'cancelled',
                      'expired', 'reversed', 'mismatch', 'push_failed')),
  -- Sale draft captured at push time so approval can record
  -- the sale server-side even if the cashier closed the app.
  sale_draft jsonb not null default '{}'::jsonb,
  sale_id text,
  provider_transaction_reference text,
  provider_response jsonb,
  actual_amount_kobo bigint,
  actual_payment_method text,
  response_code text,
  response_message text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_pos_payment_requests_business_created
  on public.pos_payment_requests (business_id, created_at desc);
create index if not exists idx_pos_payment_requests_pending
  on public.pos_payment_requests (status, created_at)
  where status = 'pending';

create table if not exists public.pos_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'moniepoint',
  -- Dedupe key: provider event id when present, else
  -- reference+status+amount hash computed server-side.
  dedupe_key text not null unique,
  merchant_reference text,
  event_type text,
  raw_payload jsonb not null,
  signature_verified boolean,
  processed_at timestamptz,
  process_result text,
  created_at timestamptz not null default now()
);
create index if not exists idx_pos_webhook_events_reference
  on public.pos_webhook_events (merchant_reference);

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
alter table public.pos_connections enable row level security;
alter table public.pos_terminals enable row level security;
alter table public.pos_payment_requests enable row level security;
alter table public.pos_webhook_events enable row level security;

-- pos_connections + pos_webhook_events: no anon/authenticated
-- policies at all => service_role only. Revoke direct grants
-- so PostgREST cannot even attempt access with the anon key.
revoke all on public.pos_connections from anon, authenticated;
revoke all on public.pos_webhook_events from anon, authenticated;

-- Members may read their own terminals / payment requests.
drop policy if exists pos_terminals_member_read on public.pos_terminals;
create policy pos_terminals_member_read on public.pos_terminals
  for select using (private.is_business_member(business_id) or private.is_admin());

drop policy if exists pos_payment_requests_member_read on public.pos_payment_requests;
create policy pos_payment_requests_member_read on public.pos_payment_requests
  for select using (private.is_business_member(business_id) or private.is_admin());

revoke insert, update, delete on public.pos_terminals from anon, authenticated;
revoke insert, update, delete on public.pos_payment_requests from anon, authenticated;

comment on table public.pos_connections is
  'Merchant-connected POS provider accounts. Credentials AES-256-GCM encrypted; service_role only.';
comment on table public.pos_payment_requests is
  'Push-payment requests to partner POS terminals; merchant_reference is the sale idempotency key.';
