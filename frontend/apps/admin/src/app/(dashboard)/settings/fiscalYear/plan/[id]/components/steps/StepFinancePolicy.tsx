"use client";

import { Scale, Info, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { FinancePolicyData } from "@travel-erp/types";
import { cn } from "@/lib/utils";

interface StepFinancePolicyProps {
  data: FinancePolicyData;
  onChange: (policy: FinancePolicyData) => void;
}

export function StepFinancePolicy({ data, onChange }: StepFinancePolicyProps) {
  const validate = (field: keyof FinancePolicyData, value: string) => {
    const num = parseFloat(value);
    if (field === "tdsRate" || field === "vatRate" || field === "defaultCommissionPct") {
      return num >= 0 && num <= 100;
    }
    if (field === "paymentTermsDays") {
      const intVal = parseInt(value, 10);
      return !isNaN(intVal) && intVal >= 0 && String(intVal) === value;
    }
    return true;
  };

  const updateField = (field: keyof FinancePolicyData, value: string) => {
    onChange({ ...data, [field]: value });
  };

  const renderField = (
    label: string,
    field: keyof FinancePolicyData,
    placeholder: string = "0",
    hint?: string
  ) => {
    const value = String(data[field] || "");
    const isValid = validate(field, value);
    
    return (
      <div className="space-y-1.5">
        <Label className={cn(
            "text-[10px] font-semibold uppercase tracking-widest transition-colors ",
            isValid ? "text-muted-foreground" : "text-destructive"
        )}>
          {label}
        </Label>
        <div className="relative">
          <Input
            type="text"
            placeholder={placeholder}
            value={value}
            onChange={(e) => updateField(field, e.target.value)}
            className={cn(
                "h-9 transition-all text-foreground",
                !isValid && "border-destructive focus-visible:ring-destructive pr-10"
            )}
            aria-invalid={!isValid}
          />
          {!isValid && (
            <AlertCircle className="absolute w-4 h-4 -translate-y-1/2 right-3 top-1/2 text-destructive" />
          )}
        </div>
        {hint && !isValid && (
           <p className="text-[10px] font-medium text-destructive animate-in fade-in slide-in-from-top-1">
             {field === "tdsRate" || field === "vatRate" || field === "defaultCommissionPct" ? "Must be 0-100" : "Must be positive integer"}
           </p>
        )}
        {hint && isValid && <p className="text-[10px] text-muted-foreground opacity-70">{hint}</p>}
      </div>
    );
  };

  return (
    <div className="p-6 surface-panel">
      <div className="flex items-center gap-4 pb-4 mb-5 border-b border-border">
        <Scale className="w-5 h-5 text-primary" />
        <h2 className="text-base font-semibold text-foreground">Finance Policy</h2>
      </div>

      <div className="space-y-8">
        <section className="space-y-4">
          <header>
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Financial Controls</h3>
            <p className="text-[10px] text-muted-foreground">Standard tax rates for government compliance</p>
          </header>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {renderField("TDS Rate (%)", "tdsRate", "1.5", "Standard TDS %")}
            {renderField("VAT Rate (%)", "vatRate", "13", "Standard VAT %")}
          </div>
        </section>

        <Separator className="opacity-50" />

        <section className="space-y-4">
          <header>
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Payment Configuration</h3>
            <p className="text-[10px] text-muted-foreground">Default terms for vendor and customer transactions</p>
          </header>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {renderField("Payment Terms (Days)", "paymentTermsDays", "30", "Net payment period")}
            {renderField("Default Commission (%)", "defaultCommissionPct", "10", "Agent commission %")}
          </div>
        </section>

        <Separator className="opacity-50" />

        <section className="space-y-4">
          <header>
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Document Prefixes</h3>
            <p className="text-[10px] text-muted-foreground">Unique identifiers for fiscal year documents</p>
          </header>
          <div className="grid grid-cols-2 gap-5 md:grid-cols-4 lg:grid-cols-4">
            {renderField("Invoice", "invoicePrefix", "INV-")}
            {renderField("Receipt", "receiptPrefix", "REC-")}
            {renderField("Budget", "budgetPrefix", "BUD-")}
            {renderField("Expense / Extra Sales", "extraSalesPrefix", "EX-")}
          </div>
        </section>
      </div>
    </div>
  );
}
