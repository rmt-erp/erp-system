import { useQuery } from "@tanstack/react-query";
import { currencyApi } from "@/lib/api/clientApi";
import { ExchangeRate } from "@travel-erp/types";
import { useCallback, useEffect, useState } from "react";

export function useExchangeRates(id: string, store: any) {
  const { rates, setRates } = store((s: any) => ({
    rates: s.rates,
    setRates: s.setRates,
  }));
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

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
    if (rates.length > 0) {
      return;
    }

    if (!activeFyQuery.data) {
      return;
    }

    if (!isNew && !planningFyQuery.data) {
      return;
    }

    buildRates();
  }, [
    activeFyQuery.data,
    buildRates,
    isNew,
    planningFyQuery.data,
    rates.length,
  ]);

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
