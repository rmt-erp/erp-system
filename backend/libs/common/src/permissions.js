"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALL_PERMISSIONS = exports.PERMISSIONS = void 0;
exports.PERMISSIONS = {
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
    VENDORS: {
        VIEW: "vendors.view",
        CREATE: "vendors.create",
        UPDATE: "vendors.update",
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
    CRM: {
        LEADS: {
            VIEW: "crm.leads.view",
            CREATE: "crm.leads.create",
            UPDATE: "crm.leads.update",
            DELETE: "crm.leads.delete",
            UPDATE_OWN: "crm.leads.update_own",
        },
        CUSTOMERS: {
            VIEW: "crm.customers.view",
            MANAGE: "crm.customers.manage",
        },
        QUOTATIONS: {
            VIEW: "crm.quotations.view",
            CREATE: "crm.quotations.create",
            UPDATE: "crm.quotations.update",
            SEND: "crm.quotations.send",
            UPDATE_OWN: "crm.quotations.update_own",
        },
    },
    PACKAGES: {
        VIEW: "packages.view",
        CREATE: "packages.create",
        UPDATE: "packages.update",
        DELETE: "packages.delete",
    },
    SERIES_TEMPLATES: {
        MANAGE: "seriesTemplates.manage",
    },
    BOOKINGS: {
        VIEW: "bookings.view",
        CREATE: "bookings.create",
        UPDATE: "bookings.update",
        CANCEL: "bookings.cancel",
        UPDATE_OWN: "bookings.update_own",
    },
    PASSENGERS: {
        MANAGE: "passengers.manage",
    },
    INVOICE: {
        GENERATE: "invoice.generate",
        VIEW: "invoice.view",
    },
    PAYMENTS: {
        COLLECT: "payments.collect",
        VIEW: "payments.view",
    },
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
        },
        PAYMENTS: {
            RECORD: "payments.record",
        },
        RECEIPTS: {
            ENTER: "receipts.enter",
        },
        REPORTS: {
            VIEW: "reports.finance",
        },
    },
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
};
exports.ALL_PERMISSIONS = (function flatten(obj) {
    return Object.values(obj).flatMap((v) => typeof v === "string" ? [v] : flatten(v));
})(exports.PERMISSIONS);
//# sourceMappingURL=permissions.js.map