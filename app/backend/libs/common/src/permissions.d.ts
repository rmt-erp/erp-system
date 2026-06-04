export declare const PERMISSIONS: {
    readonly SETTINGS: {
        readonly VIEW: "settings.view";
        readonly MANAGE: "settings.manage";
        readonly FISCAL_YEAR: {
            readonly VIEW: "fiscalYear.view";
            readonly MANAGE: "fiscalYear.manage";
        };
        readonly CURRENCY: {
            readonly VIEW: "currency.view";
            readonly MANAGE: "currency.manage";
        };
        readonly EXPENSE_HEADS: {
            readonly VIEW: "expenseHeads.view";
            readonly MANAGE: "expenseHeads.manage";
        };
        readonly BRANDS: {
            readonly VIEW: "brands.view";
            readonly MANAGE: "brands.manage";
        };
        readonly COMPANY: {
            readonly MANAGE: "company.manage";
        };
        readonly FINANCIAL_POLICY: {
            readonly VIEW: "financialPolicy.view";
            readonly MANAGE: "financialPolicy.manage";
        };
    };
    readonly USERS: {
        readonly VIEW: "users.view";
        readonly CREATE: "users.create";
        readonly UPDATE: "users.update";
        readonly DELETE: "users.delete";
    };
    readonly ROLES: {
        readonly VIEW: "roles.view";
        readonly MANAGE: "roles.manage";
    };
    readonly VENDORS: {
        readonly VIEW: "vendors.view";
        readonly CREATE: "vendors.create";
        readonly UPDATE: "vendors.update";
        readonly DELETE: "vendors.delete";
        readonly PO: {
            readonly CREATE: "po.create";
            readonly VIEW: "po.view";
            readonly APPROVE: "po.approve";
        };
        readonly RATE_CARDS: {
            readonly MANAGE: "rateCards.manage";
        };
        readonly CONTRACTS: {
            readonly MANAGE: "contracts.manage";
        };
    };
    readonly INVENTORY: {
        readonly HOTELS: {
            readonly VIEW: "inventory.hotels.view";
            readonly MANAGE: "inventory.hotels.manage";
        };
        readonly TRANSPORT: {
            readonly VIEW: "inventory.transport.view";
            readonly MANAGE: "inventory.transport.manage";
        };
        readonly GUIDES: {
            readonly VIEW: "inventory.guides.view";
            readonly MANAGE: "inventory.guides.manage";
        };
    };
    readonly CRM: {
        readonly LEADS: {
            readonly VIEW: "crm.leads.view";
            readonly CREATE: "crm.leads.create";
            readonly UPDATE: "crm.leads.update";
            readonly DELETE: "crm.leads.delete";
            readonly UPDATE_OWN: "crm.leads.update_own";
        };
        readonly CUSTOMERS: {
            readonly VIEW: "crm.customers.view";
            readonly MANAGE: "crm.customers.manage";
        };
        readonly QUOTATIONS: {
            readonly VIEW: "crm.quotations.view";
            readonly CREATE: "crm.quotations.create";
            readonly UPDATE: "crm.quotations.update";
            readonly SEND: "crm.quotations.send";
            readonly UPDATE_OWN: "crm.quotations.update_own";
        };
    };
    readonly PACKAGES: {
        readonly VIEW: "packages.view";
        readonly CREATE: "packages.create";
        readonly UPDATE: "packages.update";
        readonly DELETE: "packages.delete";
    };
    readonly SERIES_TEMPLATES: {
        readonly MANAGE: "seriesTemplates.manage";
    };
    readonly BOOKINGS: {
        readonly VIEW: "bookings.view";
        readonly CREATE: "bookings.create";
        readonly UPDATE: "bookings.update";
        readonly CANCEL: "bookings.cancel";
        readonly UPDATE_OWN: "bookings.update_own";
    };
    readonly PASSENGERS: {
        readonly MANAGE: "passengers.manage";
    };
    readonly INVOICE: {
        readonly GENERATE: "invoice.generate";
        readonly VIEW: "invoice.view";
    };
    readonly PAYMENTS: {
        readonly COLLECT: "payments.collect";
        readonly VIEW: "payments.view";
    };
    readonly FINANCE: {
        readonly VIEW: "finance.view";
        readonly MANAGE: "finance.manage";
        readonly BUDGETS: {
            readonly MANAGE: "budgets.manage";
        };
        readonly TDS: {
            readonly MANAGE: "tds.manage";
        };
        readonly RECONCILIATION: {
            readonly PERFORM: "reconciliation.perform";
        };
        readonly ACCOUNTS: {
            readonly RECEIVABLE: "accounts.receivable";
            readonly PAYABLE: "accounts.payable";
        };
        readonly PAYMENTS: {
            readonly RECORD: "payments.record";
        };
        readonly RECEIPTS: {
            readonly ENTER: "receipts.enter";
        };
        readonly REPORTS: {
            readonly VIEW: "reports.finance";
        };
    };
    readonly STAFF: {
        readonly VIEW: "staff.view";
        readonly CREATE: "staff.create";
        readonly UPDATE: "staff.update";
        readonly DELETE: "staff.delete";
        readonly ASSIGN: "staff.assign";
        readonly AVAILABILITY: {
            readonly VIEW: "staff.availability.view";
            readonly MANAGE: "staff.availability.manage";
            readonly UPDATE_OWN: "staff.availability.update_own";
        };
        readonly PAYMENTS: "staff.payments";
    };
    readonly DOCUMENTS: {
        readonly VIEW: "documents.view";
        readonly GENERATE: "documents.generate";
    };
    readonly REPORTS: {
        readonly VIEW: "reports.view";
        readonly EXPORT: "reports.export";
    };
    readonly ANALYTICS: {
        readonly VIEW: "analytics.view";
    };
    readonly AUDIT_LOG: {
        readonly VIEW: "audit_log.view";
    };
};
export declare const ALL_PERMISSIONS: string[];
export type PermissionKey = (typeof ALL_PERMISSIONS)[number];
//# sourceMappingURL=permissions.d.ts.map