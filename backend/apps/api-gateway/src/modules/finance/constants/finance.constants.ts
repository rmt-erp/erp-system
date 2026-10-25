/**
 * Finance module — shared constants.
 *
 * Everything that has to agree between the Chart of Accounts, the journal
 * posting engine and (in later phases) transactions / banking / expenses is
 * defined here once.
 */

// ── Account classification ──────────────────────────────────────────────────

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Which side of the ledger increases an account of this type. */
export type NormalBalance = 'debit' | 'credit';

export const NORMAL_BALANCE: Record<AccountType, NormalBalance> = {
  asset: 'debit',
  expense: 'debit',
  liability: 'credit',
  equity: 'credit',
  revenue: 'credit',
};

export const ACCOUNT_SUB_TYPES = [
  // assets
  'cash',
  'bank',
  'accounts_receivable',
  'other_receivable',
  'current_asset',
  'fixed_asset',
  'accumulated_depreciation',
  // liabilities
  'accounts_payable',
  'accrued_liability',
  'customer_advance',
  'tax_liability',
  'current_liability',
  'long_term_liability',
  // equity
  'owner_equity',
  'retained_earnings',
  // revenue
  'operating_revenue',
  'other_revenue',
  // expenses
  'direct_cost',
  'operating_expense',
  'other_expense',
] as const;
export type AccountSubType = (typeof ACCOUNT_SUB_TYPES)[number];

// ── Journal ─────────────────────────────────────────────────────────────────

export const JOURNAL_STATUSES = ['draft', 'posted', 'reversed'] as const;
export type JournalStatus = (typeof JOURNAL_STATUSES)[number];

/**
 * Where a journal entry came from. `manual` entries are typed in by an
 * accountant; every other value is written by the system when a business
 * event (a booking payment, a vendor invoice, a bank deposit, an expense …)
 * is recorded, and is linked back to that event via sourceType / sourceId.
 */
export const JOURNAL_SOURCES = [
  'manual',
  'opening',
  'transaction',
  'banking',
  'expense',
  'system',
  'reversal',
] as const;
export type JournalSource = (typeof JOURNAL_SOURCES)[number];

/** Journal numbering prefix handed to SequenceService → e.g. JV261000001. */
export const JOURNAL_NUMBER_PREFIX = 'JV';

// ── Revenue recognition ─────────────────────────────────────────────────────

/**
 * WHEN a booking's revenue is booked. This is the one place to change the rule.
 *
 *  • `statuses`        — booking statuses that count as sold (draft / tentative / cancelled never do).
 *  • `afterReturnDate` — true  → revenue is recognised once the trip is over (return date has passed);
 *                        false → as soon as the booking reaches one of `statuses` (i.e. on confirmation).
 *
 * The return date is used rather than the `completed` status because nothing in the
 * app moves a confirmed booking on to `completed` — the booking is locked at confirmation.
 */
export const REVENUE_RECOGNITION = {
  statuses: ['confirmed', 'partially_paid', 'fully_paid', 'in_progress', 'completed'] as string[],
  afterReturnDate: true,
};

// ── System accounts ─────────────────────────────────────────────────────────

/**
 * Well-known accounts that auto-posting looks up by key rather than by code,
 * so an accountant can renumber the chart without breaking the integration.
 * These accounts are flagged `isSystem` and cannot be deleted / retyped.
 */
export const SYSTEM_ACCOUNT_KEYS = [
  'CASH_IN_HAND',
  'BANK_DEFAULT',
  'ACCOUNTS_RECEIVABLE',
  'VENDOR_ADVANCES',
  'TDS_RECEIVABLE',
  'ACCOUNTS_PAYABLE',
  'ACCRUED_EXPENSES',
  'CUSTOMER_ADVANCES',
  'TDS_PAYABLE',
  'VAT_PAYABLE',
  'OWNERS_CAPITAL',
  'RETAINED_EARNINGS',
  'OPENING_BALANCE_EQUITY',
  'TOUR_REVENUE',
  'SERVICE_REVENUE',
  'COMMISSION_INCOME',
  'OTHER_INCOME',
  'FX_GAIN',
  'COST_HOTEL',
  'COST_TRANSPORT',
  'COST_AIRLINE',
  'COST_GUIDE',
  'COST_PERMIT',
  'COST_ACTIVITY',
  'COST_OTHER',
  'BANK_CHARGES',
  'MISC_EXPENSE',
  'FX_LOSS',
] as const;
export type SystemAccountKey = (typeof SYSTEM_ACCOUNT_KEYS)[number];

