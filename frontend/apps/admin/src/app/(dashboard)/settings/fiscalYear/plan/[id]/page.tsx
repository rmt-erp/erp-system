"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronRight,
  ChevronLeft,
  CalendarDays,
  ArrowLeftRight,
  Scale,
  ClipboardList,
  Info,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi } from "@/lib/api/clientApi";
import { formatDateForDisplay } from "@/lib/date-format";
import { cn } from "@/lib/utils";

interface FiscalYearData {
  fiscalYear: string;
  startDate: string;
  endDate: string;
  dateDisplayFormat: string;
}

interface ExchangeRate {
  currency: string;
  code: string;
  flag: string;
  previousRate: number;
  rate: number;
}

interface FinancePolicyData {
  tdsRate: string;
  vatRate: string;
  paymentTerms: string;
  defaultCommission: string;
  invoicePrefix: string;
  receiptPrefix: string;
  budgetRef: string;
  exRef: string;
}

const STEPS = [
  { id: 1, label: "Year Dates", icon: CalendarDays },
  { id: 2, label: "Exchange Rates", icon: ArrowLeftRight },
  { id: 3, label: "Finance Policy", icon: Scale },
  { id: 4, label: "Review", icon: ClipboardList },
] as const;

function currentFiscalYearLabel() {
  const year = new Date().getFullYear();
  return `${year}/${String(year + 1).slice(-2)}`;
}

function toDateOnly(value: string | null) {
  if (!value) return "";
  return value.includes("T") ? value.split("T")[0] : value;
}

