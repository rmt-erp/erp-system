"use client";
import Link from "next/link";
import { LayoutGrid, Plus } from "lucide-react";
import { NavLink } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { memo } from "react";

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
  return (
    <div
      className="absolute left-0 right-0 z-40 hidden border-t top-16 animate-megaMenuEnter border-border lg:block mega-menu-panel"
      onMouseEnter={() => onHover(hoveredNav.id)}
      onMouseLeave={onLeave}
    >
      <div className="flex items-stretch max-w-full px-4 py-5 mx-auto lg:px-6">
        <div className="flex w-[200px] shrink-0 flex-col gap-4 pr-5">
          <div className="flex items-center justify-center w-10 h-10 shadow-md rounded-xl bg-primary shadow-primary/20">
            <LayoutGrid className="w-5 h-5 text-white" />
          </div>

          <div>
            <h3 className="text-base font-semibold text-foreground">
              {hoveredNav.name}
            </h3>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              MODULE &middot; {hoveredNav.subLinks!.length}{" "}
              {hoveredNav.subLinks!.length === 1 ? "SECTION" : "SECTIONS"}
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

        <Separator
          orientation="vertical"
          className="h-auto mx-4 bg-border/70"
        />
        <div className="grid content-start w-full grid-cols-3 grid-rows-3 pl-4 gap-x-8 gap-y-1">
          {hoveredNav.subLinks!.map((sub) => (
            <Link
              key={sub.id}
              href={sub.href}
              prefetch
              className={cn(
                "group relative flex items-center gap-2.5 rounded-r-sm px-4 py-2.5 text-[13px] transition-all duration-200 surface-hover",
                pathname.startsWith(sub.href)
                  ? "bg-muted/70 font-semibold text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
              onClick={onClose}
            >
              {/* Left bar — visible on hover */}
              <span className="absolute bottom-2 left-0 top-0 w-[3px] h-full rounded-full bg-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100 " />

              {/* Dot — turns dark on hover */}
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/30 transition-colors duration-200 group-hover:bg-primary" />

              {sub.name}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
});