export interface DefaultAccountSeed {
  code: string;
  name: string;
  type: AccountType;
  subType: AccountSubType | null;
  /** code of the parent (group) account, or null for a root */
  parent: string | null;
  isGroup?: boolean;
  systemKey?: SystemAccountKey;
  description?: string;
}

/**
 * Default chart of accounts for a Nepal-based travel & tour operator.
 * Seeded once (idempotently — by code) the first time the module boots on an
 * empty chart; afterwards the accountant owns it.
 */
export const DEFAULT_CHART_OF_ACCOUNTS: DefaultAccountSeed[] = [
  // ── 1xxx ASSETS ───────────────────────────────────────────────────────────
  { code: '1000', name: 'Assets', type: 'asset', subType: null, parent: null, isGroup: true },
  { code: '1100', name: 'Cash & Bank', type: 'asset', subType: null, parent: '1000', isGroup: true },
  { code: '1110', name: 'Cash in Hand', type: 'asset', subType: 'cash', parent: '1100', systemKey: 'CASH_IN_HAND' },
  { code: '1120', name: 'Bank Account — Primary', type: 'asset', subType: 'bank', parent: '1100', systemKey: 'BANK_DEFAULT' },
  { code: '1200', name: 'Receivables', type: 'asset', subType: null, parent: '1000', isGroup: true },
  { code: '1210', name: 'Accounts Receivable — Customers', type: 'asset', subType: 'accounts_receivable', parent: '1200', systemKey: 'ACCOUNTS_RECEIVABLE' },
  { code: '1220', name: 'Advances to Vendors', type: 'asset', subType: 'other_receivable', parent: '1200', systemKey: 'VENDOR_ADVANCES' },
  { code: '1230', name: 'Staff Advances', type: 'asset', subType: 'other_receivable', parent: '1200' },
  { code: '1300', name: 'Other Current Assets', type: 'asset', subType: null, parent: '1000', isGroup: true },
  { code: '1310', name: 'Prepaid Expenses', type: 'asset', subType: 'current_asset', parent: '1300' },
  { code: '1320', name: 'TDS Receivable', type: 'asset', subType: 'current_asset', parent: '1300', systemKey: 'TDS_RECEIVABLE' },
  { code: '1500', name: 'Fixed Assets', type: 'asset', subType: null, parent: '1000', isGroup: true },
  { code: '1510', name: 'Furniture & Equipment', type: 'asset', subType: 'fixed_asset', parent: '1500' },
  { code: '1520', name: 'Vehicles', type: 'asset', subType: 'fixed_asset', parent: '1500' },
  { code: '1530', name: 'Computers & Software', type: 'asset', subType: 'fixed_asset', parent: '1500' },
  { code: '1590', name: 'Accumulated Depreciation', type: 'asset', subType: 'accumulated_depreciation', parent: '1500' },

  // ── 2xxx LIABILITIES ──────────────────────────────────────────────────────
  { code: '2000', name: 'Liabilities', type: 'liability', subType: null, parent: null, isGroup: true },
  { code: '2100', name: 'Payables', type: 'liability', subType: null, parent: '2000', isGroup: true },
  { code: '2110', name: 'Accounts Payable — Vendors', type: 'liability', subType: 'accounts_payable', parent: '2100', systemKey: 'ACCOUNTS_PAYABLE' },
  { code: '2120', name: 'Accrued Expenses', type: 'liability', subType: 'accrued_liability', parent: '2100', systemKey: 'ACCRUED_EXPENSES' },
  { code: '2200', name: 'Customer Deposits', type: 'liability', subType: null, parent: '2000', isGroup: true },
  { code: '2210', name: 'Customer Advances', type: 'liability', subType: 'customer_advance', parent: '2200', systemKey: 'CUSTOMER_ADVANCES' },
  { code: '2300', name: 'Tax Liabilities', type: 'liability', subType: null, parent: '2000', isGroup: true },
  { code: '2310', name: 'TDS Payable', type: 'liability', subType: 'tax_liability', parent: '2300', systemKey: 'TDS_PAYABLE' },
  { code: '2320', name: 'VAT Payable', type: 'liability', subType: 'tax_liability', parent: '2300', systemKey: 'VAT_PAYABLE' },
  { code: '2330', name: 'Income Tax Payable', type: 'liability', subType: 'tax_liability', parent: '2300' },
  { code: '2400', name: 'Loans', type: 'liability', subType: null, parent: '2000', isGroup: true },
  { code: '2410', name: 'Bank Loans', type: 'liability', subType: 'long_term_liability', parent: '2400' },

  // ── 3xxx EQUITY ───────────────────────────────────────────────────────────
  { code: '3000', name: 'Equity', type: 'equity', subType: null, parent: null, isGroup: true },
  { code: '3100', name: "Owner's Capital", type: 'equity', subType: 'owner_equity', parent: '3000', systemKey: 'OWNERS_CAPITAL' },
  { code: '3200', name: 'Retained Earnings', type: 'equity', subType: 'retained_earnings', parent: '3000', systemKey: 'RETAINED_EARNINGS' },
  { code: '3300', name: "Owner's Drawings", type: 'equity', subType: 'owner_equity', parent: '3000' },
  { code: '3900', name: 'Opening Balance Equity', type: 'equity', subType: 'owner_equity', parent: '3000', systemKey: 'OPENING_BALANCE_EQUITY' },

  // ── 4xxx REVENUE ──────────────────────────────────────────────────────────
  { code: '4000', name: 'Revenue', type: 'revenue', subType: null, parent: null, isGroup: true },
  { code: '4100', name: 'Tour & Package Revenue', type: 'revenue', subType: 'operating_revenue', parent: '4000', systemKey: 'TOUR_REVENUE' },
  { code: '4200', name: 'Service Booking Revenue', type: 'revenue', subType: 'operating_revenue', parent: '4000', systemKey: 'SERVICE_REVENUE' },
  { code: '4300', name: 'Commission Income', type: 'revenue', subType: 'operating_revenue', parent: '4000', systemKey: 'COMMISSION_INCOME' },
  { code: '4900', name: 'Other Income', type: 'revenue', subType: 'other_revenue', parent: '4000', systemKey: 'OTHER_INCOME' },
  { code: '4950', name: 'Foreign Exchange Gain', type: 'revenue', subType: 'other_revenue', parent: '4000', systemKey: 'FX_GAIN' },

  // ── 5xxx DIRECT COSTS ─────────────────────────────────────────────────────
  { code: '5000', name: 'Direct Costs', type: 'expense', subType: null, parent: null, isGroup: true },
  { code: '5100', name: 'Hotel & Accommodation', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_HOTEL' },
  { code: '5200', name: 'Transport & Vehicles', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_TRANSPORT' },
  { code: '5300', name: 'Airline & Ticketing', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_AIRLINE' },
  { code: '5400', name: 'Guides & Trip Staff', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_GUIDE' },
  { code: '5500', name: 'Permits & Fees', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_PERMIT' },
  { code: '5600', name: 'Activities & Entry Fees', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_ACTIVITY' },
  { code: '5700', name: 'Other Direct Costs', type: 'expense', subType: 'direct_cost', parent: '5000', systemKey: 'COST_OTHER' },

  // ── 6xxx OPERATING EXPENSES ───────────────────────────────────────────────
  { code: '6000', name: 'Operating Expenses', type: 'expense', subType: null, parent: null, isGroup: true },
  { code: '6100', name: 'Salaries & Wages', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6200', name: 'Office Rent', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6210', name: 'Utilities', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6300', name: 'Marketing & Advertising', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6400', name: 'Office Supplies', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6500', name: 'Communication & Internet', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6600', name: 'Professional Fees', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6700', name: 'Bank Charges', type: 'expense', subType: 'operating_expense', parent: '6000', systemKey: 'BANK_CHARGES' },
  { code: '6800', name: 'Depreciation Expense', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6900', name: 'Travel & Conveyance', type: 'expense', subType: 'operating_expense', parent: '6000' },
  { code: '6990', name: 'Miscellaneous Expenses', type: 'expense', subType: 'operating_expense', parent: '6000', systemKey: 'MISC_EXPENSE' },

  // ── 7xxx OTHER EXPENSES ───────────────────────────────────────────────────
  { code: '7000', name: 'Other Expenses', type: 'expense', subType: null, parent: null, isGroup: true },
  { code: '7100', name: 'Interest Expense', type: 'expense', subType: 'other_expense', parent: '7000' },
  { code: '7900', name: 'Foreign Exchange Loss', type: 'expense', subType: 'other_expense', parent: '7000', systemKey: 'FX_LOSS' },
];