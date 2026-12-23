-- ============================================================
-- BUSMO — Supabase RLS hardening (audit 2026-12-23)
--
-- Fixes found checking the existing Supabase setup:
--   1. 20 tables created after 0001 never had RLS enabled. With
--      0001's `grant all ... to anon` + default privileges, the
--      public anon key (shipped in the browser bundle) could
--      read/write/delete them via PostgREST — including
--      healthcare_patients, education_students,
--      hospitality_guests and subscription_transactions.
--      Every app query against these tables goes through API
--      routes using the service_role client (which bypasses
--      RLS), so enabling RLS + member policies breaks nothing.
--   2. public.users self-update policy let any signed-in user
--      set their own role='superadmin', plan, subscription
--      status and trial dates (is_admin()/is_business_member()
--      trust users.role / users.business_id). A guard trigger
--      now reverts privilege/entitlement columns for
--      non-admin authenticated users. service_role (auth.uid()
--      is null) and admins are unaffected. Trial bootstrap
--      moved server-side: POST /api/user/trial-bootstrap.
--   3. Code selects users.lifetime_access but no migration
--      creates it (schema drift) — added if missing.
--   4. anon/authenticated held TRUNCATE/REFERENCES/TRIGGER on
--      every table (TRUNCATE is not subject to RLS) — revoked.
--
-- Idempotent: safe to re-run in the Supabase SQL editor.
-- ============================================================

-- ------------------------------------------------------------
-- 3. Schema drift: lifetime_access
-- ------------------------------------------------------------
alter table public.users
  add column if not exists lifetime_access boolean not null default false;

-- ------------------------------------------------------------
-- 1. RLS on tables that never got it
-- ------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'education_fee_payments','education_students',
    'healthcare_appointments','healthcare_billing','healthcare_patients',
    'healthcare_staff','healthcare_visits',
    'hospitality_bookings','hospitality_folio_lines','hospitality_guests',
    'hospitality_rooms','hospitality_settings','hospitality_staff',
    'hospitality_websites',
    'industry_records','professional_clients','professional_tasks',
    'solution_branding','terminal_devices'
  ] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_all', t);
    execute format(
      'create policy %I on public.%I for all '
      || 'using (public.is_business_member(business_id::text) or public.is_admin()) '
      || 'with check (public.is_business_member(business_id::text) or public.is_admin())',
      t || '_member_all', t
    );
  end loop;
end $$;

-- subscription_transactions: owner/member/admin may read;
-- writes stay service_role-only (no insert/update/delete policy).
do $$
begin
  if to_regclass('public.subscription_transactions') is not null then
    execute 'alter table public.subscription_transactions enable row level security';
    execute 'drop policy if exists subscription_transactions_member_read on public.subscription_transactions';
    execute 'create policy subscription_transactions_member_read '
      || 'on public.subscription_transactions for select '
      || 'using (user_id = auth.uid() '
      || 'or public.is_business_member(business_id) or public.is_admin())';
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. Guard privilege/entitlement columns on public.users
-- ------------------------------------------------------------
create or replace function public.protect_user_privilege_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  -- service_role / SQL editor / auth trigger: no end-user JWT.
  if auth.uid() is null then
    return new;
  end if;
  -- Platform admins may change anything.
  if public.is_admin() then
    return new;
  end if;

  -- Everyone else keeps their existing privilege/entitlement
  -- values no matter what the client sends.
  new.role := old.role;
  new.plan := old.plan;
  new.status := old.status;
  new.business_id := old.business_id;
  new.email_verified := old.email_verified;
  new.firebase_uid := old.firebase_uid;
  new.subscription_status := old.subscription_status;
  new.trial_start_date := old.trial_start_date;
  new.trial_end_date := old.trial_end_date;
  new.grace_end_date := old.grace_end_date;
  new.subscription_start_date := old.subscription_start_date;
  new.subscription_end_date := old.subscription_end_date;
  new.lifetime_access := old.lifetime_access;

  -- Same for entitlement keys mirrored into metadata, which
  -- TrialGuard / resolve-access read as a fallback.
  foreach k in array array[
    'lifetimeAccess','lifetime_access','accessType',
    'subscriptionStatus','subscription_status',
    'trialStartDate','trial_start_date','trialEndDate','trial_end_date',
    'graceEndDate','grace_end_date',
    'subscriptionStartDate','subscriptionEndDate','subscription_end_date',
    'plan','selectedPlan','currentPlan'
  ] loop
    if old.metadata ? k then
      new.metadata := jsonb_set(
        coalesce(new.metadata, '{}'::jsonb), array[k], old.metadata -> k
      );
    else
      new.metadata := coalesce(new.metadata, '{}'::jsonb) - k;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_users_protect_privilege_columns on public.users;
create trigger trg_users_protect_privilege_columns
  before update on public.users
  for each row execute function public.protect_user_privilege_columns();

-- ------------------------------------------------------------
-- 4. Least-privilege table grants for anon/authenticated
-- ------------------------------------------------------------
revoke truncate, references, trigger
  on all tables in schema public from anon, authenticated;
alter default privileges in schema public
  revoke truncate, references, trigger on tables from anon, authenticated;
