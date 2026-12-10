"use client";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { NavLink as NavLinkType } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { getActiveTopId } from "@/lib/nav-utils";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { TaskNavBadge } from "./TaskNavBadge";

interface NavLinksProps {
  navLinks: NavLinkType[];
  pathname: string;
  onHover: (id: string) => void;
  onLeave: () => void;
}

const itemBase =
  "flex h-8 items-center rounded-lg px-3 text-[12.5px] font-medium transition-all duration-200";
const itemActive = "bg-orange-500 text-white shadow-sm";
const itemIdle = "text-foreground/75 hover:bg-orange/10 hover:text-orange";

export const NavLinks = memo(function NavLinks({
  navLinks,
  pathname,
  onHover,
  onLeave,
}: NavLinksProps) {
  // Which dropdown group (if any) is open.
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimer = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };

  useEffect(() => clearCloseTimer, []);

  // Close any open dropdown after navigating.
  useEffect(() => setOpenGroupId(null), [pathname]);

  const openGroup = useCallback((id: string) => {
    clearCloseTimer();
    setOpenGroupId(id);
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimer.current = setTimeout(() => setOpenGroupId(null), 120);
  }, []);

  // Top-level entry to highlight (a group lights up when one of its children is active).
  const activeTopId = getActiveTopId(navLinks, pathname);

  return (
    <nav className="hidden md:flex h-11 items-center gap-4  flex-1 ">
      {navLinks.map((nav) => {
        const isActive = nav.id === activeTopId;

        // ── Dropdown group ──────────────────────────────────────────
        if (nav.children?.length) {
          const open = openGroupId === nav.id;
          return (
            <div
              key={nav.id}
              className="relative flex h-full items-center"
              onMouseEnter={() => {
                onHover(nav.id); // closes the mega menu (groups have no subLinks)
                openGroup(nav.id);
              }}
              onMouseLeave={() => {
                onLeave();
                scheduleClose();
              }}
            >
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => (open ? setOpenGroupId(null) : openGroup(nav.id))}
                className={cn(itemBase, "gap-1", isActive ? itemActive : itemIdle)}
              >
                {nav.name}
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200",
                    open && "rotate-180",
                  )}
                />
              </button>

              {open && (
                <div
                  role="menu"
                  className="absolute left-0 top-full z-50 min-w-[190px] rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                >
                  {nav.children.map((child) => {
                    const childActive = getActiveTopId([child], pathname) === child.id;
                    return (
                      <Link
                        key={child.id}
                        href={child.href}
                        prefetch
                        role="menuitem"
                        onClick={() => setOpenGroupId(null)}
                        className={cn(
                          "flex items-center rounded-md px-3 py-2 text-[12.5px] font-medium transition-colors",
                          childActive
                            ? "bg-orange-500/10 text-orange-600"
                            : "text-foreground/75 hover:bg-muted hover:text-foreground",
                        )}
                      >
                        {child.name}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }

        // ── Plain link ──────────────────────────────────────────────
        return (
          <div
            key={nav.id}
            className="relative flex h-full items-center"
            onMouseEnter={() => {
              setOpenGroupId(null);
              onHover(nav.id);
            }}
            onMouseLeave={onLeave}
          >
            <Link
              href={nav.href}
              prefetch
              className={cn(itemBase, isActive ? itemActive : itemIdle)}
            >
              {nav.name}
              {nav.id === "my-tasks" && <TaskNavBadge active={isActive} />}
            </Link>
          </div>
        );
      })}
    </nav>
  );
});