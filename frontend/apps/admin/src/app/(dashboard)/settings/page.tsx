"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  DollarSign,
  FileText,
  Building2,
  Briefcase,
  Users,
  Shield,
  Warehouse,
  MapPin,
  Sun,
  ClipboardList,
  Bell,
  Info,
  Building,
} from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { SETTINGS_CARD_ACCESS, hasAnySettingsAreaPermission } from "./settings-access";

interface SettingCard {
  title: string;
  description: string;
  href: string;
  icon: React.ElementType;
  iconColor: string;
  status?: string;
  statusVariant?: "success" | "info" | "warning";
}

const statusClasses: Record<NonNullable<SettingCard["statusVariant"]>, string> = {
  success:
    "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  info: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  warning:
    "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

const settingsCards: SettingCard[] = [
  {
    title: "Fiscal Year",
    description: "Periods & calendar",
    href: "/settings/fiscalYear",
    icon: Calendar,
    iconColor: "text-rose-500",
    status: "Active",
    statusVariant: "success",
  },
  {
    title: "Currencies & Rates",
    description: "6 currencies",
    href: "/settings/currency",
    icon: DollarSign,
    iconColor: "text-emerald-500",
    status: "Set",
    statusVariant: "success",
  },
  {
    title: "Financial Policy",
    description: "TDS, VAT, numbering",
    href: "/settings/financial-policy",
    icon: FileText,
    iconColor: "text-blue-500",
    status: "Configured",
    statusVariant: "success",
  },
  {
    title: "Brands",
    description: "3 brands",
    href: "/settings/brands",
    icon: Building2,
    iconColor: "text-slate-600",
    status: "Active",
    statusVariant: "success",
  },
  {
    title: "Expense Heads",
    description: "Cost categories",
    href: "/settings/expense-heads",
    icon: Briefcase,
    iconColor: "text-slate-500",
    status: "10 heads",
    statusVariant: "success",
  },
  {
    title: "Users",
    description: "5 active users",
    href: "/settings/users",
    icon: Users,
    iconColor: "text-emerald-600",
    status: "Active",
    statusVariant: "success",
  },
  {
    title: "Roles & Permissions",
    description: "8 roles · access matrix",
    href: "/settings/roles",
    icon: Shield,
    iconColor: "text-amber-600",
    status: "Review",
    statusVariant: "warning",
  },
  {
    title: "Departments",
    description: "Transport, Ticketing, Hotel, Permit",
    href: "/settings/departments",
    icon: Building,
    iconColor: "text-indigo-500",
    status: "Active",
    statusVariant: "success",
  },
  {
    title: "Inventory Setup",
    description: "Vendor categories, types",
    href: "/settings/inventory-setup",
    icon: Warehouse,
    iconColor: "text-slate-500",
    status: "Done",
    statusVariant: "success",
  },
  {
    title: "Destinations & Codes",
    description: "Airports & city codes",
    href: "/settings/destinations",
    icon: MapPin,
    iconColor: "text-red-500",
    status: "Done",
    statusVariant: "success",
  },
  {
    title: "Seasons",
    description: "Peak, Off, Shoulder",
    href: "/settings/seasons",
    icon: Sun,
    iconColor: "text-lime-500",
    status: "Check",
    statusVariant: "warning",
  },
  {
    title: "Audit Log",
    description: "All setting changes",
    href: "/settings/audit-log",
    icon: ClipboardList,
    iconColor: "text-slate-500",
  },
  {
    title: "Notifications",
    description: "Alerts & approval flows",
    href: "/settings/notifications",
    icon: Bell,
    iconColor: "text-amber-500",
    status: "Setup",
    statusVariant: "info",
  },
];

export default function SettingsPage() {
  const roles = useAuthStore((s) => s.user?.roles ?? []);
  const permissions = useAuthStore((s) => s.user?.permissions ?? []);
  const isSuperAdmin = roles.includes("super_admin");

  // Only show cards this role actually has access to — a role scoped to a
  // single granular permission (e.g. just "roles.view") no longer sees every
  // other Settings page in this grid.
  const visibleCards = isSuperAdmin
    ? settingsCards
    : settingsCards.filter((card) => {
        const access = SETTINGS_CARD_ACCESS.find((a) => a.href === card.href);
        if (!access) return hasAnySettingsAreaPermission(permissions, ["settings.view"]);
        return hasAnySettingsAreaPermission(permissions, [access.viewPermission]);
      });

  const completedCount = visibleCards.filter(
    (c) =>
      c.status && ["Active", "Set", "Configured", "Done"].includes(c.status),
  ).length;

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Settings - M0</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Foundation for all modules · Complete all sections
        </p>
      </div>

      {/* Info Banner */}
      <div className="surface-panel flex items-start gap-3 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div>
          <p className="text-sm font-medium text-foreground">
            Settings are the foundation of the ERP
          </p>
          <p className="text-sm text-muted-foreground">
            All modules inherit configuration from here. Critical changes
            require Super Admin.
          </p>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleCards.map((card) => (
          <Link key={card.href} href={card.href}>
            <div className="surface-hover flex h-full cursor-pointer flex-col gap-3 rounded-xl border border-border/80 bg-card p-5 shadow-sm">
              <card.icon className={cn("w-6 h-6", card.iconColor)} />
              <div>
                <h3 className="text-sm font-semibold">{card.title}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {card.description}
                </p>
              </div>
              {card.status && (
                <Badge
                  variant="outline"
                  className={cn(
                    "mt-auto self-start border",
                    statusClasses[card.statusVariant ?? "info"],
                  )}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current mr-1" />
                  {card.status}
                </Badge>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}