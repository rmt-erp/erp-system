// app/data/navLinks.ts
// Finance group re-added (double-entry accounting); Itinerary has sub-navigation
import { NavLink } from "../types/types";

export const navLinks: NavLink[] = [
  // Main dashboard — only shown to users granted "dashboard.view"
  // (Settings → Roles → Dashboard → View Main Dashboard). Everyone else
  // lands on the Department Dashboard instead (see defaultLandingPath()).
  {
    id: "dashboard",
    name: "Dashboard",
    href: "/dashboard",
    requiredPermission: "dashboard.view",
  },

  // Super Admin / Admin / Accounts department only (filtered in use-filtered-nav).
  {
    id: "accounts-dashboard",
    name: "Accounts",
    href: "/accounts-dashboard",
  },

  // ── PARTNER (dropdown) ───────────────────────────────────────────────────
  // Dropdown trigger only — no page of its own. Vendors keeps its own
  // sub-navigation (shown in the left section sidebar).
  {
    id: "partner",
    name: "Partner",
    href: "/vendors/vendor-master",
    children: [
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
      { id: "services", name: "Services", href: "/services", requiredPermission: "services.view" },
    ],
  },

  // ── ITINERARY (replaces Finance in navigation) ────────────────────────────
  {
    id: "itinerary",
    name: "Itinerary",
    href: "/itinerary/all",
    requiredPermission: "itinerary.view",
    subLinks: [
      {
        id: "itinerary-all",
        name: "Itineraries",
        href: "/itinerary/all",
        requiredPermission: "itinerary.view",
      },
      {
        id: "itinerary-new",
        name: "Create Itinerary",
        href: "/itinerary",
        requiredPermission: "itinerary.create",
      },
      {
        id: "itinerary-sent-email",
        name: "Email Logs",
        href: "/itinerary/sent-email",
        requiredPermission: "itinerary.view",
      },
      {
        id: "itinerary-email-templates",
        name: "Email Templates",
        href: "/itinerary/email-templates",
        requiredPermission: "itinerary.edit",
      },
    ],
  },

  // ── CRM ───────────────────────────────────────────────────────────────────
  // {
  //   id: "crm",
  //   name: "CRM",
  //   href: "/crm",
  //   requiredPermission: "crm.leads.view",
  //   subLinks: [
  //     {
  //       id: "crm-overview",
  //       name: "Overview",
  //       href: "/crm",
  //       requiredPermission: "crm.leads.view",
  //     },
  //     {
  //       id: "crm-leads",
  //       name: "Leads",
  //       href: "/crm/leads",
  //       requiredPermission: "crm.leads.view",
  //     },
  //     {
  //       id: "crm-lead-sources",
  //       name: "Lead Sources",
  //       href: "/crm/leads/sources",
  //       requiredPermission: "crm.leadSources.view",
  //     },
  //     {
  //       id: "crm-customers",
  //       name: "Customers",
  //       href: "/crm/customers",
  //       requiredPermission: "crm.customers.view",
  //     },
  //     {
  //       id: "crm-quotations",
  //       name: "Quotations",
  //       href: "/crm/quotations",
  //       requiredPermission: "crm.quotations.view",
  //     },
  //     {
  //       id: "crm-pipeline",
  //       name: "Pipeline",
  //       href: "/crm/pipeline",
  //       // No dedicated crm.pipeline.view permission — gated the same as
  //       // Leads since the board is built from leads + quotations and the
  //       // quotations controller itself is ungated at the read level.
  //       requiredPermission: "crm.leads.view",
  //     },
  //   ],
  // },

  // ── BOOKINGS ─────────────────────────────────────────────────────────────
  {
    id: "bookings",
    name: "Bookings",
    // Clicking "Bookings" in the navbar lands on the Department Dashboard;
    // the full table is still one click away via "All Bookings" below.
    href: "/department-dashboard",
    requiredPermission: "bookings.view",
    subLinks: [
      // Department Dashboard used to be its own top-level navbar item
      // ("My Department"). It's booked-itinerary data scoped to whichever
      // department the signed-in user belongs to (Transport / Hotel /
      // Ticketing / Permit), so it lives here in the Bookings section
      // sidebar instead. No requiredPermission on purpose — open to any
      // authenticated user, same as before (see DepartmentDashboardController).
      {
        id: "bookings-department-dashboard",
        name: "Dashboard",
        href: "/department-dashboard",
      },
      {
        id: "all-bookings",
        name: "All Bookings",
        href: "/bookings",
        requiredPermission: "bookings.view",
      },
      {
        id: "new-bookings",
        name: "New Bookings",
        href: "/bookings/new",
        requiredPermission: "bookings.create",
      },
    ],
  },

  // ── EXTRA SALES ──────────────────────────────────────────────────────────
  // All extra sales in one table; "Create Extra Sale" (Sales department + Super Admin only)
  // is a button on that page, so there is no sub-navigation here.
  {
    id: "extra-sales",
    name: "Extra Sales",
    href: "/extra-sales",
    requiredPermission: "bookings.view",
  },

  // ── STAFF / GUIDES ───────────────────────────────────────────────────────
  // {
  //   id: "staff",
  //   name: "Staff",
  //   href: "/staff/duty-roster",
  //   requiredPermission: "staff.view",
  //   subLinks: [
  //     {
  //       id: "duty-roster",
  //       name: "Duty Roster",
  //       href: "/staff/duty-roster",
  //       requiredPermission: "staff.view",
  //     },
  //     {
  //       id: "staff-profiles",
  //       name: "Staff Profiles",
  //       href: "/staff/staff-profiles",
  //       requiredPermission: "staff.view",
  //     },
  //     {
  //       id: "assignment",
  //       name: "Assignment",
  //       href: "/staff/assignment",
  //       requiredPermission: "staff.assign",
  //     },
  //     {
  //       id: "payment",
  //       name: "Payment",
  //       href: "/staff/payment",
  //       requiredPermission: "staff.payments",
  //     },
  //     {
  //       id: "availability",
  //       name: "Availability",
  //       href: "/staff/availability",
  //       requiredPermission: "staff.availability.view",
  //     },
  //   ],
  // },

  // // ── DOCUMENTS / REPORTS / ANALYTICS ─────────────────────────────────────
  // {
  //   id: "documents",
  //   name: "Documents",
  //   href: "/documents/vouchers",
  //   requiredPermission: "documents.view",
  //   subLinks: [
  //     {
  //       id: "vouchers",
  //       name: "Vouchers",
  //       href: "/documents/vouchers",
  //       requiredPermission: "documents.view",
  //     },
  //     {
  //       id: "invoice-receipts",
  //       name: "Invoice & Receipts",
  //       href: "/documents/invoice-receipts",
  //       requiredPermission: "documents.view",
  //     },
  //     {
  //       id: "itineraries-doc",
  //       name: "Itineraries",
  //       href: "/documents/itineraries",
  //       requiredPermission: "documents.generate",
  //     },
  //     {
  //       id: "reports",
  //       name: "Reports",
  //       href: "/documents/reports",
  //       requiredPermission: "reports.view",
  //     },
  //     {
  //       id: "analytics",
  //       name: "Analytics",
  //       href: "/documents/analytics",
  //       requiredPermission: "analytics.view",
  //     },
  //   ],
  // },

  // ── RESOURCE PLANNING (dropdown) ─────────────────────────────────────────
  {
    id: "resource-planning",
    name: "Resource Planning",
    href: "/bookings/transport-planning",
    children: [
      {
        // NOTE: page not built yet — create app/(dashboard)/bookings/transport-planning/page.tsx
        id: "transport-planning",
        name: "Transport Planning",
        href: "/bookings/transport-planning",
        requiredPermission: "bookings.view",
      },
      // Transport Movement is hidden from the navbar for now. The page itself is unchanged; uncomment to show it again.
      // {
      //   id: "transport-movement",
      //   name: "Transport Movement",
      //   href: "/bookings/transport-movement",
      //   requiredPermission: "bookings.view",
      // },
      {
        // View-only monthly guide allocation sheet built from every booking's itinerary.
        id: "guide-planning",
        name: "Guide Planning",
        href: "/bookings/guide-planning",
        requiredPermission: "bookings.view",
      },
    ],
  },

  // ── MY TASKS ─────────────────────────────────────────────────────────────
  // Per-user task inbox (tasks you created or are assigned to). The navbar
  // item shows the open-task count and blinks while any task has activity
  // you haven't looked at yet — see NavLinks.tsx / use-my-task-summary.ts.
  {
    id: "my-tasks",
    name: "My Tasks",
    href: "/my-tasks",
    requiredPermission: "bookings.view",
  },

  // ── OTHERS (dropdown, always last) ───────────────────────────────────────
  {
    id: "others",
    name: "Others",
    href: "/finance/journal",
    children: [
      // Shown to anyone who may delete vendors, services, itineraries or users (see use-filtered-nav).
      { id: "trash", name: "Trash", href: "/trash" },
      // ── FINANCE ──
      // Double-entry accounting (Phase 1): chart of accounts, journal, reports.
      // The /finance route prefix itself is gated by "finance.view"
      // (see lib/route-permissions.ts); each sub-link adds its own permission.
      {
        id: "finance",
        name: "Finance",
        href: "/finance/journal",
        requiredPermission: "finance.view",
        subLinks: [
          {
            id: "finance-journal",
            name: "Journal Entries",
            href: "/finance/journal",
            requiredPermission: "finance.journal.view",
          },
          {
            id: "finance-accounts",
            name: "Chart of Accounts",
            href: "/finance/accounts",
            requiredPermission: "finance.accounts.view",
          },
          {
            id: "finance-trial-balance",
            name: "Trial Balance",
            href: "/finance/trial-balance",
            requiredPermission: "finance.reports.view",
          },
          {
            id: "finance-ledger",
            name: "Account Ledger",
            href: "/finance/ledger",
            requiredPermission: "finance.reports.view",
          },
        ],
      },
      {
        id: "settings",
        name: "Settings",
        href: "/settings",
        requiredPermission: "settings.view",
      },
      { id: "docs", name: "Help", href: "/docs" },
    ],
  },
];