// components/sent-emails/EmailLogFiltersBar.tsx
"use client";

import { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEmailLogStats } from "@/hooks/use-email-logs";
import { cn } from "@/lib/utils";
import {
  EMAIL_DEPARTMENT_META,
  EMAIL_DEPARTMENT_ORDER,
  EmailLogStatus,
  type EmailDepartment,
  type EmailLogFilters,
} from "@/app/types/email";

const STATUS_OPTIONS = [
  { label: "All statuses", value: "all" },
  { label: "Sent", value: EmailLogStatus.SENT },
  { label: "Failed", value: EmailLogStatus.FAILED },
];

interface Props {
  filters: EmailLogFilters;
  onChange: (f: EmailLogFilters) => void;
}

export function EmailLogFiltersBar({ filters, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const { data: stats } = useEmailLogStats();

  const set = (patch: Partial<EmailLogFilters>) =>
    onChange({ ...filters, ...patch, page: 1 });

  const hasActive =
    !!filters.search || !!filters.status || !!filters.department || !!filters.dateFrom || !!filters.dateTo;

  const clear = () => onChange({ page: 1, limit: filters.limit });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search subject, recipient, file name, sender…"
            value={filters.search ?? ""}
            onChange={(e) => set({ search: e.target.value || undefined })}
            className="pl-8 h-[34px] text-sm"
          />
        </div>

        <Select
          value={filters.status ?? "all"}
          onValueChange={(v) => set({ status: v === "all" ? undefined : (v as EmailLogStatus) })}
        >
          <SelectTrigger className="w-[140px] h-[34px] text-sm">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center rounded-lg border border-border overflow-hidden">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOpen((v) => !v)}
            className="gap-1.5 text-xs rounded-none border-0 h-[34px] px-3"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {hasActive && <span className="w-1.5 h-1.5 rounded-full bg-foreground" />}
          </Button>

          {hasActive && (
            <>
              <span className="w-px h-4 bg-border" />
              <Button
                variant="ghost"
                size="sm"
                onClick={clear}
                className="gap-1 text-xs rounded-none border-0 h-[34px] px-2.5 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
                Clear
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Department filter — Reservation (stay), Transport, Flight, Guide, Activity Suppliers, ... */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(["" as const, ...EMAIL_DEPARTMENT_ORDER] as (EmailDepartment | "")[]).map((key) => {
          const active = (filters.department ?? "") === key;
          const count = key === "" ? stats?.total : stats?.byDepartment?.[key] ?? 0;
          // Hide departments that have never sent anything, unless one of them is the active filter.
          if (key !== "" && !active && !count) return null;
          return (
            <button
              key={key || "all"}
              type="button"
              onClick={() => set({ department: key || undefined })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              {key === "" ? "All departments" : EMAIL_DEPARTMENT_META[key].label}
              {count !== undefined && (
                <span className={cn("tabular-nums text-[10px]", active ? "text-primary-foreground/80" : "text-muted-foreground/70")}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {open && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                From
              </label>
              <Input
                type="date"
                value={filters.dateFrom ?? ""}
                onChange={(e) => set({ dateFrom: e.target.value || undefined })}
                className="h-8 text-xs bg-muted/20"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                To
              </label>
              <Input
                type="date"
                value={filters.dateTo ?? ""}
                onChange={(e) => set({ dateTo: e.target.value || undefined })}
                className="h-8 text-xs bg-muted/20"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}