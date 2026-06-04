import { create } from "zustand";
import { persist } from "zustand/middleware";
import { FiscalYearData, ExchangeRate, FinancePolicyData, PlanWizardStoreState } from "@travel-erp/types";

interface PlanWizardStore extends PlanWizardStoreState {
  setStep: (step: number) => void;
  setYearData: (data: FiscalYearData) => void;
  setRates: (rates: ExchangeRate[]) => void;
  setPolicy: (policy: FinancePolicyData) => void;
  setHydrated: (v: boolean) => void;
  reset: () => void;
}

const initialYearData: FiscalYearData = {
  fiscalYear: "",
  startDate: "",
  endDate: "",
  dateDisplayFormat: "DD-MM-YYYY",
};

const initialPolicy: FinancePolicyData = {
  tdsRate: "1.5",
  vatRate: "13",
  paymentTermsDays: "30",
  defaultCommissionPct: "0",
  invoicePrefix: "INV-",
  receiptPrefix: "REC-",
  budgetPrefix: "BUD-",
  extraSalesPrefix: "EX-",
};

// Simple factory - useMemo in the component to get the instance
export const createPlanWizardStore = (id: string) =>
  create<PlanWizardStore>()(
    persist(
      (set) => ({
        step: 1,
        yearData: { ...initialYearData },
        rates: [],
        policy: { ...initialPolicy },
        hydrated: false,
        setStep: (step) => set({ step }),
        setYearData: (yearData) => set({ yearData }),
        setRates: (rates) => set({ rates }),
        setPolicy: (policy) => set({ policy }),
        setHydrated: (hydrated) => set({ hydrated }),
        reset: () => {
          set({
            step: 1,
            yearData: { ...initialYearData },
            rates: [],
            policy: { ...initialPolicy },
            hydrated: false,
          });
          // Clear both the current key and "new" key so an abandoned creation
          // wizard never bleeds stale dates into a subsequent edit session.
          localStorage.removeItem(`plan-wizard-${id}`);
          localStorage.removeItem(`plan-wizard-new`);
        },
      }),
      {
        name: `plan-wizard-${id}`,
      }
    )
  );