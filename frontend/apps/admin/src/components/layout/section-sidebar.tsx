"use client";

import { memo, useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { NavLink } from "@/app/types/types";
import {
  ChevronLeft,
  LayoutDashboard,
  Store,
  Tags,
  BedDouble,
  Truck,
  Compass,
  ClipboardList,
  Route,
  FilePlus,
  Send,
  LayoutTemplate,
  CalendarCheck,
  CalendarPlus,
  CalendarDays,
  Target,
  Share2,
  Users,
  FileText,
  TrendingUp,
  Contact,
  Wallet,
  Ticket,
  Receipt,
  BarChart3,
  LineChart,
  BookOpen,
  ListTree,
  Scale,
  BookText,
  type LucideIcon,
} from "lucide-react";

const STORAGE_KEY = "section-sidebar-collapsed";

// Icon shown for each sub-link (keyed by the sub-link `id` from navLinks.ts).
// Includes the ids of sections that are currently commented out in navLinks
// (CRM, Staff, Documents) so they get icons automatically when re-enabled.
// Anything not listed here falls back to DEFAULT_ICON, so a new sub-link never
// renders without an icon.
const DEFAULT_ICON: LucideIcon = FileText;

const SUB_LINK_ICONS: Record<string, LucideIcon> = {
  // Vendors
  "vendor-master": Store,
  "rate-cards": Tags,
  "hotel-inventory": BedDouble,
  "transport-fleet": Truck,
  "guide-master": Compass,
  "purchase-orders": ClipboardList,

  // Itinerary
  "itinerary-all": Route,
  "itinerary-new": FilePlus,
  "itinerary-sent-email": Send,
  "itinerary-email-templates": LayoutTemplate,

  // Bookings
  "bookings-department-dashboard": LayoutDashboard,
  "all-bookings": CalendarCheck,
  "new-bookings": CalendarPlus,
  "guide-planning": Compass,

  // Finance
  "finance-journal": BookOpen,
  "finance-accounts": ListTree,
  "finance-trial-balance": Scale,
  "finance-ledger": BookText,

  // CRM (currently commented out in navLinks.ts)
  "crm-overview": LayoutDashboard,
  "crm-leads": Target,
  "crm-lead-sources": Share2,
  "crm-customers": Users,
  "crm-quotations": FileText,
  "crm-pipeline": TrendingUp,

  // Staff (currently commented out in navLinks.ts)
  "duty-roster": CalendarDays,
  "staff-profiles": Contact,
  assignment: ClipboardList,
  payment: Wallet,
  availability: CalendarCheck,

  // Documents (currently commented out in navLinks.ts)
  vouchers: Ticket,
  "invoice-receipts": Receipt,
  "itineraries-doc": FileText,
  reports: BarChart3,
  analytics: LineChart,
};

interface SectionSidebarProps {
  sectionId: string;
  sectionName: string;
  subLinks: NavLink[];
  pathname: string;
}

/**
 * Left-hand, collapsible sidebar used for every dashboard section that has
 * sub-navigation (CRM, Vendors, Itinerary, Bookings, Settings, etc).
 * Replaces the old horizontal `SubHeaderTabs` bar.
 */
export const SectionSidebar = memo(function SectionSidebar({
  sectionId,
  sectionName,
  subLinks,
  pathname,
}: SectionSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored !== null) setCollapsed(stored === "1");
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const isActive = (href: string) => {
    if (pathname === href) return true;
    return pathname.startsWith(href + "/");
  };

  // Multiple sub-links can independently match a given pathname — e.g. on
  // "/crm/leads/sources", both "/crm" (Overview) and "/crm/leads" (Leads)
  // are prefix-matches of the same path as "/crm/leads/sources" (Lead
  // Sources) itself. Only the single most specific (longest) matching href
  // should render as active, otherwise a parent/overview link stays "stuck"
  // active on every sub-page beneath it. Recomputed per pathname/subLinks
  // change rather than per-render of each link.
  const activeHref = useMemo(() => {
    const matches = subLinks.filter((sub) => isActive(sub.href));
    if (matches.length === 0) return null;
    return matches.reduce((longest, sub) =>
      sub.href.length > longest.href.length ? sub : longest,
    ).href;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, subLinks]);

  const isActiveLink = (href: string) => href === activeHref;

  return (
    <>
      {/* Desktop / tablet vertical sidebar */}
      <aside
        className={cn(
          "group/section-sidebar sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col border-r border-border/80 bg-card/60 backdrop-blur-sm transition-[width] duration-200 ease-in-out md:flex",
          mounted && collapsed ? "w-[68px]" : "w-[228px]",
        )}
      >
        {/* Section label */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border/70 px-3">
          {!collapsed && (
            <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {sectionName}
            </span>
          )}
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              collapsed && "mx-auto",
            )}
          >
            <ChevronLeft
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-200",
                collapsed && "rotate-180",
              )}
            />
          </button>
        </div>

        {/* Links */}
        <nav className="scrollbar-hide flex-1 space-y-0.5 overflow-y-auto p-2">
          {subLinks.map((sub) => {
            const active = isActiveLink(sub.href);
            const Icon = SUB_LINK_ICONS[sub.id] ?? DEFAULT_ICON;
            return (
              <Link
                key={sub.id}
                href={sub.href}
                prefetch
                title={collapsed ? sub.name : undefined}
                className={cn(
                  "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  collapsed && "justify-center px-0",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 transition-colors",
                    collapsed ? "h-[18px] w-[18px]" : "h-4 w-4",
                    active
                      ? "text-primary"
                      : "text-muted-foreground group-hover:text-foreground",
                  )}
                />
                {!collapsed && <span className="truncate">{sub.name}</span>}

                {collapsed && (
                  <div className="pointer-events-none absolute left-full z-50 ml-2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                    {sub.name}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile: horizontal scroll tabs (sidebar doesn't fit small screens) */}
      <div className="border-b border-border/80 bg-background/95 backdrop-blur md:hidden">
        <div className="scrollbar-hide flex h-10 items-center gap-1 overflow-x-auto px-4">
          {subLinks.map((sub) => (
            <Link
              key={sub.id}
              href={sub.href}
              prefetch
              className={cn(
                "relative flex h-8 shrink-0 items-center rounded-lg px-3 text-[12px] font-medium whitespace-nowrap transition-colors",
                isActiveLink(sub.href)
                  ? "bg-muted/60 text-foreground after:absolute after:bottom-0 after:left-3 after:right-3 after:h-[2px] after:rounded-full after:bg-primary"
                  : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
              )}
            >
              {sub.name}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
});