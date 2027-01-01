/**
 * Staff role allowlist + DB-only membership policy tests (no network).
 * Run: npx tsx src/lib/staff-membership.test.ts
 *
 * Covers security audit 2027-01-01 criticals #2 (staff/create must not
 * mint admin), #3 (self-editable user_metadata must not grant
 * membership — resolveMembership takes DB facts only, there is no
 * metadata input to spoof) and #5 (removed staff denied).
 */
import {
  canonicalStaffRole,
  canBanRemovedStaff,
  resolveMembership,
} from './staff-membership';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

// ── #2: role allowlist ──────────────────────────────────────────────
for (const bad of [
  'admin',
  'Admin',
  ' admin ',
  'superadmin',
  'SUPERADMIN',
  'super admin',
  'owner',
  'business owner',
  'business_owner',
  'CEO',
  'root',
  '',
  null,
  undefined,
]) {
  assert(
    canonicalStaffRole(bad) === null,
    `role ${JSON.stringify(bad)} must be rejected`
  );
}
assert(canonicalStaffRole('Cashier') === 'Cashier', 'Cashier allowed');
assert(canonicalStaffRole('cashier') === 'Cashier', 'case-insensitive');
assert(
  canonicalStaffRole('store manager') === 'Store manager',
  'Store manager canonicalised'
);
assert(
  canonicalStaffRole('Sales Attendant') === 'Sales attendant',
  'Sales attendant allowed (StaffPage placeholder role)'
);
assert(canonicalStaffRole('Manager') === 'Manager', 'Manager allowed');
assert(canonicalStaffRole('Staff') === 'Staff', 'Staff allowed');

// ── #3: metadata spoofing cannot grant membership ───────────────────
// Attacker sets user_metadata {businessId: victimBiz, role: 'owner',
// staffId: 'x'} — none of that reaches resolveMembership; with no DB
// link to the victim business they are denied.
const spoof = resolveMembership({
  userId: 'attacker-uid',
  businessId: 'victim-biz',
  businessExists: true,
  businessOwnerId: 'victim-uid',
  profile: { business_id: 'attacker-biz', role: 'owner', status: 'active' },
  staffRows: [],
});
assert(!spoof.allowed, 'metadata-spoofed membership must be denied');

const spoofNoProfile = resolveMembership({
  userId: 'attacker-uid',
  businessId: 'victim-biz',
  businessExists: true,
  businessOwnerId: 'victim-uid',
  profile: null,
  staffRows: [],
});
assert(!spoofNoProfile.allowed, 'no DB link = no membership');

// Owner role on the profile alone (business_id elsewhere) is not enough.
const ownerRoleOnly = resolveMembership({
  userId: 'u1',
  businessId: 'biz-2',
  businessExists: true,
  businessOwnerId: 'someone-else',
  profile: { business_id: 'biz-1', role: 'owner', status: 'active' },
});
assert(!ownerRoleOnly.allowed, 'profile owner role alone must not grant');

// businessId === own uid does not help if DB names a different owner.
const uidConventionConflict = resolveMembership({
  userId: 'u1',
  businessId: 'u1',
  businessExists: true,
  businessOwnerId: 'victim-uid',
  profile: null,
});
assert(
  !uidConventionConflict.allowed,
  'id=uid convention must yield to recorded owner_id'
);

// ── Legitimate DB membership ────────────────────────────────────────
const owner = resolveMembership({
  userId: 'owner-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
});
assert(owner.allowed && owner.role === 'owner', 'owner_id grants owner');

const conventionOwner = resolveMembership({
  userId: 'owner-uid',
  businessId: 'owner-uid',
  businessExists: false,
  businessOwnerId: null,
});
assert(
  conventionOwner.allowed && conventionOwner.role === 'owner',
  'signup convention business id = owner uid'
);

const staff = resolveMembership({
  userId: 'staff-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  profile: { business_id: 'biz-1', role: 'Cashier', status: 'active' },
  staffRows: [{ id: 's1', user_id: 'staff-uid', status: 'active' }],
});
assert(staff.allowed && staff.role === 'staff', 'active staff allowed');

const staffByProfileOnly = resolveMembership({
  userId: 'staff-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  profile: { business_id: 'biz-1', role: 'Cashier', status: 'active' },
  staffRows: [],
});
assert(staffByProfileOnly.allowed, 'users.business_id grants membership');

const platformAdmin = resolveMembership({
  userId: 'admin-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  profile: { business_id: null, role: 'admin', status: 'active' },
});
assert(
  platformAdmin.allowed && platformAdmin.role === 'owner',
  'DB platform admin is owner-equivalent'
);

// ── #5: removed staff denied ────────────────────────────────────────
for (const status of ['removed', 'inactive', 'banned', 'suspended']) {
  const removed = resolveMembership({
    userId: 'staff-uid',
    businessId: 'biz-1',
    businessExists: true,
    businessOwnerId: 'owner-uid',
    // Stale link the old client-side removal failed to clear:
    profile: { business_id: 'biz-1', role: 'Cashier', status: 'active' },
    staffRows: [{ id: 's1', user_id: 'staff-uid', status }],
  });
  assert(
    !removed.allowed && removed.via === 'removed_staff_row',
    `${status} staff denied despite stale users.business_id`
  );
}

const removedProfile = resolveMembership({
  userId: 'staff-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  profile: { business_id: 'biz-1', role: 'Removed', status: 'removed' },
  staffRows: [],
});
assert(!removedProfile.allowed, 'removed profile denied');

const rehired = resolveMembership({
  userId: 'staff-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  profile: { business_id: 'biz-1', role: 'Cashier', status: 'active' },
  staffRows: [
    { id: 's-old', user_id: 'staff-uid', status: 'removed' },
    { id: 's-new', user_id: 'staff-uid', status: 'active' },
  ],
});
assert(rehired.allowed, 're-hired staff with an active row allowed');

// Owner is never locked out by a stray removed staff row.
const ownerWithStrayRow = resolveMembership({
  userId: 'owner-uid',
  businessId: 'biz-1',
  businessExists: true,
  businessOwnerId: 'owner-uid',
  staffRows: [{ id: 's1', user_id: 'owner-uid', status: 'removed' }],
});
assert(ownerWithStrayRow.allowed, 'owner not locked out by staff row');

// ── Ban decision on removal ─────────────────────────────────────────
assert(
  canBanRemovedStaff({
    userId: 'staff-uid',
    profileRole: 'Cashier',
    ownsBusinessIds: [],
    activeStaffBusinessIds: [],
    removedFromBusinessId: 'biz-1',
  }),
  'pure staff account may be banned'
);
assert(
  !canBanRemovedStaff({
    userId: 'u1',
    profileRole: 'Cashier',
    ownsBusinessIds: ['biz-own'],
    activeStaffBusinessIds: [],
    removedFromBusinessId: 'biz-1',
  }),
  'never ban someone who owns another business'
);
assert(
  !canBanRemovedStaff({
    userId: 'u1',
    profileRole: 'Cashier',
    ownsBusinessIds: [],
    activeStaffBusinessIds: ['biz-2'],
    removedFromBusinessId: 'biz-1',
  }),
  'never ban staff still active at another business'
);
assert(
  !canBanRemovedStaff({
    userId: 'u1',
    profileRole: 'admin',
    ownsBusinessIds: [],
    activeStaffBusinessIds: [],
    removedFromBusinessId: 'biz-1',
  }),
  'never ban a platform admin'
);

console.log('staff-membership tests passed');
