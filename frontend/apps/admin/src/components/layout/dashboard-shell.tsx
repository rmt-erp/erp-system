"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { Header } from "@/components/layout/header/header";
import { SectionSidebar } from "@/components/layout/section-sidebar";
import { useFilteredNav } from "@/hooks/use-filtered-nav";
import { getActiveItem } from "@/lib/nav-utils";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const filteredLinks = useFilteredNav();

  // Works for plain links and for children of dropdown groups; the most
  // specific matching href wins (e.g. /bookings/guide-planning beats /bookings).
  const activeNav = useMemo(
    () => getActiveItem(filteredLinks, pathname),
    [pathname, filteredLinks],
  );

  const hasSectionSidebar = !!activeNav?.subLinks?.length;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="flex w-full max-w-full items-start">
        {hasSectionSidebar && (
          <SectionSidebar
            sectionId={activeNav!.id}
            sectionName={activeNav!.name}
            subLinks={activeNav!.subLinks!}
            pathname={pathname}
          />
        )}
        <main className="w-full min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}