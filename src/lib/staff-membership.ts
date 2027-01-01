/**
 * Pure staff-role + business-membership policy (security audit 2027-01-01,
 * criticals #2/#3/#5). No I/O: callers load DB rows and pass them in, so
 * this logic is unit-testable and shared by staff/create, team-chat,
 * cash-reconciliation, auth/firebase-token, staff/remove and api-auth.
 *
 * Membership is derived ONLY from database rows:
 *   - businesses.owner_id (or the signup convention business id === owner
 *     auth uid, when no conflicting owner record exists),
 *   - users.business_id (with a non-removed users.status),
 *   - an ACTIVE staff row for the business.
 * Self-editable auth user_metadata (businessId / staffId / role /
 * firebase_uid) is never an input here and must never grant access.
 * A staff row whose status is removed/inactive/banned/suspended denies
 * access even if users.business_id still points at the business (stale
 * link left behind by the old client-side removal).
 */

/** Legitimate staff roles, canonical casing. Derived from the UI/code:
 *  ROLES in src/lib/staffPermissions.ts (Staff, Cashier, Seller, Manager,
 *  Store manager), the StaffPage add-staff placeholder (Sales Attendant),
 *  team-chat's staff role list (Attendant, Clerk, Supervisor, Assistant)
 *  and industry role literals used across the app (Waiter, Chef, Driver,
 *  Receptionist, Nurse, Teacher, ...). Platform/owner roles
 *  (admin, superadmin, owner, business owner) are deliberately absent:
 *  staff creation must never mint them (audit critical #2). */
export const STAFF_ROLE_ALLOWLIST = [
  'Staff',
  'Cashier',
  'Seller',
  'Manager',
  'Store manager',
  'Sales attendant',
  'Attendant',
  'Clerk',
  'Supervisor',
  'Assistant',
  'Waiter',
  'Waitress',
  'Chef',
  'Cook',
  'Bartender',
  'Host',
  'Housekeeper',
  'Receptionist',
  'Front desk',
  'Driver',
  'Delivery',
  'Storekeeper',
  'Security',
  'Cleaner',
  'Nurse',
  'Doctor',
  'Pharmacist',
  'Teacher',
  'Accountant',
  'Bookkeeper',
  'Technician',
] as const;

const STAFF_ROLE_BY_LOWER = new Map(
  STAFF_ROLE_ALLOWLIST.map((r) => [r.toLowerCase(), r])
);

/** Roles that must never be assignable through staff creation. */
export const PRIVILEGED_ROLES = [
  'admin',
  'superadmin',
  'super admin',
  'owner',
  'business owner',
  'business_owner',
] as const;

