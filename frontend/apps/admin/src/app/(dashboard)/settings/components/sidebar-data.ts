import { RMTLogo } from "@/components/layout/header/Logo";
import {
  LayoutGrid,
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
  Sparkles,
  Building,
} from "lucide-react";

export interface SidebarItem {
  label: string;
  sublabel: string;
  href: string;
  icon: React.ElementType;
  status?: string;
  statusVariant?: "success" | "info" | "warning" | "error" | "neutral";
}

export interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

export const sidebarGroups: SidebarGroup[] = [
  {
    title: "FOUNDATION",
    items: [
      {
        label: "Settings Overview",
        sublabel: "All sections",
        href: "/settings",
        icon: RMTLogo,
      },
    ],
  },
  {
    title: "FY & FINANCE",
    items: [
      {
        label: "Fiscal Year",
        sublabel: "Periods & calendar",
        href: "/settings/fiscalYear",
        icon: Calendar,
        status: "Active",
        statusVariant: "success",
      },
      {
        label: "Currencies & Rates",
        sublabel: "6 currencies",
        href: "/settings/currency",
        icon: DollarSign,
        status: "Set",
        statusVariant: "success",
      },
      {
        label: "Financial Policy",
        sublabel: "TDS, VAT, numbering",
        href: "/settings/financial-policy",
        icon: FileText,
        status: "Configured",
        statusVariant: "success",
      },
    ],
  },
  {
    title: "COMPANY",
    items: [
      {
        label: "Companies",
        sublabel: "Manage companies",
        href: "/settings/brands",
        icon: Building2,
        status: "Active",
        statusVariant: "success",
      },
      {
        label: "Expense Heads",
        sublabel: "Cost categories",
        href: "/settings/expense-heads",
        icon: Briefcase,
        status: "10 heads",
        statusVariant: "success",
      },
    ],
  },
  {
    title: "ACCESS CONTROL",
    items: [
      {
        label: "Users",
        sublabel: "5 active users",
        href: "/settings/users",
        icon: Users,
        status: "Active",
        statusVariant: "success",
      },
      {
        label: "Roles & Permissions",
        sublabel: "8 roles · access matrix",
        href: "/settings/roles",
        icon: Shield,
        status: "Review",
        statusVariant: "warning",
      },
      {
        label: "Departments",
        sublabel: "Transport, Ticketing, Hotel, Permit",
        href: "/settings/departments",
        icon: Building,
        status: "Active",
        statusVariant: "success",
      },
    ],
  },
  {
    title: "INVENTORY MASTERS",
    items: [
      {
        label: "Inventory Setup",
        sublabel: "Vendor categories, types",
        href: "/settings/inventory-setup",
        icon: Warehouse,
        status: "Done",
        statusVariant: "success",
      },
      {
        label: "Destinations & Codes",
        sublabel: "Airports & city codes",
        href: "/settings/destinations",
        icon: MapPin,
        status: "Done",
        statusVariant: "success",
      },
      {
        label: "Seasons",
        sublabel: "Peak, Off, Shoulder",
        href: "/settings/seasons",
        icon: Sun,
        status: "Check",
        statusVariant: "warning",
      },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      {
        label: "Audit Log",
        sublabel: "All setting changes",
        href: "/settings/audit-log",
        icon: ClipboardList,
      },
      {
        label: "Notifications",
        sublabel: "Alerts & approval flows",
        href: "/settings/notifications",
        icon: Bell,
        status: "Setup",
        statusVariant: "info",
      },
      {
        label: "AI Integration",
        sublabel: "ChatGPT API key",
        href: "/settings/ai-integration",
        icon: Sparkles,
      },
    ],
  },
];