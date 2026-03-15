import { NavLink } from "../types/types";

export const navLinks: NavLink[] = [
  { id: "dashboard", name: "Dashboard", href: "/dashboard" },
  {
    id: "vendors",
    name: "Vendors",
    href: "/vendors/vendor-master",
    subLinks: [
      {
        id: "vendor-master",
        name: "Vendor Master",
        href: "/vendors/vendor-master",
      },
      { id: "rate-cards", name: "Rate Cards", href: "/vendors/rate-cards" },
      {
        id: "hotel-inventory",
        name: "Hotel Inventory",
        href: "/vendors/hotel-inventory",
      },
      {
        id: "transport-fleet",
        name: "Transport Fleet",
        href: "/vendors/transport-fleet",
      },
      {
        id: "guide-master",
        name: "Guide Master",
        href: "/vendors/guide-master",
      },
      {
        id: "availability-calendar",
        name: "Availability Calendar",
        href: "/vendors/availability-calendar",
      },
      {
        id: "purchase-orders",
        name: "Purchase Orders",
        href: "/vendors/purchase-orders",
      },
    ],
  },
  {
    id: "sales",
    name: "Sales",
    href: "/sales/customers-agencies",
    subLinks: [
      { id: "leads", name: "Leads", href: "/sales/leads" },
      {
        id: "customers-agencies",
        name: "Customers & Agencies",
        href: "/sales/customers-agencies",
      },
      {
        id: "package-builder",
        name: "Package Builder",
        href: "/sales/package-builder",
      },
      { id: "quotations", name: "Quotations", href: "/sales/quotations" },
      {
        id: "series-template",
        name: "Series Template",
        href: "/sales/series-template",
      },
      {
        id: "package-catalog",
        name: "Package Catalog",
        href: "/sales/package-catalog",
      },
    ],
  },
  {
    id: "bookings",
    name: "Bookings",
    href: "/bookings/active-orders",
    subLinks: [
      {
        id: "active-orders",
        name: "Active Orders",
        href: "/bookings/active-orders",
      },
      {
        id: "all-bookings",
        name: "All Bookings",
        href: "/bookings/all-bookings",
      },
      { id: "passengers", name: "Passengers", href: "/bookings/passengers" },
      {
        id: "day-programme",
        name: "Day Programme",
        href: "/bookings/day-programme",
      },
      {
        id: "rooming-lists",
        name: "Rooming Lists",
        href: "/bookings/rooming-lists",
      },
      {
        id: "payments-receipts",
        name: "Payments & Receipts",
        href: "/bookings/payments-receipts",
      },
      { id: "invoices", name: "Invoices", href: "/bookings/invoices" },
    ],
  },
  {
    id: "finance",
    name: "Finance",
    href: "/finance/trip-budgets",
    subLinks: [
      {
        id: "trip-budgets",
        name: "Trip Budgets",
        href: "/finance/trip-budgets",
      },
      { id: "extra-sales", name: "Extra Sales", href: "/finance/extra-sales" },
      {
        id: "budget-summary",
        name: "Budget Summary",
        href: "/finance/budget-summary",
      },
      {
        id: "accounts-receivable",
        name: "Accounts Receivable",
        href: "/finance/accounts-receivable",
      },
      {
        id: "accounts-payable",
        name: "Accounts Payable",
        href: "/finance/accounts-payable",
      },
      {
        id: "tds-certificates",
        name: "TDS & Certificates",
        href: "/finance/tds-certificates",
      },
      {
        id: "bank-reconciliation",
        name: "Bank Reconciliation",
        href: "/finance/bank-reconciliation",
      },
    ],
  },
  {
    id: "guides",
    name: "Guides",
    href: "/guides/duty-roaster",
    subLinks: [
      {
        id: "duty-roaster",
        name: "Duty Roster",
        href: "/guides/duty-roaster",
      },
      {
        id: "guide-profiles",
        name: "Guide Profiles",
        href: "/guides/guide-profiles",
      },
      { id: "assignment", name: "Assignment", href: "/guides/assignment" },
      { id: "payment", name: "Payment", href: "/guides/payment" },
      {
        id: "budget-tracker",
        name: "Budget Tracker",
        href: "/guides/budget-tracker",
      },
      { id: "performance", name: "Performance", href: "/guides/performance" },
    ],
  },
  {
    id: "documents",
    name: "Documents",
    href: "/documents/vouchers",
    subLinks: [
      { id: "vouchers", name: "Vouchers", href: "/documents/vouchers" },
      {
        id: "invoice-receipts",
        name: "Invoice & Receipts",
        href: "/documents/invoice-receipts",
      },
      {
        id: "itineraries",
        name: "Itineraries",
        href: "/documents/itineraries",
      },
      { id: "reports", name: "Reports", href: "/documents/reports" },
      { id: "analytics", name: "Analytics", href: "/documents/analytics" },
    ],
  },
  { id: "settings", name: "Settings", href: "/settings" },
];
