import { NavLink } from "../types/types";

export const navLinks: NavLink[] = [
  { id: "dashboard", name: "Dashboard", href: "/dashboard" },

  // 🔹 VENDORS / INVENTORY
  {
    id: "vendors",
    name: "Vendors",
    href: "/vendors/vendor-master",
    requiredPermission: "vendors.view",
    subLinks: [
      {
        id: "vendor-master",
        name: "Vendor Master",
        href: "/vendors/vendor-master",
        requiredPermission: "vendors.view",
      },
      {
        id: "rate-cards",
        name: "Rate Cards",
        href: "/vendors/rate-cards",
        requiredPermission: "rateCards.manage",
      },
      {
        id: "hotel-inventory",
        name: "Hotel Inventory",
        href: "/vendors/hotel-inventory",
        requiredPermission: "inventory.hotels.view",
      },
      {
        id: "transport-fleet",
        name: "Transport Fleet",
        href: "/vendors/transport-fleet",
        requiredPermission: "inventory.transport.view",
      },
      {
        id: "guide-master",
        name: "Guide Master",
        href: "/vendors/guide-master",
        requiredPermission: "inventory.guides.view",
      },
      {
        id: "purchase-orders",
        name: "Purchase Orders",
        href: "/vendors/purchase-orders",
        requiredPermission: "po.view",
      },
    ],
  },

  {
    id: "services",
    name: "Services",
    href: "/services",
    // requiredPermission: "vendors.view",
  },

  // 🔹 SALES / CRM
  {
    id: "sales",
    name: "Sales",
    href: "/sales/leads",
    requiredPermission: "crm.leads.view",
    subLinks: [
      {
        id: "leads",
        name: "Leads",
        href: "/sales/leads",
        requiredPermission: "crm.leads.view",
      },
      {
        id: "customers-agencies",
        name: "Customers & Agencies",
        href: "/sales/customers-agencies",
        requiredPermission: "crm.customers.view",
      },
      {
        id: "package-builder",
        name: "Package Builder",
        href: "/sales/package-builder",
        requiredPermission: "packages.view",
      },
      {
        id: "quotations",
        name: "Quotations",
        href: "/sales/quotations",
        requiredPermission: "crm.quotations.view",
      },
      {
        id: "series-template",
        name: "Series Template",
        href: "/sales/series-template",
        requiredPermission: "seriesTemplates.manage",
      },
      {
        id: "package-catalog",
        name: "Package Catalog",
        href: "/sales/package-catalog",
        requiredPermission: "packages.view",
      },
    ],
  },

  // 🔹 BOOKINGS
  {
    id: "bookings",
    name: "Bookings",
    href: "/bookings/active-orders",
    requiredPermission: "bookings.view",
    subLinks: [
      {
        id: "active-orders",
        name: "Active Orders",
        href: "/bookings/active-orders",
        requiredPermission: "bookings.view",
      },
      {
        id: "all-bookings",
        name: "All Bookings",
        href: "/bookings/all-bookings",
        requiredPermission: "bookings.view",
      },
      {
        id: "passengers",
        name: "Passengers",
        href: "/bookings/passengers",
        requiredPermission: "passengers.manage",
      },
      {
        id: "payments-receipts",
        name: "Payments & Receipts",
        href: "/bookings/payments-receipts",
        requiredPermission: "payments.view",
      },
      {
        id: "invoices",
        name: "Invoices",
        href: "/bookings/invoices",
        requiredPermission: "invoice.view",
      },
    ],
  },

  // 🔹 FINANCE
  {
    id: "finance",
    name: "Finance",
    href: "/finance/trip-budgets",
    requiredPermission: "finance.view",
    subLinks: [
      {
        id: "trip-budgets",
        name: "Trip Budgets",
        href: "/finance/trip-budgets",
        requiredPermission: "budgets.manage",
      },
      {
        id: "extra-sales",
        name: "Extra Sales",
        href: "/finance/extra-sales",
        requiredPermission: "finance.view",
      },
      {
        id: "budget-summary",
        name: "Budget Summary",
        href: "/finance/budget-summary",
        requiredPermission: "finance.view",
      },
      {
        id: "accounts-receivable",
        name: "Accounts Receivable",
        href: "/finance/accounts-receivable",
        requiredPermission: "accounts.receivable",
      },
      {
        id: "accounts-payable",
        name: "Accounts Payable",
        href: "/finance/accounts-payable",
        requiredPermission: "accounts.payable",
      },
      {
        id: "tds-certificates",
        name: "TDS & Certificates",
        href: "/finance/tds-certificates",
        requiredPermission: "tds.manage",
      },
      {
        id: "bank-reconciliation",
        name: "Bank Reconciliation",
        href: "/finance/bank-reconciliation",
        requiredPermission: "reconciliation.perform",
      },
    ],
  },

  // 🔹 STAFF / GUIDES
  {
    id: "staff",
    name: "Staff",
    href: "/staff/duty-roster",
    requiredPermission: "staff.view",
    subLinks: [
      {
        id: "duty-roster",
        name: "Duty Roster",
        href: "/staff/duty-roster",
        requiredPermission: "staff.view",
      },
      {
        id: "staff-profiles",
        name: "Staff Profiles",
        href: "/staff/staff-profiles",
        requiredPermission: "staff.view",
      },
      {
        id: "assignment",
        name: "Assignment",
        href: "/staff/assignment",
        requiredPermission: "staff.assign",
      },
      {
        id: "payment",
        name: "Payment",
        href: "/staff/payment",
        requiredPermission: "staff.payments",
      },
      {
        id: "availability",
        name: "Availability",
        href: "/staff/availability",
        requiredPermission: "staff.availability.view",
      },
    ],
  },

  // 🔹 DOCUMENTS / REPORTS / ANALYTICS
  {
    id: "documents",
    name: "Documents",
    href: "/documents/vouchers",
    requiredPermission: "documents.view",
    subLinks: [
      {
        id: "vouchers",
        name: "Vouchers",
        href: "/documents/vouchers",
        requiredPermission: "documents.view",
      },
      {
        id: "invoice-receipts",
        name: "Invoice & Receipts",
        href: "/documents/invoice-receipts",
        requiredPermission: "documents.view",
      },
      {
        id: "itineraries",
        name: "Itineraries",
        href: "/documents/itineraries",
        requiredPermission: "documents.generate",
      },
      {
        id: "reports",
        name: "Reports",
        href: "/documents/reports",
        requiredPermission: "reports.view",
      },
      {
        id: "analytics",
        name: "Analytics",
        href: "/documents/analytics",
        requiredPermission: "analytics.view",
      },
    ],
  },

  // 🔹 SETTINGS
  {
    id: "settings",
    name: "Settings",
    href: "/settings",
    requiredPermission: "settings.view",
  },
];
