"use client";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { NavLink as NavLinkType } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { memo } from "react";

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
                ? "bg-primary/80 text-primary-foreground shadow-sm"
                : "text-foreground/75 hover:bg-primary/10 hover:text-primary",
            )}
          >
            {nav.name}
            {nav.subLinks && nav.subLinks.length > 0 && (
              <ChevronDown className="ml-1 h-4 w-4" />
            )}
          </Link>
        </div>
      ))}
    </nav>
  );
});
