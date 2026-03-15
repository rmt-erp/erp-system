"use client";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { SubLink } from "@/app/types/types";
import { memo } from "react";

interface SubHeaderTabsProps {
  subLinks: SubLink[];
  pathname: string;
}

export const SubHeaderTabs = memo(function SubHeaderTabs({
  subLinks,
  pathname,
}: SubHeaderTabsProps) {
  return (
    <div className="border-b border-border/80 bg-background/95 backdrop-blur">
      <div className="scrollbar-hide mx-auto flex h-10 max-w-full items-center gap-1 overflow-x-auto px-4 lg:px-6">
        {subLinks.map((sub) => (
          <Link
            key={sub.id}
            href={sub.href}
            prefetch
            className={cn(
              "relative flex h-8 shrink-0 items-center rounded-lg px-3 text-[12px] font-medium transition-colors whitespace-nowrap",
              pathname.startsWith(sub.href)
                ? "bg-muted/60 text-foreground after:absolute after:bottom-0 after:left-3 after:right-3 after:h-[2px] after:rounded-full after:bg-primary"
                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
            )}
          >
            {sub.name}
          </Link>
        ))}
      </div>
    </div>
  );
});
