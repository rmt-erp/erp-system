export interface NavLink {
  id: string;
  name: string;
  href: string;
  requiredPermission?: string;
  subLinks?: NavLink[];
  /**
   * Dropdown group: when set, this item is only a dropdown trigger in the
   * top navbar (Partner, Resource Planning, Others) and each child is a
   * normal nav item. A child may still have its own `subLinks`, which keep
   * showing in the left section sidebar exactly as before.
   */
  children?: NavLink[];
}

interface SubLink {
  id: string; // ✅ add this
  label: string;
  href: string;
}