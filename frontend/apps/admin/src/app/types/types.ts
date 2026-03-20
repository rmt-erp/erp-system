  
export interface NavLink {
  id: string;
  name: string;
  href: string;
  requiredPermission?: string;
  subLinks?: NavLink[];
}
