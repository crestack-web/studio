-- 0048_advisor_warning_fixes.sql
-- Clears the remaining Supabase security advisor WARNs on Busmo:
--   1. function_search_path_mutable (set_updated_at, storage_business_id)
--   2. anon/authenticated_security_definer_function_executable
--      (handle_new_user, protect_user_privilege_columns, is_admin,
--       is_business_member)
-- Leaked-password protection is an Auth setting, not SQL; it is toggled
-- in the dashboard (Authentication settings), not here.
--
-- Trigger functions do not need EXECUTE grants to fire, so theirs are
-- revoked outright. is_admin / is_business_member must stay executable
-- by anon/authenticated because RLS policies call them as the querying
-- role, so they move to a `private` schema that PostgREST does not
-- expose. Policies reference functions by OID and keep working.

-- ------------------------------------------------------------
-- 1. Pin search_path on the two mutable functions.
--    Both bodies only use pg_catalog builtins, so '' is safe.
-- ------------------------------------------------------------
alter function public.set_updated_at() set search_path = '';
alter function public.storage_business_id(text, text) set search_path = '';

-- ------------------------------------------------------------
-- 2. Move the RLS helper functions out of the exposed schema.
-- ------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_admin'
  ) then
    alter function public.is_admin() set schema private;
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_business_member'
  ) then
    alter function public.is_business_member(text) set schema private;
  end if;
end $$;

grant execute on function private.is_admin() to anon, authenticated, service_role;
grant execute on function private.is_business_member(text) to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- 3. Point the privilege guard at private.is_admin().
--    (Same body as 0047, only the qualified call changes.)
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
  if private.is_admin() then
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

-- ------------------------------------------------------------
-- 4. Trigger functions: no direct EXECUTE for API roles.
-- ------------------------------------------------------------
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_user_privilege_columns() from public, anon, authenticated;
