import { useQuery } from "@tanstack/react-query";
import { currencyApi } from "@/lib/api/clientApi";
import { ExchangeRate } from "@travel-erp/types";
import { useCallback, useEffect, useRef, useState } from "react";

export function useExchangeRates(id: string, store: any) {
  const { rates, setRates } = store((s: any) => ({
    rates: s.rates,
    setRates: s.setRates,
  }));
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  // Tracks whether we have initialised rates from the server for this session.
  // Replaces the old `rates.length > 0` guard which allowed stale persisted
  // rates from localStorage to survive into the submission payload (409 bug).
  const hasInitialized = useRef(false);

  const isNew = id === "new";

  // 1. Always fetch active FY currencies → "previous" rates
  const activeFyQuery = useQuery({
    queryKey: ["exchange-rates-active"],
    queryFn: () => currencyApi.getAll(),
    retry: 2,
  });

  // 2. If editing existing planned FY, fetch that FY's rates
  const planningFyQuery = useQuery({
    queryKey: ["exchange-rates-planning", id],
    queryFn: () => currencyApi.getAll(id),
    enabled: !isNew && !!id,
    retry: 2,
  });

  const isFetching = activeFyQuery.isFetching || planningFyQuery.isFetching;

  // Build merged rates when data arrives
  const buildRates = useCallback(() => {
    const activeCurrencies = activeFyQuery.data;
    if (!activeCurrencies || activeCurrencies.length === 0) return;

    const planningCurrencies = planningFyQuery.data;

    // Build lookup for planning FY rates
    const planningRateMap = new Map<string, number>();
    const planningActiveMap = new Map<string, boolean>();
    if (planningCurrencies) {
      for (const c of planningCurrencies) {
        if (c.currentRateToNpr !== null && c.currentRateToNpr !== undefined) {
          planningRateMap.set(c.id, Number(c.currentRateToNpr));
        }
        planningActiveMap.set(c.id, c.isActive !== false);
      }
    }

    const mappedRates: ExchangeRate[] = activeCurrencies
      .filter((c: any) => !c.isBase) // Exclude base currency from UI
      .map((c: any) => {
        const activeRate =
          c.currentRateToNpr != null
            ? Number(c.currentRateToNpr)
            : c.isBase
              ? 1
              : 0;
        const plannedRate = planningRateMap.get(c.id) ?? activeRate;
        const currencyIsActive = planningActiveMap.get(c.id) ?? true;

        return {
          currencyId: c.id,
          currency: c.name,
          code: c.code,
          flag: "",
          previousRate: activeRate,
          rate: isNew ? activeRate : plannedRate,
          isActive: currencyIsActive,
        };
      });

    setRates(mappedRates);
    setLastFetched(new Date());
  }, [activeFyQuery.data, isNew, planningFyQuery.data, setRates]);

  useEffect(() => {
    // Always re-initialise from server data when queries first settle.
    // The previous guard (`rates.length > 0`) allowed stale rates persisted
    // in localStorage to be used as-is, bypassing this server fetch entirely.
    if (!activeFyQuery.data) return;
    if (!isNew && !planningFyQuery.data) return;
    if (hasInitialized.current) return;

    buildRates();
    hasInitialized.current = true;
  }, [activeFyQuery.data, buildRates, isNew, planningFyQuery.data]);

  const syncFromActiveFy = () => {
    activeFyQuery.refetch().then((result) => {
      const activeCurrencies = result.data;
      if (!activeCurrencies) return;
      const mapped: ExchangeRate[] = activeCurrencies
        .filter((c: any) => !c.isBase) // Exclude base currency
        .map((c: any) => {
          const activeRate =
            c.currentRateToNpr != null
              ? Number(c.currentRateToNpr)
              : c.isBase
                ? 1
                : 0;
          return {
            currencyId: c.id,
            currency: c.name,
            code: c.code,
            flag: "",
            previousRate: activeRate,
            rate: activeRate,
            isActive: true,
          };
        });
      setRates(mapped);
      setLastFetched(new Date());
    });
  };

  const resetToSaved = () => {
    if (!isNew) {
      planningFyQuery.refetch().then(() => buildRates());
    }
  };

  return {
    rates,
    isFetching,
    lastFetched,
    syncFromActiveFy,
    resetToSaved,
  };
}