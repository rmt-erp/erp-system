import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { createPlanWizardStore } from "../store/plan-wizard.store";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi } from "@/lib/api/clientApi";
import { PlanFiscalYearPayload } from "@travel-erp/types";
import { useMemo, useEffect, useState } from "react";
import { useExchangeRates } from "./use-exchange-rates";
import { useFinancePolicy } from "./use-finance-policy";

export function usePlanWizard(id: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const qc = useQueryClient();

  // 1. Create store instance per id
  const useStore = useMemo(() => createPlanWizardStore(id), [id]);
  const store = useStore();

  const {
    step,
    yearData,
    rates,
    policy,
    hydrated,
    setStep,
    setYearData,
    setRates,
    setPolicy,
    setHydrated,
    reset,
  } = store;

  // 2. Sub-hooks (read-only, no save mutations)
  const exchangeRates = useExchangeRates(id, useStore);
  const financePolicy = useFinancePolicy(id, useStore);

  const isNew = id === "new";

  // Tracks whether authoritative data (URL params for new, server for edit)
  // has been written into the store — used to gate setHydrated(true) so the
  // page never unblocks with stale localStorage values.
  const [sourceDataApplied, setSourceDataApplied] = useState(false);

  // 3. Fetch existing FY if editing
  const { isLoading: isLoadingFy, data: existingFy } = useQuery({
    queryKey: ["fiscal-year", id],
    queryFn: () => fiscalYearApi.getById(id),
    enabled: !isNew && !!id,
  });

  // 4. Seed yearData from the authoritative source.
  //
  //    NEW  → URL search params (name / startDate / endDate).
  //           Always overwrite localStorage — the URL is the source of truth
  //           for suggested dates coming from the list page.
  //
  //    EDIT → server response (existingFy).
  //           Always overwrite localStorage — prevents stale persisted dates
  //           from a prior session causing a false 409 overlap.
  useEffect(() => {
    if (sourceDataApplied) return;

    if (isNew) {
      const name      = searchParams.get("name")      ?? "";
      const startDate = searchParams.get("startDate") ?? "";
      const endDate   = searchParams.get("endDate")   ?? "";

      // Wipe any stale persisted data for "new" before writing fresh values.
      localStorage.removeItem("plan-wizard-new");

      setYearData({
        fiscalYear: name,
        startDate,
        endDate,
        dateDisplayFormat: "DD-MM-YYYY",
      });
      setSourceDataApplied(true);
      return;
    }

    // Edit path — wait for the server fetch to complete.
    if (!existingFy) return;

    setYearData({
      fiscalYear: existingFy.name,
      startDate:  existingFy.startDateAd as unknown as string,
      endDate:    existingFy.endDateAd   as unknown as string,
      dateDisplayFormat: "DD-MM-YYYY",
    });
    setSourceDataApplied(true);
  }, [isNew, existingFy, searchParams, setYearData, sourceDataApplied]);

  // 5. Sync ?step param on mount (runs once, before hydration gate opens).
  useEffect(() => {
    const stepParam = Number.parseInt(searchParams.get("step") ?? "1", 10);
    if (stepParam >= 1 && stepParam <= 4 && stepParam !== step) {
      setStep(stepParam);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 6. Unblock the UI only after authoritative data is in the store.
  //    This prevents the wizard from rendering (and the user from submitting)
  //    before yearData contains the correct values.
  useEffect(() => {
    if (sourceDataApplied) {
      setHydrated(true);
    }
  }, [sourceDataApplied]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateStepInQuery = (nextStep: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("step", String(nextStep));
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const isFirstStep = step === 1;
  const isLastStep  = step === 4;

  // ── Validation ──────────────────────────────────────────────────────────
  const yearDatesValid = useMemo(() => {
    if (!yearData.fiscalYear?.trim() || !yearData.startDate || !yearData.endDate)
      return false;
    return (
      new Date(yearData.endDate).getTime() >
      new Date(yearData.startDate).getTime()
    );
  }, [yearData]);

  const policyValid = useMemo(() => {
    const required = [
      "tdsRate",
      "vatRate",
      "paymentTermsDays",
      "invoicePrefix",
      "receiptPrefix",
    ];
    return required.every(
      (field) => !!String(policy[field as keyof typeof policy] || "").trim(),
    );
  }, [policy]);

  const editingPlannedFy =
    !isNew && existingFy && !existingFy.isActive && !existingFy.isClosed;

  const isActiveFy = !isNew && !!existingFy?.isActive;

  const canGoNext = useMemo(() => {
    if (step === 1) return isActiveFy || yearDatesValid;
    if (step === 2) return rates.length > 0;
    if (step === 3) return policyValid;
    return true;
  }, [step, isActiveFy, yearDatesValid, rates, policyValid]);

  // ── Single atomic mutation ──────────────────────────────────────────────
  const planMutation = useMutation({
    mutationFn: async () => {
      const payload: PlanFiscalYearPayload = {
        fiscalYearId: isNew ? undefined : id,
        name:         yearData.fiscalYear.trim(),
        startDateAd:  yearData.startDate,
        endDateAd:    yearData.endDate,
        currencies: rates.map((r) => ({
          currencyId: r.currencyId!,
          isActive:   r.isActive,
          rateToNpr:  r.rate,
        })),
        policy: {
          tdsRate:              parseFloat(policy.tdsRate)              || 0,
          vatRate:              parseFloat(policy.vatRate)              || 0,
          paymentTermsDays:     parseInt(policy.paymentTermsDays, 10)  || 30,
          defaultCommissionPct: parseFloat(policy.defaultCommissionPct) || 0,
        },
      };
      return fiscalYearApi.plan(payload);
    },
    onSuccess: async (fy) => {
      toast({
        title: `Fiscal year "${fy.name}" ${isNew ? "planned" : "updated"} successfully`,
      });
      reset();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["fiscal-years"] }),
        qc.invalidateQueries({ queryKey: ["fiscal-year", fy.id] }),
        qc.invalidateQueries({ queryKey: ["exchange-rates-planning", fy.id] }),
        qc.invalidateQueries({ queryKey: ["finance-policy", fy.id] }),
      ]);
      router.push("/settings/fiscalYear");
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.message || error.message;
      toast({
        title: "Failed to plan fiscal year",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleNext = () => {
    if (!canGoNext) return;

    if (!isLastStep) {
      const nextStep = step + 1;
      setStep(nextStep);
      updateStepInQuery(nextStep);
    } else {
      planMutation.mutate();
    }
  };

  const handleBack = () => {
    if (!isFirstStep) {
      const prevStep = step - 1;
      setStep(prevStep);
      updateStepInQuery(prevStep);
    }
  };

  return {
    step,
    yearData,
    rates,
    policy,
    setYearData,
    setRates,
    setPolicy,
    setStep,
    isFirstStep,
    isLastStep,
    canGoNext,
    handleNext,
    handleBack,
    editingPlannedFy:  !!editingPlannedFy,
    isActiveFy,
    isPending:         planMutation.isPending || isLoadingFy,
    isLoadingInitial:  !isNew && isLoadingFy,
    isFetchingRates:   exchangeRates.isFetching,
    isFetchingPolicy:  financePolicy.isFetching,
    syncFromActiveFy:  exchangeRates.syncFromActiveFy,
    resetToSaved:      exchangeRates.resetToSaved,
    lastFetched:       exchangeRates.lastFetched,
    hydrated,
  };
}