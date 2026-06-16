"use client";

import { ClipboardList, ArrowLeftRight, CheckCircle2, Copy, ArrowUp, ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateForDisplay } from "@/lib/date-format";
import { useToast } from "@/hooks/use-toast";
import { FiscalYearData, ExchangeRate, FinancePolicyData } from "@travel-erp/types";
import { cn } from "@/lib/utils";

interface StepReviewProps {
  yearData: FiscalYearData;
  rates: ExchangeRate[];
  policy: FinancePolicyData;
  editingPlannedFy: boolean;
  isPending: boolean;
  onSubmit: () => void;
}

export function StepReview({
  yearData,
  rates,
  policy,
  editingPlannedFy,
  isPending,
  onSubmit,
}: StepReviewProps) {
  const { toast } = useToast();

  const handleCopySummary = () => {
    const summary = `
Fiscal Year: ${yearData.fiscalYear}
Dates: ${formatDateForDisplay(yearData.startDate)} to ${formatDateForDisplay(yearData.endDate)}
TAX: TDS ${policy.tdsRate}%, VAT ${policy.vatRate}%
Payment: Net ${policy.paymentTermsDays} days, Commission ${policy.defaultCommissionPct}%
Numbering: INV: ${policy.invoicePrefix}, REC: ${policy.receiptPrefix}
Exchange Rates:
${rates.filter(r => r.rate !== r.previousRate).map(r => `${r.code}: ${r.rate} NPR (was ${r.previousRate})`).join('\n')}
    `.trim();

    navigator.clipboard.writeText(summary);
    toast({ title: "Summary copied to clipboard" });
  };


  const row = (label: string, value: string) => (
    <div className="flex items-center justify-between border-b border-border py-2.5 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="p-6 surface-panel">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-border">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-primary" />
              <h2 className="text-base font-semibold text-foreground">Fiscal Settings</h2>
            </div>
            <Button variant="ghost" size="sm" onClick={handleCopySummary} className="h-8 gap-2">
              <Copy className="w-3.5 h-3.5" />
              Copy Summary
            </Button>
          </div>
          <div className="space-y-1">
            {row("Fiscal Year", yearData.fiscalYear || "-")}
            {row("Period", `${formatDateForDisplay(yearData.startDate)} - ${formatDateForDisplay(yearData.endDate)}`)}
            {row("TDS Rate", `${policy.tdsRate}%`)}
            {row("VAT Rate", `${policy.vatRate}%`)}
            {row("Payment Terms", `${policy.paymentTermsDays} Days`)}
            {row("Commission", `${policy.defaultCommissionPct}%`)}
            {row("Invoice Prefix", policy.invoicePrefix)}
            {row("Receipt Prefix", policy.receiptPrefix)}
          </div>
        </div>

        <div className="p-6 surface-panel">
          <div className="flex items-center gap-2 pb-4 mb-4 border-b border-border">
            <ArrowLeftRight className="w-5 h-5 text-primary" />
            <div>
              <h2 className="text-base font-semibold text-foreground">Currencies & Rates</h2>
              <p className="text-xs text-muted-foreground">
                {rates.filter(r => r.isActive).length} active, {rates.filter(r => !r.isActive).length} inactive
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {/* Base currency — always active, not editable */}
            <div className="flex items-center justify-between p-3 border rounded-lg bg-primary/5 border-primary/20">
              <div className="flex items-center gap-3">
                <span className="text-xl">🇳🇵</span>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-foreground">NPR</p>
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase bg-primary/10 text-primary">
                      Base
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">Nepalese Rupee</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-foreground">1.0000 NPR</p>
                <span className="text-[10px] text-muted-foreground">Fixed</span>
              </div>
            </div>

            {rates.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No additional currencies configured.</p>
            ) : (
              rates.map((r) => {
                const pct = r.previousRate > 0 ? ((r.rate - r.previousRate) / r.previousRate) * 100 : 0;
                const isPositive = pct >= 0;
                const hasChanged = r.rate !== r.previousRate;
                return (
                  <div key={r.currencyId || r.code} className={cn(
                    "flex items-center justify-between p-3 border rounded-lg",
                    r.isActive ? "bg-muted/30" : "bg-muted/10 opacity-50"
                  )}>
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{r.flag}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-foreground">{r.code}</p>
                          <span className={cn(
                            "text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase",
                            r.isActive ? "bg-emerald-500/10 text-emerald-600" : "bg-red-500/10 text-red-500"
                          )}>
                            {r.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">Previous: {r.previousRate.toFixed(2)} NPR</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-foreground">{r.rate.toFixed(4)} NPR</p>
                      {hasChanged && (
                        <span className={cn(
                          "text-[10px] font-bold flex items-center justify-end gap-1",
                          isPositive ? "text-emerald-500" : "text-red-500"
                        )}>
                          {isPositive ? <ArrowUp className="w-2.5 h-2.5" /> : <ArrowDown className="w-2.5 h-2.5" />}
                          {Math.abs(pct).toFixed(2)}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="p-6 border rounded-xl bg-emerald-500/5 border-emerald-500/20 mt-8">
        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:text-left">
          <div className="flex items-center justify-center w-12 h-12 rounded-full min-w-12 bg-emerald-500/10 text-emerald-600">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-400">
              {editingPlannedFy ? "Update Planned Year" : "Ready to Create"}
            </h3>
            <p className="mt-1 text-xs text-emerald-700/70 dark:text-emerald-400/60">
              {editingPlannedFy 
                ? `You are about to update the existing planned fiscal year ${yearData.fiscalYear}. All changes will be saved permanently.`
                : `You are about to create the new fiscal year ${yearData.fiscalYear}. This action will initialize all financial policies and exchange rates for the year.`}
            </p>
          </div>
          <Button 
              onClick={onSubmit} 
              className={cn(
                "min-w-[200px] h-11 font-bold transition-all",
                editingPlannedFy ? "bg-primary" : "bg-emerald-600 hover:bg-emerald-700 text-white"
              )}
              disabled={isPending}
          >
            {isPending ? "Processing..." : editingPlannedFy ? "Update Plan" : `Create ${yearData.fiscalYear}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
