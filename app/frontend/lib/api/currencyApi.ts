import { apiClient } from "./client";

export type CurrencyDto = {
  id: string;
  name: string;
  code: string;
  isBase: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ExchangeRateDto = {
  id: string;
  fiscalYearId: string;
  currencyId: string;
  isActive?: boolean;
  rateToNpr: number;
  createdBy: string;
  updatedBy?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ExchangeRateChangeLogDto = {
  id: string;
  exchangeRateId: string;
  fiscalYearId: string;
  fiscalYearName?: string;
  currencyId: string;
  currencyCode?: string;
  previousRate: number;
  newRate: number;
  reason: string;
  changedBy: string;
  changedByName?: string;
  changedAt: string;
  type?: "fy_set" | "mid_year";
  transactionUsageCount?: number;
};

export type CurrencySettingDto = {
  id: string;
  perBudgetRateFreeze: boolean;
  invoiceDisplayCurrency: "per_customer_m2" | "default_npr_domestic";
  baseCurrencyId?: string | null;
  baseCurrencyCode?: string;
  createdAt: string;
  updatedAt: string;
};

export type UpdateCurrencySettingPayload = Partial<
  Pick<CurrencySettingDto, "perBudgetRateFreeze" | "invoiceDisplayCurrency">
>;

export type CurrencyWithRateHistoryDto = CurrencyDto & {
  fiscalYearId?: string | null;
  fiscalYearName?: string | null;
  exchangeRateId?: string | null;
  currentRateToNpr?: number | null;
  rateEntryCount?: number;
  percentChangeVsPreviousFy?: number | null;
  history?: ExchangeRateChangeLogDto[];
};

export type CreateExchangeRatePayload = {
  fiscalYearId: string;
  currencyId: string;
  rateToNpr: number;
};

export type CreateCurrencyPayload = {
  name: string;
  code: string;
  isBase?: boolean;
  isActive?: boolean;
  fiscalYearId?: string;
  initialRateToNpr?: number;
};

export type UpdateCurrencyPayload = Partial<CreateCurrencyPayload>;

export type UpdateExchangeRatePayload = {
  rateToNpr: number;
  reason?: string;
};

export type OverrideExchangeRatePayload = {
  fiscalYearId: string;
  currencyId: string;
  rateToNpr: number;
  reason: string;
};

export type ExchangeRateChangeLogFilters = {
  exchangeRateId?: string;
  fiscalYearId?: string;
  currencyId?: string;
};

type RawExchangeRateChangeLog = Record<string, unknown>;

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function asCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asDateString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString();
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return "";
}

function pickFirst<T>(...values: T[]): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }
  return undefined;
}

function normalizeExchangeRateChangeLog(
  row: RawExchangeRateChangeLog,
): ExchangeRateChangeLogDto {
  const previousRateRaw = pickFirst(
    row.previousRate,
    row.previous_rate,
    row.previousrate,
    row.previousRateToNpr,
    row.previous_rate_to_npr,
    row.previousratetonpr,
    row.oldRate,
    row.old_rate,
    row.oldrate,
    row.oldRateToNpr,
    row.old_rate_to_npr,
    row.oldratetonpr,
  );
  const newRateRaw = pickFirst(
    row.newRate,
    row.new_rate,
    row.newrate,
    row.newRateToNpr,
    row.new_rate_to_npr,
    row.newratetonpr,
    row.updatedRate,
    row.updated_rate,
    row.updatedrate,
    row.rateToNpr,
    row.rate_to_npr,
    row.ratetonpr,
  );

  const changedAtRaw = pickFirst(
    row.changedAt,
    row.changed_at,
    row.changedat,
    row.createdAt,
    row.created_at,
    row.createdat,
    row.updatedAt,
    row.updated_at,
    row.updatedat,
    row.loggedAt,
    row.logged_at,
    row.loggedat,
    row.date,
    row.timestamp,
  );

  return {
    id: asString(row.id),
    exchangeRateId: asString(
      pickFirst(row.exchangeRateId, row.exchange_rate_id, row.exchangerateid),
    ),
    fiscalYearId: asString(
      pickFirst(row.fiscalYearId, row.fiscal_year_id, row.fiscalyearid),
    ),
    fiscalYearName:
      asString(pickFirst(row.fiscalYearName, row.fiscal_year_name, row.fiscalyearname)) ||
      undefined,
    currencyId: asString(pickFirst(row.currencyId, row.currency_id, row.currencyid)),
    currencyCode:
      asString(
        pickFirst(row.currencyCode, row.currency_code, row.currencycode, row.code),
      ) || undefined,
    previousRate: asNumber(previousRateRaw),
    newRate: asNumber(newRateRaw),
    reason: asString(row.reason),
    changedBy: asString(pickFirst(row.changedBy, row.changed_by, row.changedby)),
    changedByName:
      asString(pickFirst(row.changedByName, row.changed_by_name, row.changedbyname)).trim() ||
      undefined,
    changedAt: asDateString(changedAtRaw),
    type: pickFirst(row.type as "fy_set" | "mid_year" | undefined),
    transactionUsageCount: asCount(
      pickFirst(row.transactionUsageCount, row.transaction_usage_count),
    ),
  };
}