function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {STEPS.map((step, idx) => {
        const done = currentStep > step.id;
        const active = currentStep === step.id;
        return (
          <div key={step.id} className="flex items-center gap-2">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full border text-sm font-medium transition-all",
                  done && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                  active && "border-primary/30 bg-primary/15 text-primary",
                  !done && !active && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="w-4 h-4" /> : step.id}
              </div>
              <span
                className={cn(
                  "text-sm font-medium",
                  active ? "text-foreground" : done ? "text-muted-foreground" : "text-muted-foreground/80",
                )}
              >
                {step.label}
              </span>
            </div>
            {idx < STEPS.length - 1 && (
              <div
                className={cn(
                  "mx-1 h-px w-8 transition-colors",
                  currentStep > step.id ? "bg-emerald-500/30" : "bg-border",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function StepYearDates({
  data,
  onChange,
}: {
  data: FiscalYearData;
  onChange: (d: FiscalYearData) => void;
}) {
  return (
    <div className="p-6 surface-panel">
      <div className="flex items-center gap-2 pb-4 mb-5 border-b border-border">
        <CalendarDays className="w-5 h-5 text-primary" />
        <div>
          <h2 className="text-base font-semibold text-foreground">New Fiscal Year Dates</h2>
          <p className="text-xs text-muted-foreground">
            {data.fiscalYear} · {formatDateForDisplay(data.startDate) || "-"} {"->"} {formatDateForDisplay(data.endDate) || "-"}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-3 px-4 py-3 mb-6 border rounded-lg border-primary/20 bg-primary/10">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-sm text-muted-foreground">
          This planner runs in demo mode. Date values are editable and used in preview.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Fiscal Year
          </Label>
          <Input
            value={data.fiscalYear}
            onChange={(e) => onChange({ ...data, fiscalYear: e.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Start Date (AD)
          </Label>
          <DatePickerInput
            value={data.startDate}
            onChange={(value) => onChange({ ...data, startDate: value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            End Date (AD)
          </Label>
          <DatePickerInput
            value={data.endDate}
            onChange={(value) => onChange({ ...data, endDate: value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Date Display Format
          </Label>
          <Select
            value={data.dateDisplayFormat}
            onValueChange={(v) => onChange({ ...data, dateDisplayFormat: v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DD-MM-YYYY">DD-MM-YYYY</SelectItem>

            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}

function StepExchangeRates({
  rates,
  onChange,
}: {
  rates: ExchangeRate[];
  onChange: (r: ExchangeRate[]) => void;
}) {
  const updateRate = (idx: number, val: string) => {
    const updated = rates.map((r, i) =>
      i === idx ? { ...r, rate: Number.parseFloat(val) || 0 } : r,
    );
    onChange(updated);
  };

  const pctChange = (r: ExchangeRate) => {
    if (!r.previousRate) return "0.0";
    return (((r.rate - r.previousRate) / r.previousRate) * 100).toFixed(1);
  };

  return (
    <div className="p-6 surface-panel">
      <div className="flex items-center gap-2 pb-4 mb-5 border-b border-border">
        <ArrowLeftRight className="w-5 h-5 text-chart-3" />
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Exchange Rates - {currentFiscalYearLabel()}
          </h2>
          <p className="text-xs text-muted-foreground">Demo simulation only (not persisted to backend).</p>
        </div>
      </div>

      <div className="flex items-start gap-3 px-4 py-3 mb-5 border rounded-lg border-amber-500/25 bg-amber-500/10">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-sm text-muted-foreground">
          Exchange-rate service is not integrated yet. Values entered here are preview-only.
        </p>
      </div>

      <div className="divide-y divide-border">
        {rates.map((r, idx) => {
          const pct = Number(pctChange(r));
          const positive = pct >= 0;
          return (
            <div key={r.code} className="flex flex-wrap items-center gap-4 py-3.5">
              <span className="text-2xl">{r.flag}</span>
              <div className="min-w-[140px]">
                <p className="text-sm font-medium text-foreground">{r.currency}</p>
                <p className="text-[11px] text-muted-foreground">
                  {r.code} · Prev: {r.previousRate.toFixed(2)} NPR
                </p>
              </div>

              <span
                className={cn(
                  "ml-auto min-w-[52px] rounded-full px-2.5 py-0.5 text-center text-xs font-semibold",
                  positive
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-destructive/10 text-destructive",
                )}
              >
                {positive ? "+" : ""}
                {pct}%
              </span>

              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  step="0.01"
                  value={r.rate}
                  onChange={(e) => updateRate(idx, e.target.value)}
                  className="text-right w-28"
                />
                <span className="text-xs whitespace-nowrap text-muted-foreground">
                  NPR per {r.code}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StepFinancePolicy({
  data,
  onChange,
}: {
  data: FinancePolicyData;
  onChange: (d: FinancePolicyData) => void;
}) {
  const field = (
    label: string,
    key: keyof FinancePolicyData,
    hint?: string,
    placeholder?: string,
  ) => (
    <div className="space-y-1.5">
      <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </Label>
      <Input
        value={data[key]}
        placeholder={placeholder}
        onChange={(e) => onChange({ ...data, [key]: e.target.value })}
      />
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );

  return (
    <div className="p-6 surface-panel">
      <div className="flex items-center gap-2 pb-4 mb-6 border-b border-border">
        <Scale className="w-5 h-5 text-chart-5" />
        <h2 className="text-base font-semibold text-foreground">
          Finance Policy - {currentFiscalYearLabel()}
        </h2>
      </div>

      <div className="flex items-start gap-3 px-4 py-3 mb-5 border rounded-lg border-amber-500/25 bg-amber-500/10">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-sm text-muted-foreground">
          Finance policy API is not available yet. This section runs as a demo simulation for planning.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-3">
        {field("TDS Rate (%)", "tdsRate", "Nepal standard: 15%")}
        {field("VAT Rate (%)", "vatRate", "Nepal standard: 13%")}
        {field("Payment Terms (Days)", "paymentTerms")}
      </div>

      <div className="grid grid-cols-1 mt-5 gap-x-6 md:grid-cols-3">
        {field("Default Commission (%)", "defaultCommission")}
      </div>

      <div className="mt-7">
        <p className="mb-4 text-sm font-semibold text-muted-foreground">Document Numbering</p>
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
          {field("Invoice Prefix", "invoicePrefix", undefined, "INV-2025-")}
          {field("Receipt Prefix", "receiptPrefix", undefined, "REC-2025-")}
          {field("Budget Ref", "budgetRef", undefined, "BUD-2025-")}
          {field("EX Ref", "exRef", undefined, "EX-2025-")}
        </div>
      </div>
    </div>
  );
}

function StepReview({
  yearData,
  rates,
  policy,
}: {
  yearData: FiscalYearData;
  rates: ExchangeRate[];
  policy: FinancePolicyData;
}) {
  const row = (label: string, value: string) => (
    <div className="flex items-center justify-between border-b border-border py-2.5 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value}</span>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <div className="p-6 surface-panel">
        <div className="flex items-center gap-2 pb-4 mb-4 border-b border-border">
          <ClipboardList className="w-5 h-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">Review: {yearData.fiscalYear}</h2>
        </div>
        {row("Fiscal Year", yearData.fiscalYear || "-")}
        {row("Start Date", formatDateForDisplay(yearData.startDate) || "-")}
        {row("End Date", formatDateForDisplay(yearData.endDate) || "-")}
        {row("TDS", `${policy.tdsRate || "0"}%`)}
        {row("VAT", `${policy.vatRate || "0"}%`)}
        {row("Payment Terms", `Net ${policy.paymentTerms || "0"} days`)}
        {row("Default Commission", `${policy.defaultCommission || "0"}%`)}
      </div>

      <div className="p-6 surface-panel">
        <div className="flex items-center gap-2 pb-4 mb-4 border-b border-border">
          <ArrowLeftRight className="w-5 h-5 text-chart-3" />
          <h2 className="text-base font-semibold text-foreground">Exchange Rates Preview</h2>
        </div>
        <div className="space-y-1">
          {rates.map((r) => (
            <div
              key={r.code}
              className="flex items-center justify-between border-b border-border py-2.5 last:border-0"
            >
              <div className="flex items-center gap-2">
                <span className="text-lg">{r.flag}</span>
                <span className="text-sm text-muted-foreground">{r.code}</span>
              </div>
              <span className="font-mono text-sm font-medium text-foreground">NPR {r.rate.toFixed(2)}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 px-4 py-3 mt-4 border rounded-lg border-emerald-500/25 bg-emerald-500/10">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
          <p className="text-sm text-muted-foreground">
            Demo simulation ready. Clicking create will simulate success without calling exchange-rate/finance-policy APIs.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function PlanFiscalYearPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [step, setStep] = useState(1);

  const [yearData, setYearData] = useState<FiscalYearData>({
    fiscalYear: currentFiscalYearLabel(),
    startDate: "",
    endDate: "",
    dateDisplayFormat: "DD-MM-YYYY",
  });

  const [rates, setRates] = useState<ExchangeRate[]>([
    { currency: "US Dollar", code: "USD", flag: "US", previousRate: 133.42, rate: 136.0 },
    { currency: "Euro", code: "EUR", flag: "EU", previousRate: 144.28, rate: 148.5 },
    { currency: "British Pound", code: "GBP", flag: "GB", previousRate: 168.54, rate: 172.0 },
    { currency: "Indian Rupee", code: "INR", flag: "IN", previousRate: 1.6, rate: 1.62 },
    { currency: "Australian Dollar", code: "AUD", flag: "AU", previousRate: 86.22, rate: 88.0 },
    { currency: "Chinese Yuan", code: "CNY", flag: "CN", previousRate: 18.4, rate: 19.0 },
  ]);

  const [policy, setPolicy] = useState<FinancePolicyData>({
    tdsRate: "15",
    vatRate: "13",
    paymentTerms: "30",
    defaultCommission: "10",
    invoicePrefix: "INV-2025-",
    receiptPrefix: "REC-2025-",
    budgetRef: "BUD-2025-",
    exRef: "EX-2025-",
  });

  useEffect(() => {
    const name = searchParams.get("name");
    const startDate = toDateOnly(searchParams.get("startDate"));
    const endDate = toDateOnly(searchParams.get("endDate"));
    const stepParam = Number.parseInt(searchParams.get("step") || "", 10);

    setYearData((prev) => ({
      ...prev,
      fiscalYear: name || prev.fiscalYear,
      startDate: startDate || prev.startDate,
      endDate: endDate || prev.endDate,
    }));
    if (stepParam >= 1 && stepParam <= 4) {
      setStep(stepParam);
    }
  }, [searchParams, params?.id]);

  const updateStepInQuery = (nextStep: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("step", String(nextStep));
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const editingPlannedFy = useMemo(() => {
    const current = fiscalYears.find((fy) => fy.id === params?.id);
    return Boolean(current && !current.isActive && !current.isClosed);
  }, [fiscalYears, params?.id]);

  const createFiscalYear = useMutation({
    mutationFn: () =>
      fiscalYearApi.create({
        name: yearData.fiscalYear.trim(),
        startDateAd: yearData.startDate,
        endDateAd: yearData.endDate,
      }),
    onSuccess: (createdFy) => {
      qc.invalidateQueries({ queryKey: ["fiscal-years"] });
      toast({ title: `Created ${createdFy.name}` });
      router.push("/settings/fiscalYear");
    },
    onError: (e: Error) => {
      toast({
        title: "Failed to create fiscal year",
        description: e.message,
        variant: "destructive",
      });
    },
  });

  const isLastStep = step === 4;
  const isFirstStep = step === 1;

  const yearDatesValid = useMemo(() => {
    if (!yearData.fiscalYear.trim() || !yearData.startDate || !yearData.endDate) return false;
    return new Date(yearData.endDate).getTime() > new Date(yearData.startDate).getTime();
  }, [yearData]);

  const canGoNext = step !== 1 || yearDatesValid;

  const handleNext = () => {
    if (!canGoNext) {
      toast({
        title: "Invalid dates",
        description: "Please enter a valid fiscal year name and date range.",
        variant: "destructive",
      });
      return;
    }

    if (!isLastStep) {
      setStep((s) => {
        const nextStep = s + 1;
        updateStepInQuery(nextStep);
        return nextStep;
      });
      return;
    }

    if (editingPlannedFy) {
      toast({
        title: `${yearData.fiscalYear} is still in planning`,
        description: "This plan remains editable until it becomes active.",
      });
      router.push("/settings/fiscalYear");
      return;
    }

    createFiscalYear.mutate();
  };

  return (
    <div className="min-h-screen font-sans bg-background">
      <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-start justify-between max-w-5xl px-6 py-4 mx-auto">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Plan {yearData.fiscalYear}</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">Step {step} of 4 · Demo simulation mode</p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => router.push("/settings/fiscalYear") }>
              Cancel
            </Button>
            {!isFirstStep && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setStep((s) => {
                    const nextStep = Math.max(1, s - 1);
                    updateStepInQuery(nextStep);
                    return nextStep;
                  })
                }
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                Back
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleNext}
              disabled={createFiscalYear.isPending || (step === 1 && !yearDatesValid)}
              className={cn(
                "font-semibold",
                isLastStep ? "bg-emerald-500 text-white hover:bg-emerald-600" : "",
              )}
            >
              {createFiscalYear.isPending ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Creating...
                </>
              ) : isLastStep ? (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5" />
                  {editingPlannedFy
                    ? `Keep ${yearData.fiscalYear} In Planning`
                    : `Create ${yearData.fiscalYear}`}
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="max-w-5xl px-6 pb-4 mx-auto">
          <StepIndicator currentStep={step} />
        </div>
      </div>

      <main className="max-w-5xl px-6 py-8 mx-auto space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-primary/20 bg-primary/10 px-4 py-2.5 text-xs text-primary">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <FlaskConical className="h-3.5 w-3.5" />
            Demo Mode Active
          </span>
          <span className="text-muted-foreground">
            Exchange rates and finance policy are simulated.
          </span>
        </div>

        {step === 1 ? <StepYearDates data={yearData} onChange={setYearData} /> : null}
        {step === 2 ? <StepExchangeRates rates={rates} onChange={setRates} /> : null}
        {step === 3 ? <StepFinancePolicy data={policy} onChange={setPolicy} /> : null}
        {step === 4 ? <StepReview yearData={yearData} rates={rates} policy={policy} /> : null}
      </main>
    </div>
  );
}
