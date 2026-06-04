import {
  FiscalYear,
  CreateFiscalYearDto,
  FiscalSetting,
  UpdateFiscalSettingDto,
  AccountingPeriod,
  Holiday,
  CreateHolidayDto,
  YearEndRollover,
  CreateYearEndRolloverDto,
  PlanFiscalYearPayload,
} from "@travel-erp/types";
import { apiClient } from "./client";

/* ───── Fiscal Years ───── */
export const fiscalYearApi = {
  getAll: () =>
    apiClient.get<FiscalYear[]>("/settings/fiscal-years").then((r) => r.data),

  getById: (id: string) =>
    apiClient.get<FiscalYear>(`/settings/fiscal-years/${id}`).then((r) => r.data),

  create: (dto: CreateFiscalYearDto) =>
    apiClient
      .post<FiscalYear>("/settings/fiscal-years", dto)
      .then((r) => r.data),

  update: (id: string, dto: Partial<CreateFiscalYearDto>) =>
    apiClient
      .patch<FiscalYear>(`/settings/fiscal-years/${id}`, dto)
      .then((r) => r.data),

  plan: (payload: PlanFiscalYearPayload) =>
    apiClient
      .post<FiscalYear>("/settings/fiscal-years/plan", payload)
      .then((r) => r.data),

  delete: (id: string) =>
    apiClient
      .delete(`/settings/fiscal-years/${id}`)
      .then(() => undefined),

  // FIX: pass {} — NestJS PATCH routes reject requests with no body when ValidationPipe is active
  activate: (id: string) =>
    apiClient
      .patch<void>(`/settings/fiscal-years/${id}/activate`, {})
      .then((r) => r.data),

  // FIX: POST close already has a body-less route but needs to be consistent
  close: (id: string) =>
    apiClient
      .post<void>(`/settings/fiscal-years/${id}/close`, {})
      .then((r) => r.data),
};

/* ───── Fiscal Settings ───── */
export const fiscalSettingApi = {
  get: () =>
    apiClient
      .get<FiscalSetting>("/settings/fiscal-settings")
      .then((r) => r.data),

  update: (dto: Partial<UpdateFiscalSettingDto>) =>
    apiClient
      .patch<FiscalSetting>("/settings/fiscal-settings", dto)
      .then((r) => r.data),
};

/* ───── Accounting Periods ───── */
export const accountingPeriodApi = {
  getByFiscalYear: (fiscalYearId: string) =>
    apiClient
      .get<AccountingPeriod[]>(
        `/settings/accounting-periods/by-fiscal-year/${fiscalYearId}`,
      )
      .then((r) => r.data),

  generate: (fiscalYearId: string) =>
    apiClient
      .post<AccountingPeriod[]>(
        `/settings/accounting-periods/generate/${fiscalYearId}`,
        {},
      )
      .then((r) => r.data),

  closePeriod: (id: string, closedBy: string) =>
    apiClient
      .patch<AccountingPeriod>(`/settings/accounting-periods/${id}/close`, {
        closedBy,
      })
      .then((r) => r.data),

  // FIX: pass {} — PATCH with no body fails NestJS ValidationPipe
  reopenPeriod: (id: string) =>
    apiClient
      .patch<AccountingPeriod>(`/settings/accounting-periods/${id}/reopen`, {})
      .then((r) => r.data),
};

/* ───── Holidays ───── */
export const holidayApi = {
  getAll: (fiscalYearId?: string) =>
    apiClient
      .get<Holiday[]>("/settings/holidays", {
        params: fiscalYearId ? { fiscalYearId } : undefined,
      })
      .then((r) => r.data),

  create: (dto: CreateHolidayDto) =>
    apiClient.post<Holiday>("/settings/holidays", dto).then((r) => r.data),

  update: (id: string, dto: Partial<CreateHolidayDto>) =>
    apiClient
      .patch<Holiday>(`/settings/holidays/${id}`, dto)
      .then((r) => r.data),

  // FIX: DELETE returns 204 No Content — don't chain .data on the response
  delete: (id: string) =>
    apiClient.delete(`/settings/holidays/${id}`).then(() => undefined),

  check: (date: string) =>
    apiClient
      .get<boolean>("/settings/holidays/check", { params: { date } })
      .then((r) => r.data),
};

/* ───── Year-End Rollover ───── */
export const yearEndRolloverApi = {
  execute: (dto: CreateYearEndRolloverDto) =>
    apiClient
      .post<YearEndRollover>("/settings/year-end-rollovers", dto)
      .then((r) => r.data),

  getHistory: () =>
    apiClient
      .get<YearEndRollover[]>("/settings/year-end-rollovers/history")
      .then((r) => r.data),
};

/* ───── Currency & Exchange Rates ───── */
export const currencyApi = {
  getAll: (fiscalYearId?: string) =>
    apiClient
      .get<any[]>("/settings/currency", {
        params: { fiscalYearId },
      })
      .then((r) => r.data),

  setRate: (currencyId: string, rateToNpr: number, fiscalYearId?: string) =>
    apiClient
      .post(`/settings/currency/${currencyId}/rate`, {
        rateToNpr,
        fiscalYearId,
      })
      .then((r) => r.data),
};

/* ───── Financial Policy ───── */
export const financialPolicyApi = {
  get: (fiscalYearId?: string) =>
    apiClient
      .get<any>("/settings/financial-policy", {
        params: { fiscalYearId },
      })
      .then((r) => r.data),

  update: (dto: any, fiscalYearId?: string) =>
    apiClient
      .put<any>("/settings/financial-policy", dto, {
        params: { fiscalYearId },
      })
      .then((r) => r.data),
};