function normalizeRoleText(role: unknown): string {
  return String(role ?? '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Validate a requested staff role against the allowlist.
 * Returns the canonical role spelling, or null if not allowed
 * (including admin/superadmin/owner and any free-text role).
 */
export function canonicalStaffRole(role: unknown): string | null {
  const key = normalizeRoleText(role);
  if (!key) return null;
  if ((PRIVILEGED_ROLES as readonly string[]).includes(key)) return null;
  return STAFF_ROLE_BY_LOWER.get(key) ?? null;
}

export function isPrivilegedRole(role: unknown): boolean {
  return (PRIVILEGED_ROLES as readonly string[]).includes(
    normalizeRoleText(role)
  );
}

const INACTIVE_STAFF_STATUSES = new Set([
  'removed',
  'inactive',
  'banned',
  'suspended',
  'disabled',
  'terminated',
]);

/** True when a staff/users status means "no access". Empty = legacy active. */
export function isInactiveStatus(status: unknown): boolean {
  return INACTIVE_STAFF_STATUSES.has(
    String(status ?? '').trim().toLowerCase()
  );
}

export interface MembershipProfile {
  business_id?: string | null;
  role?: string | null;
  status?: string | null;
}

export interface MembershipStaffRow {
  id?: string | null;
  user_id?: string | null;
  status?: string | null;
  /** Legacy boolean on public.staff; false = inactive. */
  active?: boolean | null;
  role?: string | null;
  name?: string | null;
}

export interface MembershipInput {
  userId: string;
  businessId: string;
  /** businesses.owner_id from the DB row, if the row exists. */
  businessOwnerId?: string | null;
  /** Whether a businesses row exists at all (guards the id===uid rule). */
  businessExists?: boolean;
  /** public.users row for the caller, if any. */
  profile?: MembershipProfile | null;
  /** staff rows for this business that match the caller (by user_id/id). */
  staffRows?: MembershipStaffRow[];
}

export interface MembershipResult {
  allowed: boolean;
  role: 'owner' | 'staff' | null;
  via:
    | 'business_owner_id'
    | 'business_id_is_owner_uid'
    | 'platform_admin'
    | 'users_business_id'
    | 'active_staff_row'
    | 'removed_staff_row'
    | null;
}

function isOwnerishProfileRole(role: unknown): boolean {
  const r = normalizeRoleText(role);
  // Legacy owner rows carry role 'owner', '' or the trigger default 'user';
  // staff rows created by staff/create carry an allowlisted staff role.
  return r === 'owner' || r === 'business owner' || r === '' || r === 'user';
}

/**
 * Resolve business membership from DB facts only. See file header.
 * Platform admin/superadmin in public.users (DB, set only by admins /
 * service role — staff/create can no longer mint it) counts as
 * owner-equivalent, matching isBusinessOwner/requireAdminUser.
 */
export function resolveMembership(input: MembershipInput): MembershipResult {
  const userId = String(input.userId || '').trim();
  const businessId = String(input.businessId || '').trim();
  if (!userId || !businessId) return { allowed: false, role: null, via: null };

  const ownerId = input.businessOwnerId
    ? String(input.businessOwnerId).trim()
    : null;

  if (ownerId && ownerId === userId) {
    return { allowed: true, role: 'owner', via: 'business_owner_id' };
  }

  const profileRole = normalizeRoleText(input.profile?.role);
  if (profileRole === 'admin' || profileRole === 'superadmin') {
    return { allowed: true, role: 'owner', via: 'platform_admin' };
  }

  // Signup convention: business id === owner auth uid. Only when the DB
  // does not name a different owner for that business id.
  if (businessId === userId && (!input.businessExists || !ownerId)) {
    return { allowed: true, role: 'owner', via: 'business_id_is_owner_uid' };
  }

  const staffRows = input.staffRows || [];
  const hasActiveStaffRow = staffRows.some(
    (r) => !isInactiveStatus(r.status) && r.active !== false
  );
  if (hasActiveStaffRow) {
    return { allowed: true, role: 'staff', via: 'active_staff_row' };
  }
  // A matching staff row exists but every one is removed/inactive:
  // deny outright, even if users.business_id is stale. (Owner/admin
  // cases above already returned, so this cannot lock out the owner.)
  if (staffRows.length > 0) {
    return { allowed: false, role: null, via: 'removed_staff_row' };
  }

  const profile = input.profile;
  if (
    profile &&
    String(profile.business_id || '').trim() === businessId &&
    !isInactiveStatus(profile.status) &&
    normalizeRoleText(profile.role) !== 'removed'
  ) {
    return {
      allowed: true,
      role: isOwnerishProfileRole(profile.role) ? 'owner' : 'staff',
      via: 'users_business_id',
    };
  }

  return { allowed: false, role: null, via: null };
}

/**
 * May this account be banned when removed as staff? Only pure staff
 * accounts: never ban someone who owns a business (any businesses row
 * with owner_id = user, or a business whose id is their uid), is a
 * platform admin, or is still active staff of another business.
 * When in doubt the caller should skip the ban and just revoke claims;
 * membership checks above deny access regardless of session state.
 */
export function canBanRemovedStaff(input: {
  userId: string;
  profileRole?: string | null;
  ownsBusinessIds?: string[];
  activeStaffBusinessIds?: string[];
  removedFromBusinessId: string;
}): boolean {
  const role = normalizeRoleText(input.profileRole);
  if (role === 'admin' || role === 'superadmin' || role === 'owner') {
    return false;
  }
  if ((input.ownsBusinessIds || []).length > 0) return false;
  const stillActiveElsewhere = (input.activeStaffBusinessIds || []).some(
    (b) => String(b) !== String(input.removedFromBusinessId)
  );
  return !stillActiveElsewhere;
}
