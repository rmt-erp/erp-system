"use client";
import Link from "next/link";
import { NavLink as NavLinkType } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { memo } from "react";
import { TaskNavBadge } from "./TaskNavBadge";

interface NavLinksProps {
  navLinks: NavLinkType[];
  pathname: string;
  onHover: (id: string) => void;
  onLeave: () => void;
}

export const NavLinks = memo(function NavLinks({
  navLinks,
  pathname,
  onHover,
  onLeave,
}: NavLinksProps) {
  const isNavActive = (nav: NavLinkType) => {
    if (pathname === nav.href) return true;
    if (nav.subLinks?.some((sub) => pathname.startsWith(sub.href))) return true;
    return pathname.startsWith(nav.href + "/");
  };

  return (
    <nav className="hidden md:flex h-11 items-center gap-4  flex-1 ">
      {navLinks.map((nav) => (
        <div
          key={nav.id}
          className="relative flex h-full items-center"
          onMouseEnter={() => onHover(nav.id)}
          onMouseLeave={onLeave}
        >
          <Link
            href={nav.href}
            prefetch
            className={cn(
              "flex h-8 items-center rounded-lg px-3 text-[12.5px] font-medium transition-all duration-200",
              isNavActive(nav)
                ? "bg-orange-500 text-white shadow-sm"
                : "text-foreground/75 hover:bg-orange/10 hover:text-orange",
            )}
          >
            {nav.name}
            {nav.id === "my-tasks" && <TaskNavBadge active={isNavActive(nav)} />}
          </Link>
        </div>
      ))}
    </nav>
  );
});