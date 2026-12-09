"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { clearAuthCookies } from "@/lib/auth";
import { NavLink } from "@/app/types/types";
import { getActiveItem } from "@/lib/nav-utils";
import { TaskNavBadge } from "./TaskNavBadge";

import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { FiscalYearSelector } from '@/components/FiscalYearSelector';

interface MobileNavProps {
  filteredLinks: NavLink[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function FiscalYearSwitcherMobile() {
  const { years, selectedFyId, setSelectedFyId, loading } = useFiscalYear();
  return (
    <FiscalYearSelector
      years={years}
      selectedFyId={selectedFyId}
      onChange={setSelectedFyId}
      loading={loading}
      className="w-full"
    />
  );
}

export function MobileNav({
  filteredLinks,
  open,
  onOpenChange,
}: MobileNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();

  const userInitials = user
    ? `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase()
    : "?";
  const userFullName = user ? `${user.firstName} ${user.lastName}` : "Guest";
  const userRole = user?.roles?.[0]?.replace(/_/g, " ") ?? "";

  const handleLogout = useCallback(() => {
    clearAuthCookies();
    router.push("/login");
  }, [router]);

  // Most specific match wins, so /bookings/guide-planning doesn't also light up Bookings.
  const activeItemId = getActiveItem(filteredLinks, pathname)?.id;
  const isNavActive = (nav: NavLink) => nav.id === activeItemId;

  const renderLink = (nav: NavLink) => (
    <div key={nav.id}>
      <Link
        href={nav.href}
        prefetch
        onClick={() => onOpenChange(false)}
        className={cn(
          "flex items-center rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors",
          isNavActive(nav)
            ? "bg-sidebar-primary text-sidebar-primary-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        {nav.name}
        {nav.id === "my-tasks" && <TaskNavBadge active={isNavActive(nav)} />}
      </Link>

      {nav.subLinks && isNavActive(nav) && (
        <div className="mb-1 ml-4 mt-0.5 border-l border-border pl-3 flex flex-col gap-0.5">
          {nav.subLinks.map((sub) => (
            <Link
              key={sub.id}
              href={sub.href}
              prefetch
              onClick={() => onOpenChange(false)}
              className={cn(
                "block rounded px-3 py-1.5 text-[12px] transition-colors",
                pathname.startsWith(sub.href)
                  ? "font-medium text-sidebar-foreground"
                  : "text-sidebar-foreground/60 hover:text-sidebar-foreground",
              )}
            >
              {sub.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden h-8 w-8 text-sidebar-foreground/70 hover:bg-sidebar-accent/60"
          aria-label="Open menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </Button>
      </SheetTrigger>

      <SheetContent
        side="left"
        className="w-72 p-0 bg-sidebar text-sidebar-foreground border-border flex flex-col"
      >
        <SheetHeader className="px-4 py-4 border-b border-border shrink-0">
          <SheetTitle className="text-left text-sm font-semibold text-sidebar-foreground">
            Navigation
          </SheetTitle>
        </SheetHeader>

        {/* Fiscal year switcher for mobile */}
        <div className="px-4 py-2 border-b border-border shrink-0">
          <FiscalYearSwitcherMobile />
        </div>

        <ScrollArea className="flex-1">
          <nav className="flex flex-col gap-0.5 p-3">
            {filteredLinks.map((nav) =>
              nav.children?.length ? (
                // Dropdown group: small heading, children listed beneath it
                <div key={nav.id} className="mt-2">
                  <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/45">
                    {nav.name}
                  </p>
                  <div className="flex flex-col gap-0.5">
                    {nav.children.map(renderLink)}
                  </div>
                </div>
              ) : (
                renderLink(nav)
              ),
            )}
          </nav>
        </ScrollArea>

        {/* User footer */}
        <div className="shrink-0 border-t border-border p-4">
          <div className="flex items-center gap-3">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium truncate">{userFullName}</p>
              <p className="text-[11px] capitalize text-sidebar-foreground/50 truncate">
                {userRole}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 px-2"
              onClick={handleLogout}
            >
              Log out
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}