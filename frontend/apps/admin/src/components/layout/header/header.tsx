"use client";
import { memo, useState, useRef, useCallback, useEffect, useMemo } from "react";
import { NavLinks } from "./NavLinks";
import { Logo } from "./Logo";
import { RightSection } from "./RightSection";
import { SubHeaderTabs } from "./SubHeaderTabs";
import { usePathname, useRouter } from "next/navigation";
import { navLinks } from "@/app/data/navLinks";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";

const MegaMenu = dynamic(
  () => import("./MegaMenu").then((m) => m.MegaMenu),
  { ssr: false },
);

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
  const [hoveredNavId, setHoveredNavId] = useState<string | null>(null);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const leaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const hoveredNav = useMemo(
    () => navLinks.find((n) => n.id === hoveredNavId),
    [hoveredNavId],
  );
  const showMegaMenu =
    megaMenuOpen && hoveredNav?.subLinks && hoveredNav.subLinks.length > 0;

  const activeNav = useMemo(
    () =>
      navLinks.find((nav) => {
        if (pathname === nav.href) return true;
        if (nav.subLinks?.some((sub) => pathname.startsWith(sub.href))) return true;
        return pathname.startsWith(nav.href + "/");
      }),
    [pathname],
  );

  useEffect(() => {
    FREQUENT_ROUTES.forEach((route) => router.prefetch(route));
  }, [router]);

  useEffect(
    () => () => {
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
    },
    [],
  );

  const handleNavEnter = useCallback((id: string) => {
    if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
    setHoveredNavId(id);
    const nav = navLinks.find((n) => n.id === id);
    setMegaMenuOpen(nav?.subLinks && nav.subLinks.length > 0 ? true : false);
  }, []);

  const handleNavLeave = useCallback(() => {
    leaveTimeoutRef.current = setTimeout(() => {
      setMegaMenuOpen(false);
      setHoveredNavId(null);
    }, 120);
  }, []);

  const toggleMobileMenu = useCallback(() => {
    setMobileMenuOpen((prev) => !prev);
  }, []);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
  }, []);

  const isNavActive = (nav: (typeof navLinks)[0]) => {
    if (pathname === nav.href) return true;
    if (nav.subLinks?.some((sub) => pathname.startsWith(sub.href))) return true;
    return pathname.startsWith(nav.href + "/");
  };

  return (
    <header className="sticky top-0 z-50 w-full">
      <div className="relative border-b border-border bg-sidebar text-sidebar-foreground shadow-lg shadow-black/10 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-full items-center gap-4 px-4 md:gap-1 lg:px-6">
          <Logo />

          {/* Mobile hamburger */}
          <button
            className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card/40 transition-colors hover:bg-muted/60 md:hidden"
            onClick={toggleMobileMenu}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5 text-foreground" />
            ) : (
              <Menu className="h-5 w-5 text-foreground" />
            )}
          </button>

          {/* Desktop separator + nav */}
          <Separator
            orientation="vertical"
            className="mx-2 hidden h-full bg-border/80 md:block"
          />
          <NavLinks
            navLinks={navLinks}
            pathname={pathname}
            onHover={handleNavEnter}
            onLeave={handleNavLeave}
          />
          <Separator
            orientation="vertical"
            className="mx-2 hidden h-full bg-border/80 md:block"
          />
          <RightSection />
        </div>
      </div>

      {/* Mobile Navigation Dropdown */}
      {mobileMenuOpen && (
        <div className="absolute left-0 top-11 z-40 max-h-[calc(100vh-44px)] w-full overflow-y-auto border-t border-border bg-sidebar shadow-xl backdrop-blur-xl md:hidden">
          <nav className="flex flex-col px-4 py-3 gap-1">
            {navLinks.map((nav) => (
              <div key={nav.id}>
                <Link
                  href={nav.href}
                  prefetch
                  onClick={closeMobileMenu}
                  className={cn(
                    "flex items-center rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors",
                    isNavActive(nav)
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  {nav.name}
                </Link>
                {nav.subLinks && isNavActive(nav) && (
                  <div className="mb-1 ml-4 border-l border-border pl-3">
                    {nav.subLinks.map((sub) => (
                      <Link
                        key={sub.id}
                        href={sub.href}
                        prefetch
                        onClick={closeMobileMenu}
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
            ))}
          </nav>
          {/* Mobile user info */}
          <div className="flex items-center gap-3 border-t border-border px-4 py-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white">
              SA
            </div>
            <span className="text-[12px] font-medium text-sidebar-foreground/75">Admin</span>
          </div>
        </div>
      )}

      {activeNav?.subLinks && (
        <SubHeaderTabs subLinks={activeNav.subLinks} pathname={pathname} />
      )}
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
