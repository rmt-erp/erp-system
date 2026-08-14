// ── Settings area access map ────────────────────────────────────────────────
// Each Settings sub-page now has its own granular view permission instead of
// being all-or-nothing behind "settings.view". A role can be scoped to just
// one card (e.g. only Fiscal Year, or only Inventory Setup → Agents) without
// unlocking every other page in this section.
//
// "settings.view" / "settings.manage" still work as a blanket override for
// roles that should see everything (this is what super_admin effectively
// gets via the "*" permission set).

export interface SettingsCardAccess {
  /** href of the settings card / page, used as the lookup key. */
  href: string;
  /** Permission that unlocks this specific page. */
  viewPermission: string;
}

export const SETTINGS_CARD_ACCESS: SettingsCardAccess[] = [
  { href: "/settings/fiscalYear", viewPermission: "fiscalYear.view" },
  { href: "/settings/currency", viewPermission: "currency.view" },
  { href: "/settings/financial-policy", viewPermission: "financialPolicy.view" },
  { href: "/settings/brands", viewPermission: "brands.view" },
  { href: "/settings/expense-heads", viewPermission: "expenseHeads.view" },
  { href: "/settings/users", viewPermission: "users.view" },
  { href: "/settings/roles", viewPermission: "roles.view" },
  { href: "/settings/departments", viewPermission: "departments.view" },
  // Inventory Setup is unlocked by settings.view/settings.manage OR by having
  // view access to at least one of its own tabs (see types/types.ts).
  { href: "/settings/inventory-setup", viewPermission: "inventory.lookups." },
  { href: "/settings/destinations", viewPermission: "destinations.view" },
  { href: "/settings/seasons", viewPermission: "seasons.view" },
  { href: "/settings/audit-log", viewPermission: "audit_log.view" },
  { href: "/settings/notifications", viewPermission: "notifications.view" },
];

/**
 * True if `permissions` contains settings.view/settings.manage (blanket
 * access) or any permission that starts with one of the given prefixes.
 * A prefix ending in "." matches any permission under that namespace
 * (e.g. "inventory.lookups." matches "inventory.lookups.agents.view").
 */
export function hasAnySettingsAreaPermission(
  permissions: string[],
  prefixes: string[],
): boolean {
  if (permissions.includes("settings.view") || permissions.includes("settings.manage")) {
    return true;
  }
  return permissions.some((p) =>
    prefixes.some((prefix) => (prefix.endsWith(".") ? p.startsWith(prefix) : p === prefix)),
  );
}

/** Every prefix that should be treated as "part of Settings" for the layout gate. */
export const ALL_SETTINGS_AREA_PREFIXES = SETTINGS_CARD_ACCESS.map((c) => c.viewPermission);