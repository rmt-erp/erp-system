"use client";
import { Separator } from "@/components/ui/separator";
import { Bell, CalendarDays } from "lucide-react";
import { memo } from "react";

export const RightSection = memo(function RightSection() {
  return (
    <div className="hidden md:flex ml-auto items-center justify-items-start">
      <div className="hidden lg:flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-1 shadow-sm">
        <CalendarDays className="h-3 w-3 text-emerald-600 dark:text-emerald-300" />
        <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
          FY 2026/27
        </span>
      </div>

      <Separator
        orientation="vertical"
        className="mx-2 hidden h-16 bg-border lg:block"
      />

      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white shadow-md shadow-amber-500/20">
          SA
        </div>
        <span className="hidden lg:inline text-[12px] font-medium text-sidebar-foreground/75">Admin</span>
      </div>

      <Separator
        orientation="vertical"
        className="mx-2 hidden h-16 bg-border lg:block"
      />

      <button className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/40 transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring/40">
        <Bell className="h-4 w-4 text-sidebar-foreground/75" />
        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-sidebar" />
      </button>

      <div className="flex h-5 min-w-[20px] items-center justify-center rounded bg-red-500 px-1.5 text-[10px] font-bold text-white">
        3
      </div>
    </div>
  );
});
