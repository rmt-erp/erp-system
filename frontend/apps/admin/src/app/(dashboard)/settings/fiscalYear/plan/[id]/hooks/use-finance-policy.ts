import { useQuery } from "@tanstack/react-query";
import { financialPolicyApi } from "@/lib/api/clientApi";
import { FinancePolicyData } from "@travel-erp/types";
import { useEffect, useRef } from "react";

/** Map the backend entity to the wizard's FinancePolicyData subset */
function mapBackendToPolicy(data: any): FinancePolicyData {
  return {
    tdsRate: String(data.tdsRate ?? "1.5"),
    vatRate: String(data.vatRate ?? "13"),
    paymentTermsDays: String(data.paymentTermsDays ?? "30"),
    defaultCommissionPct: String(data.defaultCommissionPct ?? "0"),
    invoicePrefix: data.invoicePrefix ?? "INV-",
    receiptPrefix: data.receiptPrefix ?? "REC-",
    budgetPrefix: data.budgetPrefix ?? "BUD-",
    extraSalesPrefix: data.extraSalesPrefix ?? "EX-",
  };
}

export function useFinancePolicy(id: string, store: any) {
  const { policy, setPolicy } = store((s: any) => ({
    policy: s.policy,
    setPolicy: s.setPolicy,
  }));

  const hasInitialized = useRef(false);

  const { data, isFetching } = useQuery({
    queryKey: ["finance-policy", id],
    queryFn: async () => {
      // For "new", fetch global policy. For existing FY, fetch that FY's policy.
      return financialPolicyApi.get(id === "new" ? undefined : id);
    },
    enabled: !!id,
    retry: 2,
  });

  useEffect(() => {
    if (!data || hasInitialized.current) {
      return;
    }

    setPolicy(mapBackendToPolicy(data));
    hasInitialized.current = true;
  }, [data, setPolicy]);

  return {
    policy,
    isFetching,
  };
}
