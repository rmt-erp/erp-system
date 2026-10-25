import { apiClient } from "./client";

// ── Types (mirror backend/apps/api-gateway/src/modules/finance) ───────────────

export const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_SUB_TYPES = [
  "cash",
  "bank",
  "accounts_receivable",
  "other_receivable",
  "current_asset",
  "fixed_asset",
  "accumulated_depreciation",
  "accounts_payable",
  "accrued_liability",
  "customer_advance",
  "tax_liability",
  "current_liability",
  "long_term_liability",
  "owner_equity",
  "retained_earnings",
  "operating_revenue",
  "other_revenue",
  "direct_cost",
  "operating_expense",
  "other_expense",
] as const;
export type AccountSubType = (typeof ACCOUNT_SUB_TYPES)[number];

export type JournalStatus = "draft" | "posted" | "reversed";
export type JournalSource =
  | "manual"
  | "opening"
  | "transaction"
  | "banking"
  | "expense"
  | "system"
  | "reversal";

export interface FinanceAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  subType: AccountSubType | null;
  parentId: string | null;
  isGroup: boolean;
  isActive: boolean;
  isSystem: boolean;
  systemKey: string | null;
  currency: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  /** Present when requested with withBalances (base currency, normal-balance signed). */
  balance?: number;
  rollupBalance?: number;
}

export interface JournalLine {
  id: string;
  journalEntryId: string;
  lineNumber: number;
  accountId: string;
  account?: FinanceAccount;
  description: string | null;
  debit: number;
  credit: number;
  baseDebit: number;
  baseCredit: number;
  bookingId: string | null;
  costCentreId: string | null;
  vendorId: string | null;
  customerId: string | null;
  partyName: string | null;
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  entryDate: string;
  fiscalYearId: string | null;
  accountingPeriodId: string | null;
  description: string;
  reference: string | null;
  source: JournalSource;
  sourceType: string | null;
  sourceId: string | null;
  bookingId: string | null;
  status: JournalStatus;
  currency: string;
  exchangeRate: number;
  totalDebit: number;
  totalCredit: number;
  reversalOfId: string | null;
  reversedById: string | null;
  postedAt: string | null;
  postedByName: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  /** Only on the detail endpoint. */
  lines?: JournalLine[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface FinanceMeta {
  baseCurrency: string;
  currencies: { code: string; name: string; isBase: boolean }[];
  fiscalYears: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    isClosed: boolean;
  }[];
}

export interface AccountQuery {
  type?: AccountType;
  search?: string;
  includeInactive?: boolean;
  postableOnly?: boolean;
  asOf?: string;
  withBalances?: boolean;
}

export interface CreateAccountInput {
  code: string;
  name: string;
  type: AccountType;
  subType?: AccountSubType | null;
  parentId?: string | null;
  isGroup?: boolean;
  currency?: string | null;
  description?: string | null;
}
export type UpdateAccountInput = Partial<CreateAccountInput> & { isActive?: boolean };

export interface JournalQuery {
  page?: number;
  limit?: number;
  status?: JournalStatus;
  source?: JournalSource;
  search?: string;
  from?: string;
  to?: string;
  accountId?: string;
  bookingId?: string;
  fiscalYearId?: string;
}

export interface JournalLineInput {
  accountId: string;
  description?: string | null;
  debit?: number;
  credit?: number;
  partyName?: string | null;
}

export interface CreateJournalInput {
  entryDate: string;
  description: string;
  reference?: string | null;
  currency?: string;
  exchangeRate?: number;
  bookingId?: string | null;
  lines: JournalLineInput[];
}
export type UpdateJournalInput = Partial<CreateJournalInput>;

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  isActive: boolean;
  periodDebit: number;
  periodCredit: number;
  debit: number;
  credit: number;
}

