/**
 * useCurrencyData
 * All read queries + derived data for the currency page.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fiscalYearApi } from "@/lib/api/clientApi";
import {
  currencyApi,
  exchangeRateApi,
  exchangeRateChangeLogApi,
  type CurrencyDto,
  type ExchangeRateChangeLogDto,
} from "@/lib/api/currencyApi";
import type { CurrencyTableRow } from "./CurrencyRow";
import type { RateHistoryItem } from "./ExchangeRateHistoryDialog";

// ─── Shared formatters (exported for use in RateChangeLog) ────────────────────

export function toFiscalYearLabel(start: string, end: string): string {
  const startYear = new Date(start).getFullYear();
  const endYearRaw = new Date(end).getFullYear();
  const endYear = String(
    endYearRaw <= startYear ? startYear + 1 : endYearRaw,
  ).slice(-2);
  return `FY ${startYear}/${endYear}`;
}

export function formatRate(value: unknown): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "-";
  return parsed.toFixed(4);
}

export function formatLogDateTime(value: string): string {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return "-";
  const date = when.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const time = when.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${date} | ${time}`;
}

export function getLogType(
  entry: ExchangeRateChangeLogDto,
): "FY SET" | "MID-YEAR" {
  if (entry.type === "mid_year") return "MID-YEAR";
  if (entry.type === "fy_set") return "FY SET";
  return Number.isFinite(Number(entry.previousRate)) ? "MID-YEAR" : "FY SET";
}

export function formatOldRateForLog(entry: ExchangeRateChangeLogDto): string {
  const previous = Number(entry.previousRate);
  const next = Number(entry.newRate);
  if (Number.isFinite(previous) && Number.isFinite(next) && previous === next)
    return "-";
  return formatRate(entry.previousRate);
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useCurrencyData(historyRowId?: string) {
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState("");

  // ── Fiscal years ────────────────────────────────────────────────────────────
  const fiscalYearsQuery = useQuery({
    queryKey: ["settings", "fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const fiscalYears = useMemo(() => {
    return (fiscalYearsQuery.data ?? [])
      .map((fy) => ({
        id: fy.id,
        label: toFiscalYearLabel(fy.startDateAd, fy.endDateAd),
        isActive: Boolean(fy.isActive),
        isClosed: Boolean(fy.isClosed),
        start: fy.startDateAd,
      }))
      .sort(
        (a, b) => new Date(b.start).getTime() - new Date(a.start).getTime(),
      );
  }, [fiscalYearsQuery.data]);

  const activeFiscalYearId = useMemo(
    () => fiscalYears.find((fy) => fy.isActive)?.id ?? fiscalYears[0]?.id ?? "",
    [fiscalYears],
  );

  const effectiveFiscalYearId = selectedFiscalYearId || activeFiscalYearId;

  const selectedFiscalYearMeta = useMemo(
    () => fiscalYears.find((fy) => fy.id === effectiveFiscalYearId),
    [fiscalYears, effectiveFiscalYearId],
  );

  const selectedFiscalYearLabel = selectedFiscalYearMeta?.label ?? "-";

  const fiscalYearMode = useMemo<"closed" | "active" | "planning">(() => {
    if (selectedFiscalYearMeta?.isClosed) return "closed";
    if (selectedFiscalYearMeta?.isActive) return "active";
    return "planning";
  }, [selectedFiscalYearMeta]);

  const previousFiscalYearId = useMemo(() => {
    if (!effectiveFiscalYearId || fiscalYears.length === 0) return "";
    const index = fiscalYears.findIndex(
      (fy) => fy.id === effectiveFiscalYearId,
    );
    if (index < 0 || index + 1 >= fiscalYears.length) return "";
    return fiscalYears[index + 1].id;
  }, [fiscalYears, effectiveFiscalYearId]);

  // ── Currencies & rates ──────────────────────────────────────────────────────
  const currenciesQuery = useQuery({
    queryKey: ["settings", "currencies", effectiveFiscalYearId],
    queryFn: () =>
      currencyApi.getByFiscalYear(effectiveFiscalYearId || undefined),
    enabled: fiscalYearsQuery.isSuccess,
  });

  const exchangeRatesQuery = useQuery({
    queryKey: ["settings", "exchange-rates", effectiveFiscalYearId],
    queryFn: () => exchangeRateApi.getByFiscalYear(effectiveFiscalYearId),
    enabled: Boolean(effectiveFiscalYearId),
  });

  const previousExchangeRatesQuery = useQuery({
    queryKey: ["settings", "exchange-rates", previousFiscalYearId],
    queryFn: () => exchangeRateApi.getByFiscalYear(previousFiscalYearId),
    enabled: Boolean(previousFiscalYearId),
  });

  const logsQuery = useQuery({
    queryKey: ["settings", "exchange-rate-change-logs", effectiveFiscalYearId],
    queryFn: () =>
      exchangeRateChangeLogApi.getAll(
        effectiveFiscalYearId
          ? { fiscalYearId: effectiveFiscalYearId }
          : undefined,
      ),
    enabled: Boolean(effectiveFiscalYearId),
  });

  const historyQuery = useQuery({
    queryKey: [
      "settings",
      "currency-history",
      historyRowId,
      effectiveFiscalYearId,
    ],
    queryFn: () =>
      exchangeRateChangeLogApi.getHistory(historyRowId!, effectiveFiscalYearId),
    enabled: Boolean(historyRowId && effectiveFiscalYearId),
  });

  // ── Derived ────────────────────────────────────────────────────────────────
  const rows = useMemo<CurrencyTableRow[]>(() => {
    const currencies = currenciesQuery.data ?? [];
    const currentRates = exchangeRatesQuery.data ?? [];
    const previousRates = previousExchangeRatesQuery.data ?? [];
    const currentByCurrency = new Map(
      currentRates.map((r) => [r.currencyId, r]),
    );
    const previousByCurrency = new Map(
      previousRates.map((r) => [r.currencyId, r]),
    );
    return currencies
      .filter((c) => !c.isBase)
      .map((c) => {
        const current = currentByCurrency.get(c.id);
        const previous = previousByCurrency.get(c.id);
        return {
          id: c.id,
          name: c.name,
          code: c.code,
          isActive: c.isActive,
          isBase: c.isBase,
          exchangeRateId: current?.id,
          currentRate: current?.rateToNpr,
          previousRate: previous?.rateToNpr,
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [
    currenciesQuery.data,
    exchangeRatesQuery.data,
    previousExchangeRatesQuery.data,
  ]);

  const logsByCurrencyId = useMemo(() => {
    const grouped = new Map<string, ExchangeRateChangeLogDto[]>();
    for (const entry of logsQuery.data ?? []) {
      const list = grouped.get(entry.currencyId) ?? [];
      list.push(entry);
      grouped.set(entry.currencyId, list);
    }
    for (const [id, list] of grouped) {
      grouped.set(
        id,
        [...list].sort(
          (a, b) =>
            new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
        ),
      );
    }
    return grouped;
  }, [logsQuery.data]);

  const allLogRows = useMemo(
    () =>
      [...(logsQuery.data ?? [])].sort(
        (a, b) =>
          new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
      ),
    [logsQuery.data],
  );

  const currencyById = useMemo(
    () =>
      new Map((currenciesQuery.data ?? []).map((c: CurrencyDto) => [c.id, c])),
    [currenciesQuery.data],
  );

  const existingCodes = useMemo(
    () =>
      (currenciesQuery.data ?? []).map((c: CurrencyDto) =>
        c.code.toUpperCase(),
      ),
    [currenciesQuery.data],
  );

  const baseCurrencyCode = rows.find((r) => r.isBase)?.code ?? "NPR";

  const historyRows = useMemo<RateHistoryItem[]>(
    () => (historyQuery.data ?? []).map((item) => ({ ...item })),
    [historyQuery.data],
  );

  const isLoading =
    fiscalYearsQuery.isLoading ||
    currenciesQuery.isLoading ||
    exchangeRatesQuery.isLoading ||
    previousExchangeRatesQuery.isLoading ||
    logsQuery.isLoading;

  const hasError =
    currenciesQuery.isError || exchangeRatesQuery.isError || logsQuery.isError;

  const errorMessage =
    currenciesQuery.error?.message ||
    exchangeRatesQuery.error?.message ||
    logsQuery.error?.message ||
    "Failed to load currency data.";

  return {
    fiscalYears,
    effectiveFiscalYearId,
    selectedFiscalYearLabel,
    fiscalYearMode,
    setSelectedFiscalYearId,
    rows,
    logsByCurrencyId,
    allLogRows,
    currencyById,
    existingCodes,
    baseCurrencyCode,
    historyRows,
    historyQuery,
    isLoading,
    hasError,
    errorMessage,
  };
}
