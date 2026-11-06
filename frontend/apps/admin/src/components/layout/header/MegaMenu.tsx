"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { NavLink } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { memo } from "react";
import { RMTLogo } from "./Logo";

interface MegaMenuProps {
  hoveredNav: NavLink;
  pathname: string;
  onClose: () => void;
  onHover: (id: string) => void;
  onLeave: () => void;
}

export const MegaMenu = memo(function MegaMenu({
  hoveredNav,
  pathname,
  onClose,
  onHover,
  onLeave,
}: MegaMenuProps) {
  const subLinks = hoveredNav.subLinks ?? [];

  return (
    // Positioned relative to the sticky <header> wrapper.
    // w-full + left-0 keeps it exactly as wide as the viewport — no overflow.
    <div
      className={cn(
        "absolute left-0 w-full z-40",
        "border-t border-border",
        "animate-megaMenuEnter mega-menu-panel",
        // hidden on mobile/tablet — only lg+
        "hidden lg:block",
      )}
      onMouseEnter={() => onHover(hoveredNav.id)}
      onMouseLeave={onLeave}
    >
      {/* Inner container: matches header padding, never exceeds viewport */}
      <div className="mx-auto flex items-stretch w-full max-w-full px-4 lg:px-6 py-5 overflow-hidden">

        {/* Left panel — fixed width */}
        <div className="flex w-[200px] shrink-0 flex-col gap-4 pr-5">
          <div className="flex items-center justify-center w-10 h-10 shadow-md rounded-xl bg-primary shadow-primary/20">
            {/* <RMTLogo iconSize={28} collapsed /> */}
          </div>

          <div>
            <h3 className="text-base font-semibold text-foreground">
              {hoveredNav.name}
            </h3>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              MODULE &middot; {subLinks.length}{" "}
              {subLinks.length === 1 ? "SECTION" : "SECTIONS"}
            </p>
          </div>

          <button className="flex flex-col items-start gap-1 p-3 mt-auto text-left border surface-hover rounded-xl border-border/70 bg-muted/40">
            <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
              Quick Create
            </p>
            <span className="flex items-center gap-1 text-xs font-medium text-primary">
              <Plus className="w-3 h-3" />
              New {hoveredNav.name.replace(/s$/, "")}
            </span>
          </button>
        </div>

        <Separator orientation="vertical" className="h-auto mx-4 bg-border/70" />

        {/* Links grid — fills remaining space, columns collapse to prevent overflow */}
        <div
          className={cn(
            "grid content-start flex-1 min-w-0 pl-4 gap-x-4 gap-y-1",
            subLinks.length <= 3
              ? "grid-cols-1"
              : subLinks.length <= 6
              ? "grid-cols-2"
              : "grid-cols-3",
          )}
        >
          {subLinks.map((sub) => (
            <Link
              key={sub.id}
              href={sub.href}
              prefetch
              className={cn(
                "group relative flex items-center gap-2.5 rounded-r-sm px-4 py-2.5 text-[13px] transition-all duration-200 surface-hover truncate",
                pathname.startsWith(sub.href)
                  ? "bg-muted/70 font-semibold text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
              onClick={onClose}
            >
              <span className="absolute bottom-2 left-0 top-0 w-[3px] h-full rounded-full bg-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/30 transition-colors duration-200 group-hover:bg-primary" />
              <span className="truncate">{sub.name}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
});