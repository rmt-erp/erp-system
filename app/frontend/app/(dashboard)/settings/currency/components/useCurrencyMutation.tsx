/**
 * useCurrencyMutations
 * All write mutations + handlers for the currency page.
 *
 * FIX: setRateMutation now always calls currencyApi.overrideRate()
 * (POST /settings/currency/:id/rate) instead of trying to distinguish between
 * exchangeRateApi.create and exchangeRateApi.update.
 *
 * Root cause of the previous bug:
 * - When a currency is created with an initialRateToNpr, the backend
 *   CurrencyController.create() immediately creates the exchange rate record.
 * - The frontend then called exchangeRateApi.create() a SECOND time when the
 *   user tried to set/edit the rate, which hit POST /settings/exchange-rate and
 *   threw "Exchange rate already exists for this fiscal year and currency."
 * - Alternatively, exchangeRateApi.update() hit PATCH /settings/exchange-rate/:id
 *   but required the exchangeRateId which wasn't always populated in the row.
 *
 * The correct endpoint is POST /settings/currency/:id/rate — it's a true upsert:
 * it creates the exchange rate if it doesn't exist, or calls updateMidYear if it
 * does. This is what the backend CurrencyController.setRate() handler does.
 */
import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { currencyApi } from "@/lib/api/currencyApi";
import type { CurrencyTableRow } from "./CurrencyRow";
import type { AddCurrencyForm } from "./AddCurrencyDialog";
import { usePermissions } from "@/hooks/use-permission";

interface Options {
  effectiveFiscalYearId: string;
  existingCodes: string[];
  canAddCurrency: boolean;
  canEditRates: boolean;
  requiresOverrideReason: boolean;
  onCurrencyAdded: () => void;
  onRateSaved: () => void;
}

export function useCurrencyMutations({
  effectiveFiscalYearId,
  existingCodes,
  canAddCurrency,
  canEditRates,
  requiresOverrideReason,
  onCurrencyAdded,
  onRateSaved,
}: Options) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = usePermissions(["settings.manage", "currency.manage"]);

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["settings", "currencies"] }),
      queryClient.invalidateQueries({ queryKey: ["settings", "exchange-rates"] }),
      queryClient.invalidateQueries({ queryKey: ["settings", "currency-history"] }),
      queryClient.invalidateQueries({ queryKey: ["settings", "exchange-rate-change-logs"] }),
    ]);
  }, [queryClient]);

  // ── Create currency ────────────────────────────────────────────────────────
  const createCurrencyMutation = useMutation({
    mutationFn: (payload: {
      name: string;
      code: string;
      isBase: boolean;
      fiscalYearId?: string;
      initialRateToNpr?: number;
    }) => currencyApi.create({ ...payload, isActive: true }),
    onSuccess: async () => {
      await invalidateAll();
      toast({ title: "Currency created" });
      onCurrencyAdded();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to create currency",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Delete currency ────────────────────────────────────────────────────────
  const deleteCurrencyMutation = useMutation({
    mutationFn: (id: string) => currencyApi.delete(id),
    onSuccess: async () => {
      await invalidateAll();
      toast({ title: "Currency deleted" });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to delete currency",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Set / update rate ──────────────────────────────────────────────────────
  // FIX: always use currencyApi.overrideRate (POST /settings/currency/:id/rate)
  // which is a true upsert — it creates the rate if absent or updates it mid-year.
  // The previous approach used exchangeRateApi.create/update which required knowing
  // whether a rate already existed and caused "Exchange rate already exists" errors
  // when the backend had already created the rate during currency creation.
  const setRateMutation = useMutation({
    mutationFn: (payload: {
      rateToNpr: number;
      reason: string;
      row: CurrencyTableRow;
      fiscalYearId: string;
    }) =>
      currencyApi.overrideRate(payload.row.id, {
        fiscalYearId: payload.fiscalYearId,
        rateToNpr: payload.rateToNpr,
        reason: payload.reason,
      }),
    onSuccess: async () => {
      await invalidateAll();
      toast({ title: "Exchange rate saved" });
      onRateSaved();
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to save exchange rate",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Toggle status ──────────────────────────────────────────────────────────
  const toggleStatusMutation = useMutation({
    mutationFn: (row: CurrencyTableRow) =>
      row.isActive
        ? currencyApi.deactivate(row.id, effectiveFiscalYearId || undefined)
        : currencyApi.activate(row.id, effectiveFiscalYearId || undefined),
    onSuccess: async (_, row) => {
      await invalidateAll();
      toast({
        title: row.isActive ? "Currency deactivated" : "Currency activated",
      });
    },
    onError: (error: Error) =>
      toast({
        title: "Failed to update currency status",
        description: error.message,
        variant: "destructive",
      }),
  });

  // ── Guarded handlers ───────────────────────────────────────────────────────

  const handleAddCurrency = useCallback(
    (form: AddCurrencyForm) => {
      if (!canManage || !canAddCurrency) return;

      const name = form.name.trim();
      const code = form.code.trim().toUpperCase();
      const isBaseCurrency = form.isBase || code === "NPR";
      const parsedInitialRate = Number(form.initialRateToNpr);

      if (!name || !/^[A-Z]{3}$/.test(code) || existingCodes.includes(code))
        return;

      if (
        !isBaseCurrency &&
        (!Number.isFinite(parsedInitialRate) || parsedInitialRate <= 0)
      ) {
        toast({
          title: "Initial rate is required",
          description: "Enter a valid initial exchange rate to NPR.",
          variant: "destructive",
        });
        return;
      }

      createCurrencyMutation.mutate({
        name,
        code,
        isBase: isBaseCurrency,
        fiscalYearId: effectiveFiscalYearId || undefined,
        initialRateToNpr: isBaseCurrency ? 1 : parsedInitialRate,
      });
    },
    [
      canManage,
      canAddCurrency,
      existingCodes,
      effectiveFiscalYearId,
      createCurrencyMutation,
      toast,
    ],
  );

  const handleDeleteCurrency = useCallback(
    (id: string) => {
      if (!canManage) return;
      deleteCurrencyMutation.mutate(id);
    },
    [canManage, deleteCurrencyMutation],
  );

  const handleSaveRate = useCallback(
    (params: { row: CurrencyTableRow; rateToNpr: string; reason: string }) => {
      if (!canManage || !effectiveFiscalYearId || !canEditRates) return;

      const parsedRate = Number(params.rateToNpr);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) return;
      if (
        requiresOverrideReason &&
        !params.reason.trim()
      )
        return;

      setRateMutation.mutate({
        row: params.row,
        fiscalYearId: effectiveFiscalYearId,
        rateToNpr: parsedRate,
        reason: params.reason.trim(),
      });
    },
    [
      canManage,
      effectiveFiscalYearId,
      canEditRates,
      requiresOverrideReason,
      setRateMutation,
    ],
  );

  const handleToggleStatus = useCallback(
    (row: CurrencyTableRow) => {
      if (!canManage) return;
      toggleStatusMutation.mutate(row);
    },
    [canManage, toggleStatusMutation],
  );

  return {
    createCurrencyMutation,
    deleteCurrencyMutation,
    setRateIsPending: setRateMutation.isPending,
    toggleStatusIsPending: toggleStatusMutation.isPending,
    handleAddCurrency,
    handleDeleteCurrency,
    handleSaveRate,
    handleToggleStatus,
  };
}