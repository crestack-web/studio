-- 0052_business_member_staff_status.sql
-- Security audit 2027-01-01, critical #5 (staff removal did not revoke
-- access): private.is_business_member() granted membership from
-- users.business_id and staff_permissions without checking staff
-- status, so a removed cashier whose users.business_id was never
-- cleared (the old client-side removal was blocked by RLS) kept full
-- RLS access to every business table.
--
-- New rule, mirroring src/lib/staff-membership.ts resolveMembership():
--   * business owner (businesses.owner_id, or business id = owner uid
--     when no different owner is recorded) -> member;
--   * platform admin/superadmin in public.users -> member;
--   * a matching staff row that is removed/inactive/banned/suspended
--     (and no active staff row) -> NOT a member, even if
--     users.business_id or staff_permissions rows are stale;
--   * users.business_id match with non-removed status -> member;
--   * staff_permissions row -> member (subject to the removed gate);
--   * active staff row -> member.
--
-- Apply order: after 0048 (which moved is_business_member to the
-- private schema) and 0051. Safe to apply before or after deploying
-- the app changes; applying it first immediately cuts RLS access for
-- already-removed staff. Idempotent: create or replace.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.is_business_member(business_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  uid_text text;
begin
  if uid is null or business_id is null then
    return false;
  end if;

  uid_text := uid::text;

  -- Explicit business owner
  if exists (
    select 1
    from public.businesses b
    where b.id = business_id
      and b.owner_id::text = uid_text
  ) then
    return true;
  end if;

  -- Platform admin (DB role only; staff/create can no longer mint it)
  if exists (
    select 1
    from public.users u
    where u.id = uid
      and lower(coalesce(u.role, '')) in ('admin', 'superadmin')
  ) then
    return true;
  end if;

  -- Signup convention: business id equals owner auth uid, unless the
  -- DB records a different owner for that business id.
  if business_id = uid_text
     and not exists (
       select 1
       from public.businesses b
       where b.id = business_id
         and b.owner_id is not null
         and b.owner_id::text <> uid_text
     ) then
    return true;
  end if;

  -- Removed/inactive staff gate: a matching staff row with no active
  -- counterpart denies membership outright, whatever stale
  -- users.business_id / staff_permissions rows remain.
  if exists (
    select 1
    from public.staff s
    where s.business_id = business_id
      and (s.user_id::text = uid_text or s.id = uid_text)
  ) and not exists (
    select 1
    from public.staff s
    where s.business_id = business_id
      and (s.user_id::text = uid_text or s.id = uid_text)
      and lower(coalesce(s.status, 'active'))
            not in ('removed', 'inactive', 'banned', 'suspended',
                    'disabled', 'terminated')
      and s.active is not false
  ) then
    return false;
  end if;

  -- Profile link, unless the profile itself is removed/inactive
  if exists (
    select 1
    from public.users u
    where u.id = uid
      and u.business_id = business_id
      and lower(coalesce(u.status, 'active'))
            not in ('removed', 'inactive', 'banned', 'suspended',
                    'disabled', 'terminated')
      and lower(coalesce(u.role, '')) <> 'removed'
  ) then
    return true;
  end if;

  -- Staff permissions (removed staff already gated out above;
  -- /api/staff/remove also deletes these rows)
  if exists (
    select 1
    from public.staff_permissions sp
    where sp.user_id::text = uid_text
      and sp.business_id = business_id
  ) then
    return true;
  end if;

  -- Active staff row
  if exists (
    select 1
    from public.staff s
    where s.business_id = business_id
      and (s.user_id::text = uid_text or s.id = uid_text)
      and lower(coalesce(s.status, 'active'))
            not in ('removed', 'inactive', 'banned', 'suspended',
                    'disabled', 'terminated')
      and s.active is not false
  ) then
    return true;
  end if;

  return false;
end;
$$;

grant execute on function private.is_business_member(text)
  to anon, authenticated, service_role;

comment on function private.is_business_member(text) is
  'True if auth user owns or belongs to the business (owner_id, users.business_id, active staff, or id=uid convention). Removed/inactive staff are denied even if users.business_id is stale (audit 2027-01-01 #5).';
