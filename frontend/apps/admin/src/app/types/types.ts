// types.ts
export interface SubLink {
  id: string;
  name: string;
  href: string;
}

export interface NavLink {
  id: string;
  name: string;
  href: string;
  subLinks?: SubLink[];
}
