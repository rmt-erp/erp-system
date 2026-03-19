// components/audit-log/AuditLogFiltersBar.tsx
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
import { AuditActionType, type AuditLogFilters } from "@/app/types/audit-log";

const ACTION_OPTIONS = [
  { label: "All Actions", value: "all" },
  ...Object.values(AuditActionType).map((v) => ({ label: v, value: v })),
];

interface Props {
  filters: AuditLogFilters;
  onChange: (f: AuditLogFilters) => void;
}

export function AuditLogFiltersBar({ filters, onChange }: Props) {
  const [open, setOpen] = useState(false);

  const set = (patch: Partial<AuditLogFilters>) =>
    onChange({ ...filters, ...patch, page: 1 });

  const hasActive =
    !!filters.search ||
    !!filters.actionType ||
    !!filters.entityType ||
    !!filters.userId ||
    !!filters.dateFrom ||
    !!filters.dateTo;

  const clear = () => onChange({ page: 1, limit: filters.limit });

  return (
    <div className="space-y-3">
      {/* Primary bar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Global search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search entity, user, ID…"
            value={filters.search ?? ""}
            onChange={(e) => set({ search: e.target.value || undefined })}
            className="pl-8 text-sm"
          />
        </div>

        {/* Action type */}
        <Select
          value={filters.actionType ?? ""}
          onValueChange={(v) =>
            set({ actionType: (v as AuditActionType) || undefined })
          }
        >
          <SelectTrigger className="w-[150px] text-sm">
            <SelectValue placeholder="Action" />
          </SelectTrigger>
          <SelectContent>
            {ACTION_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Advanced toggle */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          className="gap-1.5 text-xs"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
          {hasActive && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-[9px] font-bold text-background">
              •
            </span>
          )}
        </Button>

        {hasActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clear}
            className="gap-1 text-xs text-muted-foreground"
          >
            <X className="w-3 h-3" />
            Clear
          </Button>
        )}
      </div>

      {/* Advanced panel */}
      {open && (
        <div className="p-4 border rounded-xl border-border bg-card">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Entity ID
              </label>
              <Input
                placeholder="uuid or slug"
                value={filters.entityId ?? ""}
                onChange={(e) => set({ entityId: e.target.value || undefined })}
                className="text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                User ID
              </label>
              <Input
                placeholder="user uuid"
                value={filters.userId ?? ""}
                onChange={(e) => set({ userId: e.target.value || undefined })}
                className="text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                From
              </label>
              <Input
                type="date"
                value={filters.dateFrom ?? ""}
                onChange={(e) => set({ dateFrom: e.target.value || undefined })}
                className="text-sm"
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
                className="text-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
