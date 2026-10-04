// libs/auth/src/utils/role-access.ts
//
// SINGLE SOURCE OF TRUTH for "admin-tier" roles and the permissions they are
// always allowed to exercise, no matter what is (or isn't) ticked for them in
// Settings → Roles.
//
// Why this exists
// ───────────────
// The Verify & Lock / Unlock workflow is gated by the `itinerary.unlock`
// permission. Before this helper, three different layers each decided
// "is this person allowed?" in three different ways:
//
//   • PermissionsGuard (route level)   → literal role name `super_admin`,
//                                        otherwise the DB permission grant
//   • ItineraryService (service level) → `super_admin` / `admin` /
//                                        `administrator` by exact name,
//                                        otherwise the DB permission grant
//   • Frontend usePermission()         → literal `super_admin`, otherwise the
//                                        permission array from /auth/profile
//
// So an Admin (or a custom "Administrator" role) passed the service-level
// check but was rejected by the route guard, and the frontend hid the
// "Verify & Lock" button altogether and showed "Request Verify & Lock"
// instead. Any role whose name wasn't spelled exactly `admin` or
// `administrator` (e.g. `superadmin`, `super_administrator`) got nothing.
//
// Now every layer asks this module, and matching is done on a normalised
// name (lower-cased, everything except a-z / 0-9 stripped), so
// "Super Admin", "super_admin", "super-admin" and "SuperAdmin" are all the
// same thing, and so are "Admin" / "admin" / "Administrator".

/** Permission that gates Verify & Lock, Unlock and Decline-lock-request. */
export const ITINERARY_UNLOCK_PERMISSION = 'itinerary.unlock';

/**
 * Permission that gates deleting a single day out of an itinerary's plan
 * (as opposed to `itinerary.delete`, which deletes the whole itinerary
 * record). Admin-tier only, same as itinerary.unlock — see
 * ADMIN_TIER_IMPLIED_PERMISSIONS below and ItineraryService#canDeleteDay.
 */
export const ITINERARY_DELETE_DAY_PERMISSION = 'itinerary.deleteDay';

/**
 * Normalised (see normalizeRoleName) role names treated as admin-tier.
 * Add a name here only if that role should ALWAYS be able to verify, lock and
 * unlock itineraries.
 */
const ADMIN_TIER_ROLE_KEYS: ReadonlySet<string> = new Set([
    'superadmin',
    'superadministrator',
    'admin',
    'administrator',
]);

/**
 * Normalised role names for "Sales Admin" ("Sales Admin", "sales_admin",
 * "sales-admin", "SalesAdmin" all → "salesadmin").
 *
 * Sales Admin is deliberately NOT admin-tier: it does not get
 * itinerary.deleteDay, and is not treated as a full admin anywhere else.
 * It is, however, a verifier — it can Verify & Lock / Unlock / Decline
 * itineraries (itinerary.unlock), can see every itinerary (needed to
 * review someone else's work), and can edit any booking.
 */
const SALES_ADMIN_ROLE_KEYS: ReadonlySet<string> = new Set(['salesadmin']);

/** Permissions every admin-tier role implicitly holds. */
const ADMIN_TIER_IMPLIED_PERMISSIONS: readonly string[] = [
    ITINERARY_UNLOCK_PERMISSION,
    ITINERARY_DELETE_DAY_PERMISSION,
];

/** Permissions a Sales Admin implicitly holds (not stored in the DB). */
const SALES_ADMIN_IMPLIED_PERMISSIONS: readonly string[] = [
    ITINERARY_UNLOCK_PERMISSION,
];

/** "Super Admin" / "super_admin" / "super-admin" / "SuperAdmin" → "superadmin". */
export function normalizeRoleName(name: string | null | undefined): string {
    return (name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** True if this single role name is an admin-tier role. */
export function isAdminTierRole(name: string | null | undefined): boolean {
    return ADMIN_TIER_ROLE_KEYS.has(normalizeRoleName(name));
}

/**
 * True if this single role name is the full-bypass super_admin role.
 * Normalised the same way as isAdminTierRole, so "Super Admin",
 * "super-admin" and "SuperAdmin" are all recognised — not just the exact
 * literal string "super_admin". PermissionsGuard previously did
 * `user.roles?.includes('super_admin')` directly, which meant a real super
 * admin whose role name wasn't spelled exactly that way fell through to the
 * granular permission check and got a false "Missing required permission"
 * 403 (e.g. on GET /bookings).
 */
export function isSuperAdminRole(name: string | null | undefined): boolean {
    return normalizeRoleName(name) === 'superadmin';
}

/** True if ANY of the given role names is the full-bypass super_admin role. */
export function hasSuperAdminRole(roles: readonly string[] | null | undefined): boolean {
    return !!roles && roles.some((r) => isSuperAdminRole(r));
}

/** True if ANY of the given role names is an admin-tier role. */
export function hasAdminTierRole(roles: readonly string[] | null | undefined): boolean {
    return !!roles && roles.some((r) => isAdminTierRole(r));
}

/** True if this single role name is the Sales Admin role. */
export function isSalesAdminRole(name: string | null | undefined): boolean {
    return SALES_ADMIN_ROLE_KEYS.has(normalizeRoleName(name));
}

/** True if ANY of the given role names is the Sales Admin role. */
export function hasSalesAdminRole(roles: readonly string[] | null | undefined): boolean {
    return !!roles && roles.some((r) => isSalesAdminRole(r));
}

/**
 * True for roles that may review other people's itineraries: admin-tier
 * roles plus Sales Admin. Used for "can see every itinerary" and for the
 * Verify & Lock reviewer pool.
 */
export function hasItineraryReviewerRole(roles: readonly string[] | null | undefined): boolean {
    return hasAdminTierRole(roles) || hasSalesAdminRole(roles);
}

/**
 * True for roles that may edit ANY booking (not just ones they created):
 * super admin / admin / administrator, plus Sales Admin.
 */
export function hasBookingEditorRole(roles: readonly string[] | null | undefined): boolean {
    return hasAdminTierRole(roles) || hasSalesAdminRole(roles);
}

/**
 * True for roles that may FREEZE / UNFREEZE a booking: super admin / admin /
 * administrator, plus Sales Admin. (Same pool as hasBookingEditorRole, but
 * deliberately WITHOUT the "creator" fallback — a booking's creator can edit
 * it, yet cannot lift a freeze an admin put on it.)
 */
export function hasBookingFreezeRole(roles: readonly string[] | null | undefined): boolean {
    return hasAdminTierRole(roles) || hasSalesAdminRole(roles);
}

/** Permissions the given role names are implicitly granted (not stored in the DB). */
export function getImpliedPermissions(roles: readonly string[] | null | undefined): string[] {
    const implied = new Set<string>();
    if (hasAdminTierRole(roles)) ADMIN_TIER_IMPLIED_PERMISSIONS.forEach((p) => implied.add(p));
    if (hasSalesAdminRole(roles)) SALES_ADMIN_IMPLIED_PERMISSIONS.forEach((p) => implied.add(p));
    return [...implied];
}

/**
 * The user's DB-granted permissions plus anything their roles imply.
 * Use this everywhere an "effective permission list" is needed (route
 * guard, /auth/profile, login response) so the backend and the frontend
 * can never disagree about what a user may do.
 */
export function withImpliedPermissions(
    roles: readonly string[] | null | undefined,
    permissions: readonly string[],
): string[] {
    return [...new Set([...permissions, ...getImpliedPermissions(roles)])];
}