export const currencyApi = {
  getAll: () =>
    apiClient.get<CurrencyDto[]>("/settings/currency").then((r) => r.data),

  create: (payload: CreateCurrencyPayload) =>
    apiClient.post<CurrencyDto>("/settings/currency", payload).then((r) => r.data),

  update: (id: string, payload: UpdateCurrencyPayload) =>
    apiClient.patch<CurrencyDto>(`/settings/currency/${id}`, payload).then((r) => r.data),

  delete: (id: string) => apiClient.delete<void>(`/settings/currency/${id}`),

  getByFiscalYear: (fiscalYearId?: string) =>
    apiClient
      .get<CurrencyWithRateHistoryDto[]>("/settings/currency", {
        params: fiscalYearId ? { fiscalYearId } : undefined,
      })
      .then((r) => r.data),

  // FIX: pass {} instead of undefined — NestJS ValidationPipe rejects missing body on PATCH
  activate: (id: string, fiscalYearId?: string) =>
    apiClient
      .patch<CurrencyDto>(`/settings/currency/${id}/activate`, {}, {
        params: fiscalYearId ? { fiscalYearId } : undefined,
      })
      .then((r) => r.data),

  // FIX: pass {} instead of undefined
  deactivate: (id: string, fiscalYearId?: string) =>
    apiClient
      .patch<CurrencyDto>(`/settings/currency/${id}/deactivate`, {}, {
        params: fiscalYearId ? { fiscalYearId } : undefined,
      })
      .then((r) => r.data),

  overrideRate: (
    id: string,
    payload: { fiscalYearId?: string; rateToNpr: number; reason: string },
  ) =>
    apiClient
      .post<ExchangeRateDto>(`/settings/currency/${id}/rate`, payload)
      .then((r) => r.data),

  getRateLog: (id: string, fiscalYearId?: string) =>
    apiClient
      .get<ExchangeRateChangeLogDto[]>(`/settings/currency/${id}/rate-log`, {
        params: fiscalYearId ? { fiscalYearId } : undefined,
      })
      .then((r) => r.data),

  getSettings: () =>
    apiClient
      .get<CurrencySettingDto>("/settings/currency/additional-settings")
      .then((r) => r.data),

  updateSettings: (payload: UpdateCurrencySettingPayload) =>
    apiClient
      .patch<CurrencySettingDto>("/settings/currency/additional-settings", payload)
      .then((r) => r.data),
};

export const exchangeRateApi = {
  getByFiscalYear: (fiscalYearId: string) =>
    apiClient
      .get<ExchangeRateDto[]>("/settings/exchange-rate", {
        params: { fiscalYearId },
      })
      .then((r) => r.data),

  create: (payload: CreateExchangeRatePayload) =>
    apiClient.post<ExchangeRateDto>("/settings/exchange-rate", payload).then((r) => r.data),

  override: (payload: OverrideExchangeRatePayload) =>
    apiClient
      .put<ExchangeRateDto>("/settings/exchange-rate/override", payload)
      .then((r) => r.data),

  update: (id: string, payload: UpdateExchangeRatePayload) =>
    apiClient
      .patch<ExchangeRateDto>(`/settings/exchange-rate/${id}`, payload)
      .then((r) => r.data),

  delete: (id: string) => apiClient.delete<void>(`/settings/exchange-rate/${id}`),
};

export const exchangeRateChangeLogApi = {
  getAll: (filters?: ExchangeRateChangeLogFilters) =>
    apiClient
      .get<RawExchangeRateChangeLog[]>("/settings/exchange-rate-change-logs", {
        params: filters,
      })
      .then((r) => r.data.map(normalizeExchangeRateChangeLog)),

  getHistory: (currencyId: string, fiscalYearId: string) =>
    apiClient
      .get<RawExchangeRateChangeLog[]>(`/settings/exchange-rate/history/${currencyId}`, {
        params: { fiscalYearId },
      })
      .then((r) => r.data.map(normalizeExchangeRateChangeLog)),

  getByExchangeRate: (exchangeRateId: string) =>
    apiClient
      .get<RawExchangeRateChangeLog[]>(
        `/settings/exchange-rate-change-logs/exchange-rate/${exchangeRateId}`,
      )
      .then((r) => r.data.map(normalizeExchangeRateChangeLog)),
};