"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo } from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { sidebarGroups } from "./sidebar-data";

const statusColors: Record<string, string> = {
  success:
    "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  info: "border border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  warning:
    "border border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  error:
    "border border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300",
  neutral: "border border-border/70 bg-muted/60 text-muted-foreground",
};

interface SettingsSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsSidebar = memo(function SettingsSidebar({
  isOpen,
  onClose,
}: SettingsSidebarProps) {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === "/settings") return pathname === "/settings";
    return pathname.startsWith(href);
  };

  const SidebarContent = () => (
    <div className="space-y-6 py-4">
      {sidebarGroups.map((group) => (
        <div key={group.title}>
          <div className="mb-2 px-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/75">
            {group.title}
          </div>
          <div className="space-y-0.5 px-3">
            {group.items.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  onClick={onClose} // Auto-close on mobile
                  className={cn(
                    "group flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                    active
                      ? "border-l-[3px] border-l-primary bg-primary/10 text-primary"
                      : "border-l-[3px] border-l-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <item.icon
                      className={cn(
                        "w-4 h-4 shrink-0 transition-colors",
                        active
                          ? "text-primary"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <div
                        className={cn(
                          "truncate text-[13px] font-medium leading-tight transition-colors",
                          active
                            ? "text-primary"
                            : "group-hover:text-foreground",
                        )}
                      >
                        {item.label}
                      </div>
                      <div
                        className={cn(
                          "truncate text-[10px] transition-colors",
                          active
                            ? "text-primary/75"
                            : "text-muted-foreground/70 group-hover:text-muted-foreground",
                        )}
                      >
                        {item.sublabel}
                      </div>
                    </div>
                  </div>
                  {item.status && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors",
                        active
                          ? "border border-primary/20 bg-primary/10 leading-none text-primary"
                          : statusColors[item.statusVariant || "neutral"],
                      )}
                    >
                      {item.status}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Mobile Backdrop
      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )} */}

      {/* Sidebar - Mobile & Desktop */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-border/80 bg-card shadow-2xl transition-transform duration-300 ease-in-out lg:static lg:z-auto lg:translate-x-0 lg:shadow-none",
          isOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* Mobile Header */}
        <div className="lg:hidden flex items-center justify-between px-5 py-4 border-b">
          <span className="text-sm font-bold tracking-tight text-foreground">
            Settings Navigation
          </span>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="scrollbar-hide flex-1 overflow-y-auto">
          <SidebarContent />
        </div>
      </aside>
    </>
  );
});
