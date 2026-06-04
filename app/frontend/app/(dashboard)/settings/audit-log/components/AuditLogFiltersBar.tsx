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
  { label: "All actions", value: "all" },
  ...Object.values(AuditActionType).map((v) => ({ label: v, value: v })),
];

const ROLE_OPTIONS = [
  { label: "Any role", value: "all" },
  { label: "Admin", value: "super_admin" },
  { label: "Member", value: "member" },
  { label: "Viewer", value: "viewer" },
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
    !!filters.role ||
    !!filters.dateFrom ||
    !!filters.dateTo;

  const clear = () => onChange({ page: 1, limit: filters.limit });

  return (
    <div className="space-y-2">
      {/* Primary bar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search entity, user, ID…"
            value={filters.search ?? ""}
            onChange={(e) => set({ search: e.target.value || undefined })}
            className="pl-8 h-[34px] text-sm"
          />
        </div>

        {/* Action type */}
        <Select
          value={filters.actionType ?? "all"}
          onValueChange={(v) =>
            set({
              actionType: v === "all" ? undefined : (v as AuditActionType),
            })
          }
        >
          <SelectTrigger className="w-[140px] h-[34px] text-sm">
            <SelectValue placeholder="All actions" />
          </SelectTrigger>
          <SelectContent>
            {ACTION_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Filters toggle + active dot + clear — grouped */}
        <div className="flex items-center rounded-lg border border-border overflow-hidden">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOpen((v) => !v)}
            className="gap-1.5 text-xs rounded-none border-0 h-[34px] px-3"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {hasActive && (
              <span className="w-1.5 h-1.5 rounded-full bg-foreground" />
            )}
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

      {/* Advanced panel */}
      {open && (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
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

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Entity type
              </label>
              <Input
                placeholder="e.g. User, Order…"
                value={filters.entityType ?? ""}
                onChange={(e) =>
                  set({ entityType: e.target.value || undefined })
                }
                className="h-8 text-xs bg-muted/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Role
              </label>
              <Select
                value={filters.role ?? "all"}
                onValueChange={(v) =>
                  set({ role: v === "all" ? undefined : v })
                }
              >
                <SelectTrigger className="h-8 text-xs bg-muted/20">
                  <SelectValue placeholder="Any role" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
