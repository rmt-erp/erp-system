"use client";

import { CalendarDays, Info } from "lucide-react";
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
import { formatDateForDisplay } from "@/lib/date-format";
import { FiscalYearData } from "@travel-erp/types";

interface StepYearDatesProps {
  data: FiscalYearData;
  onChange: (data: FiscalYearData) => void;
  isActiveFy?: boolean;
}

export function StepYearDates({ data, onChange, isActiveFy = false }: StepYearDatesProps) {
  const yearsValid = !!data.fiscalYear?.trim();
  const datesValid =
    !!data.startDate &&
    !!data.endDate &&
    new Date(data.endDate) > new Date(data.startDate);

  return (
    <div className="p-6 surface-panel">
      <div className="flex items-center gap-2 pb-4 mb-5 border-b border-border">
        <CalendarDays className="w-5 h-5 text-primary" />
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Fiscal Year Dates
          </h2>
          <p className="text-xs text-muted-foreground">
            {data.fiscalYear || "Unnamed FY"} ·{" "}
            {formatDateForDisplay(data.startDate) || "-"} {"->"}{" "}
            {formatDateForDisplay(data.endDate) || "-"}
          </p>
        </div>
      </div>

      {isActiveFy ? (
        <div className="flex items-start gap-3 px-4 py-3 mb-6 border rounded-lg border-amber-500/20 bg-amber-500/10">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-sm text-muted-foreground">
            This fiscal year is <strong>active</strong>. The name and dates are
            locked and cannot be changed. You can still update exchange rates
            and financial policy in the next steps.
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-3 px-4 py-3 mb-6 border rounded-lg border-primary/20 bg-primary/10">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm text-muted-foreground">
            Define the name and date range for the new fiscal year. This name will
            be used across the system for identification.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Fiscal Year Name
          </Label>
          <Input
            placeholder="e.g. 2026/27"
            value={data.fiscalYear}
            onChange={(e) => onChange({ ...data, fiscalYear: e.target.value })}
            aria-invalid={!yearsValid}
            className="text-foreground"
            disabled={isActiveFy}
          />
          {!yearsValid && data.fiscalYear !== "" && !isActiveFy && (
            <p className="text-xs text-destructive">
              Fiscal year name is required
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Start Date (AD)
          </Label>
          <DatePickerInput
            value={data.startDate}
            onChange={(value) => onChange({ ...data, startDate: value })}
            className="text-foreground"
            disabled={isActiveFy}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            End Date (AD)
          </Label>
          <DatePickerInput
            value={data.endDate}
            onChange={(value) => onChange({ ...data, endDate: value })}
            className="text-foreground"
            disabled={isActiveFy}
          />
          {!datesValid && data.startDate && data.endDate && !isActiveFy && (
            <p className="text-xs text-destructive">
              End date must be after start date
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Date Display Format
          </Label>
          <Select
            value={data.dateDisplayFormat}
            onValueChange={(v) => onChange({ ...data, dateDisplayFormat: v })}
            disabled={isActiveFy}
          >
            <SelectTrigger className="text-foreground">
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