export interface TrialBalance {
  baseCurrency: string;
  asOf: string;
  from: string | null;
  rows: TrialBalanceRow[];
  byType: { type: AccountType; debit: number; credit: number }[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  difference: number;
}

export interface LedgerRow {
  lineId: string;
  date: string;
  entryId: string;
  entryNumber: string;
  entryStatus: JournalStatus;
  source: JournalSource;
  reference: string | null;
  description: string;
  accountCode: string;
  accountName: string;
  bookingId: string | null;
  partyName: string | null;
  currency: string;
  debit: number;
  credit: number;
  foreignDebit: number;
  foreignCredit: number;
  balance: number;
}

export interface AccountLedger {
  account: { id: string; code: string; name: string; type: AccountType; isGroup: boolean };
  baseCurrency: string;
  from: string | null;
  to: string | null;
  normalBalance: "debit" | "credit";
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  rows: LedgerRow[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

export interface BookingFinanceSummary {
  baseCurrency: string;
  totals: {
    customerAdvances: number;
    cashAndBank: number;
    vendorCosts: number;
    payableToVendors: number;
    receivable: number;
    revenue: number;
    grossProfit: number;
  };
  entries: Array<{
    id: string;
    entryNumber: string;
    entryDate: string;
    description: string;
    reference: string | null;
    source: JournalSource;
    sourceType: string | null;
    status: JournalStatus;
    currency: string;
    totalDebit: number;
    reversalOfId: string | null;
  }>;
  pending: {
    revenue: Array<{ id: string; label: string; amount: number; currency: string }>;
    payments: Array<{ id: string; label: string; amount: number; currency: string }>;
    vendorInvoices: Array<{ id: string; label: string; amount: number; currency: string }>;
  };
}

export interface AutoPostingStatus {
  unpostedPayments: number;
  unpostedVendorInvoices: number;
  unpostedRevenue: number;
  total: number;
}

export interface PaymentBackfillResult {
  attempted: number;
  posted: number;
  failed: Array<{ paymentNumber: string; reason: string }>;
  remaining: number;
}

export const financeApi = {
  getMeta: async (): Promise<FinanceMeta> => (await apiClient.get<FinanceMeta>("/finance/meta")).data,

  // Chart of accounts
  listAccounts: async (params: AccountQuery = {}): Promise<FinanceAccount[]> =>
    (await apiClient.get<FinanceAccount[]>("/finance/accounts", { params })).data,
  createAccount: async (dto: CreateAccountInput): Promise<FinanceAccount> =>
    (await apiClient.post<FinanceAccount>("/finance/accounts", dto)).data,
  updateAccount: async (id: string, dto: UpdateAccountInput): Promise<FinanceAccount> =>
    (await apiClient.patch<FinanceAccount>(`/finance/accounts/${id}`, dto)).data,
  deleteAccount: async (id: string): Promise<void> => {
    await apiClient.delete(`/finance/accounts/${id}`);
  },
  seedDefaultAccounts: async (): Promise<{ created: number; skipped: number }> =>
    (await apiClient.post<{ created: number; skipped: number }>("/finance/accounts/seed-defaults")).data,

  // Journal
  listJournal: async (params: JournalQuery = {}): Promise<Paged<JournalEntry>> =>
    (await apiClient.get<Paged<JournalEntry>>("/finance/journal-entries", { params })).data,
  getJournal: async (id: string): Promise<JournalEntry> =>
    (await apiClient.get<JournalEntry>(`/finance/journal-entries/${id}`)).data,
  createJournal: async (dto: CreateJournalInput): Promise<JournalEntry> =>
    (await apiClient.post<JournalEntry>("/finance/journal-entries", dto)).data,
  updateJournal: async (id: string, dto: UpdateJournalInput): Promise<JournalEntry> =>
    (await apiClient.patch<JournalEntry>(`/finance/journal-entries/${id}`, dto)).data,
  deleteJournal: async (id: string): Promise<void> => {
    await apiClient.delete(`/finance/journal-entries/${id}`);
  },
  postJournal: async (id: string): Promise<JournalEntry> =>
    (await apiClient.post<JournalEntry>(`/finance/journal-entries/${id}/post`)).data,
  reverseJournal: async (
    id: string,
    dto: { reason?: string; reversalDate?: string },
  ): Promise<JournalEntry> =>
    (await apiClient.post<JournalEntry>(`/finance/journal-entries/${id}/reverse`, dto)).data,

  // Auto-posting (Phase 2)
  autoPostingStatus: async (): Promise<AutoPostingStatus> =>
    (await apiClient.get<AutoPostingStatus>("/finance/auto-posting/status")).data,
  backfillPending: async (): Promise<PaymentBackfillResult> =>
    (await apiClient.post<PaymentBackfillResult>("/finance/auto-posting/backfill", {})).data,

  // Per booking
  bookingSummary: async (bookingId: string): Promise<BookingFinanceSummary> =>
    (await apiClient.get<BookingFinanceSummary>(`/finance/bookings/${bookingId}/summary`)).data,
  postBookingPending: async (bookingId: string): Promise<PaymentBackfillResult> =>
    (await apiClient.post<PaymentBackfillResult>(`/finance/bookings/${bookingId}/post-pending`, {})).data,

  // Reports
  trialBalance: async (params: { asOf?: string; from?: string; hideZero?: boolean }): Promise<TrialBalance> =>
    (await apiClient.get<TrialBalance>("/finance/reports/trial-balance", { params })).data,
  accountLedger: async (
    accountId: string,
    params: { from?: string; to?: string },
  ): Promise<AccountLedger> =>
    (await apiClient.get<AccountLedger>(`/finance/reports/ledger/${accountId}`, { params })).data,
};
