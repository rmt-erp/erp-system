"use client";

import { memo, useState, useRef, useCallback, useEffect, useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";

import { NavLinks } from "./NavLinks";
import { RMTLogo } from "@/components/layout/header/Logo";
import { SubHeaderTabs } from "./SubHeaderTabs";
import { RightSection } from "./RightSection";
import { MobileNav } from "./MobileNav";
import { Separator } from "@/components/ui/separator";
import { useFilteredNav } from "@/hooks/use-filtered-nav";

const MegaMenu = dynamic(() => import("./MegaMenu").then((m) => m.MegaMenu), {
  ssr: false,
});

const FREQUENT_ROUTES = [
  "/dashboard",
  "/crm",
  "/bookings",
  "/packages",
  "/settings",
];

export const Header = memo(function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const filteredLinks = useFilteredNav();

  const [hoveredNavId, setHoveredNavId] = useState<string | null>(null);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const leaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // ── Hydration guard ────────────────────────────────────────────
  useEffect(() => setMounted(true), []);

  // ── Derived ────────────────────────────────────────────────────
  const hoveredNav = useMemo(
    () => filteredLinks.find((n) => n.id === hoveredNavId),
    [hoveredNavId, filteredLinks],
  );

  const showMegaMenu =
    megaMenuOpen && hoveredNav?.subLinks && hoveredNav.subLinks.length > 0;

  const activeNav = useMemo(
    () =>
      filteredLinks.find((nav) => {
        if (pathname === nav.href) return true;
        if (nav.subLinks?.some((sub) => pathname.startsWith(sub.href)))
          return true;
        return pathname.startsWith(nav.href + "/");
      }),
    [pathname, filteredLinks],
  );

  // ── Effects ────────────────────────────────────────────────────
  useEffect(() => {
    FREQUENT_ROUTES.forEach((route) => router.prefetch(route));
  }, [router]);

  useEffect(
    () => () => {
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
    },
    [],
  );

  // ── Handlers ───────────────────────────────────────────────────
  const handleNavEnter = useCallback(
    (id: string) => {
      // Itinerary uses SubHeaderTabs for sub-navigation; skip hover MegaMenu for it.
      if (id === "itinerary") return;
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
      setHoveredNavId(id);
      const nav = filteredLinks.find((n) => n.id === id);
      setMegaMenuOpen(!!nav?.subLinks?.length);
    },
    [filteredLinks],
  );

  const handleNavLeave = useCallback(() => {
    leaveTimeoutRef.current = setTimeout(() => {
      setMegaMenuOpen(false);
      setHoveredNavId(null);
    }, 120);
  }, []);

  // ── Render ─────────────────────────────────────────────────────
  return (
    <header className="sticky top-0 z-50 w-full">
      <div className="relative border-b border-border bg-sidebar text-sidebar-foreground shadow-lg shadow-black/10 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-full items-center gap-2 px-4 lg:px-6">
          {/* Logo */}
          <RMTLogo iconSize={36} collapsed={false} />

          <Separator
            orientation="vertical"
            className="mx-2 hidden h-6 bg-border/80 md:block"
          />

          {/* Desktop nav — only after hydration to prevent mismatch */}
          <div className="hidden md:flex md:flex-1">
            {mounted && (
              <NavLinks
                navLinks={filteredLinks}
                pathname={pathname}
                onHover={handleNavEnter}
                onLeave={handleNavLeave}
              />
            )}
          </div>

          {/* Right section: search + notifications + user */}
          <div className="ml-auto flex items-center gap-1.5">
            {mounted ? (
              <>
                <RightSection />
                <MobileNav
                  filteredLinks={filteredLinks}
                  open={mobileOpen}
                  onOpenChange={setMobileOpen}
                />
              </>
            ) : (
              // Skeleton placeholder so layout doesn't shift during hydration
              <div className="flex items-center gap-1.5">
                <div className="h-8 w-8 rounded-md bg-sidebar-accent/30 animate-pulse" />
                <div className="h-8 w-8 rounded-md bg-sidebar-accent/30 animate-pulse" />
                <div className="hidden md:flex h-8 w-32 rounded-md bg-sidebar-accent/30 animate-pulse" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-header tabs for active section */}
      {activeNav?.subLinks && (
        <SubHeaderTabs
          subLinks={activeNav.subLinks ?? []}
          pathname={pathname}
        />
      )}

      {/* Mega menu */}
      {showMegaMenu && hoveredNav && (
        <MegaMenu
          hoveredNav={hoveredNav}
          pathname={pathname}
          onHover={handleNavEnter}
          onLeave={handleNavLeave}
          onClose={() => setMegaMenuOpen(false)}
        />
      )}
    </header>
  );
});