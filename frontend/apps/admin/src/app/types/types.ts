  
export interface NavLink {
  id: string;
  name: string;
  href: string;
  requiredPermission?: string;
  subLinks?: NavLink[];
}

interface SubLink {
  id: string; // ✅ add this
  label: string;
  href: string;
}