export const PERMISSIONS = {
  // 🔹 M0 — SETTINGS
  SETTINGS: {
    VIEW: "settings.view",
    MANAGE: "settings.manage",

    FISCAL_YEAR: {
      VIEW: "fiscalYear.view",
      MANAGE: "fiscalYear.manage",
    },

    CURRENCY: {
      VIEW: "currency.view",
      MANAGE: "currency.manage",
    },

    EXPENSE_HEADS: {
      VIEW: "expenseHeads.view",
      MANAGE: "expenseHeads.manage",
    },

    BRANDS: {
      VIEW: "brands.view",
      MANAGE: "brands.manage",
    },

    COMPANY: {
      MANAGE: "company.manage",
    },

    FINANCIAL_POLICY: {
      VIEW: "financialPolicy.view",
      MANAGE: "financialPolicy.manage",
    },
  },

  USERS: {
    VIEW: "users.view",
    CREATE: "users.create",
    UPDATE: "users.update",
    DELETE: "users.delete",
  },

  ROLES: {
    VIEW: "roles.view",
    MANAGE: "roles.manage",
  },

  DEPARTMENTS: {
    VIEW: "departments.view",
    MANAGE: "departments.manage",
  },

  // 🔹 M1 — VENDORS
  VENDORS: {
    // Full Vendors menu + pages. Also satisfies LOOKUP on the read endpoints.
    VIEW: "vendors.view",
    // Use vendors inside other screens (itinerary, bookings…) — no menu/pages.
    LOOKUP: "vendors.lookup",
    CREATE: "vendors.create",
    UPDATE: "vendors.edit",
    DELETE: "vendors.delete",

    PO: {
      CREATE: "po.create",
      VIEW: "po.view",
      APPROVE: "po.approve",
    },

    RATE_CARDS: {
      MANAGE: "rateCards.manage",
    },

    CONTRACTS: {
      MANAGE: "contracts.manage",
    },
  },

  INVENTORY: {
    HOTELS: {
      VIEW: "inventory.hotels.view",
      MANAGE: "inventory.hotels.manage",
    },
    TRANSPORT: {
      VIEW: "inventory.transport.view",
      MANAGE: "inventory.transport.manage",
    },
    GUIDES: {
      VIEW: "inventory.guides.view",
      MANAGE: "inventory.guides.manage",
    },
  },

  // 🔹 M2 — CRM
  CRM: {
    LEADS: {
      VIEW: "crm.leads.view",
      CREATE: "crm.leads.create",
      UPDATE: "crm.leads.edit",
      DELETE: "crm.leads.delete",
      UPDATE_OWN: "crm.leads.edit_own",
    },
    LEAD_SOURCES: {
      VIEW: "crm.leadSources.view",
      MANAGE: "crm.leadSources.manage",
    },
    CUSTOMERS: {
      VIEW: "crm.customers.view",
      MANAGE: "crm.customers.manage",
    },
    QUOTATIONS: {
      VIEW: "crm.quotations.view",
      CREATE: "crm.quotations.create",
      UPDATE: "crm.quotations.edit",
      UPDATE_OWN: "crm.quotations.edit_own",
      APPROVE: "crm.quotations.approve",
    },
    COMMUNICATIONS: {
      VIEW: "crm.communications.view",
      LOG: "crm.communications.log",
    },
  },

  PACKAGES: {
    VIEW: "packages.view",
    CREATE: "packages.create",
    UPDATE: "packages.edit",
    DELETE: "packages.delete",
    PUBLISH: "packages.publish",
    PRICING: "packages.pricing",
  },

  SERIES_TEMPLATES: {
    MANAGE: "seriesTemplates.manage",
  },

  // 🔹 Itinerary — trip documents that bookings, PDFs and quotation emails
  // are generated from. Records are additionally scoped to their creator
  // at the data layer (see ItineraryService); these gate the capability.
  ITINERARY: {
    // Full Itinerary menu + pages. Also satisfies LOOKUP on the read endpoints.
    VIEW: "itinerary.view",
    // Pick / read itineraries inside other screens (e.g. creating a booking) —
    // no Itinerary menu or pages.
    LOOKUP: "itinerary.lookup",
    CREATE: "itinerary.create",
    UPDATE: "itinerary.edit",
    DELETE: "itinerary.delete",
    IMPORT: "itinerary.import",
    // Reopen a locked ("final version") itinerary for editing. Locking
    // itself only needs itinerary.edit — this gates unlocking, granted to
    // admin/super_admin/manager roles. See config/permissions.yml.
    UNLOCK: "itinerary.unlock",
    // Combine two or more itineraries the caller can view into one new
    // itinerary. See config/permissions.yml.
    MERGE: "itinerary.merge",
  },

  // 🔹 Services — airline/product service pricing sheet
  SERVICES: {
    // Full Services menu + pages. Also satisfies LOOKUP on the read endpoints.
    VIEW: "services.view",
    // Use services inside other screens (itinerary, bookings…) — no menu/pages.
    LOOKUP: "services.lookup",
    CREATE: "services.create",
    UPDATE: "services.edit",
    DELETE: "services.delete",
    RECALCULATE: "services.recalculate",
  },

  // 🔹 M3 — BOOKINGS
  BOOKINGS: {
    VIEW: "bookings.view",
    CREATE: "bookings.create",
    UPDATE: "bookings.edit",
    CANCEL: "bookings.cancel",
    DELETE: "bookings.delete",
  },

  PASSENGERS: {
    MANAGE: "passengers.manage",
  },

  // Reservation department — vendor invoice verification
  VENDOR_INVOICES: {
    RECORD: "invoices.record",
    APPROVE: "invoices.approve",
  },

  INVOICE: {
    GENERATE: "invoice.generate",
    VIEW: "invoice.view",
  },

  PAYMENTS: {
    COLLECT: "payments.collect",
    VIEW: "payments.view",
  },

  // 🔹 M4 — FINANCE
  FINANCE: {
    VIEW: "finance.view",
    MANAGE: "finance.manage",

    BUDGETS: {
      MANAGE: "budgets.manage",
    },

    TDS: {
      MANAGE: "tds.manage",
    },

    RECONCILIATION: {
      PERFORM: "reconciliation.perform",
    },

    ACCOUNTS: {
      RECEIVABLE: "accounts.receivable",
      PAYABLE: "accounts.payable",
      VIEW: "finance.accounts.view",
      MANAGE: "finance.accounts.manage",
    },

    PAYMENTS: {
      RECORD: "payments.record",
    },

    RECEIPTS: {
      ENTER: "receipts.enter",
    },

    JOURNAL: {
      VIEW: "finance.journal.view",
      CREATE: "finance.journal.create",
      POST: "finance.journal.post",
    },

    LEDGER_REPORTS: {
      VIEW: "finance.reports.view",
    },

    REPORTS: {
      VIEW: "reports.finance",
    },
  },

  // 🔹 M5 — STAFF
  STAFF: {
    VIEW: "staff.view",
    CREATE: "staff.create",
    UPDATE: "staff.update",
    DELETE: "staff.delete",

    ASSIGN: "staff.assign",

    AVAILABILITY: {
      VIEW: "staff.availability.view",
      MANAGE: "staff.availability.manage",
      UPDATE_OWN: "staff.availability.update_own",
    },

    PAYMENTS: "staff.payments",
  },

  // 🔹 M6 — DOCS
  DOCUMENTS: {
    VIEW: "documents.view",
    GENERATE: "documents.generate",
  },

  REPORTS: {
    VIEW: "reports.view",
    EXPORT: "reports.export",
  },

  ANALYTICS: {
    VIEW: "analytics.view",
  },

  AUDIT_LOG: {
    VIEW: "audit_log.view",
  },
} as const;

export const ALL_PERMISSIONS = (function flatten(obj: object): string[] {
  return Object.values(obj).flatMap((v) =>
    typeof v === "string" ? [v] : flatten(v),
  );
})(PERMISSIONS) as string[];

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];