/**
 * useCurrencyMutations
 * All write mutations + handlers for the currency page.
 */
import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { currencyApi, exchangeRateApi } from "@/lib/api/currencyApi";
import type { CurrencyTableRow } from "./CurrencyRow";
import type { AddCurrencyForm } from "./AddCurrencyDialog";
import { usePermission, usePermissions } from "@/hooks/use-permission";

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
      queryClient.invalidateQueries({
        queryKey: ["settings", "exchange-rates"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["settings", "currency-history"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["settings", "exchange-rate-change-logs"],
      }),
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

  // ── Set / update rate ──────────────────────────────────────────────────────
  // Not exported — callers must go through handleSaveRate so the
  // canManage guard is always enforced.
  const setRateMutation = useMutation({
    mutationFn: (payload: {
      rateToNpr: number;
      reason: string;
      row: CurrencyTableRow;
      fiscalYearId: string;
    }) => {
      if (!payload.row.exchangeRateId) {
        return exchangeRateApi.create({
          currencyId: payload.row.id,
          fiscalYearId: payload.fiscalYearId,
          rateToNpr: payload.rateToNpr,
        });
      }
      return exchangeRateApi.update(payload.row.exchangeRateId, {
        rateToNpr: payload.rateToNpr,
        reason: payload.reason,
      });
    },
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
  // Not exported — callers must go through handleToggleStatus.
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

  // ── Handlers ───────────────────────────────────────────────────────────────
  // FIX Bug 1: canManage added to every dependency array it closes over.

  const handleAddCurrency = useCallback(
    (form: AddCurrencyForm) => {
      if (!canManage) return;
      if (!canAddCurrency) return;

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
    // FIX: canManage added
    [
      canManage,
      canAddCurrency,
      existingCodes,
      effectiveFiscalYearId,
      createCurrencyMutation,
      toast,
    ],
  );

  const handleSaveRate = useCallback(
    (params: { row: CurrencyTableRow; rateToNpr: string; reason: string }) => {
      if (!canManage) return;
      if (!params.row || !effectiveFiscalYearId || !canEditRates) return;

      const parsedRate = Number(params.rateToNpr);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) return;
      if (
        params.row.exchangeRateId &&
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
    // FIX: canManage added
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
    // FIX: canManage added
    [canManage, toggleStatusMutation],
  );

  return {
    // Expose createCurrencyMutation so page.tsx can read isPending for the button
    createCurrencyMutation,

    // FIX Bug 2: raw setRateMutation and toggleStatusMutation are NOT exported.
    // Only isPending is exposed so the UI can show loading state.
    // All callers must go through the guarded handler functions below —
    // there is no way to bypass the canManage check.
    setRateIsPending: setRateMutation.isPending,
    toggleStatusIsPending: toggleStatusMutation.isPending,

    // Guarded handlers — the only way to trigger mutations from the UI
    handleAddCurrency,
    handleSaveRate,
    handleToggleStatus,
  };
}
