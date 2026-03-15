"use client";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { memo } from "react";

export const Logo = memo(function Logo() {
  return (
    <Link href="/dashboard" prefetch className="mr-6 flex items-center gap-2.5">
      <div className="flex h-7 w-7 items-center justify-center rounded-md bg-sidebar-primary">
        <LayoutGrid className="h-3.5 w-3.5 text-sidebar-primary-foreground" />
      </div>
      <div>
        <p className="text-[13px] font-semibold leading-none tracking-tight text-sidebar-foreground">
          Royal Mountain
        </p>
        <span className="text-[10px] leading-none text-sidebar-foreground/65">
          ERP 2026/27 AD.
        </span>
      </div>
    </Link>
  );
});
