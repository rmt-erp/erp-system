"use client";

// app/settings/audit-logs/page.tsx (or wherever you route it)

import { useState } from "react";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useAuditLogs } from "@/hooks/use-audit-logs";
import { AuditStatCards } from "./components/AuditStatCard";
import { AuditLogFiltersBar } from "./components/AuditLogFiltersBar";
import { AuditLogTable } from "./components/AuditLogTable";
import type { AuditLogFilters } from "@/app/types/audit-log";

export default function AuditLogPage() {
  const qc = useQueryClient();

  const [filters, setFilters] = useState<AuditLogFilters>({
    page: 1,
    limit: 20,
  });

  const { data, isLoading, isFetching } = useAuditLogs(filters);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["audit-logs"] });
    qc.invalidateQueries({ queryKey: ["audit-logs-stats"] });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between max-w-6xl px-6 py-4 mx-auto">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-muted">
              <ShieldCheck className="w-4 h-4 text-foreground" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-foreground">
                Audit Logs
              </h1>
              <p className="text-[11px] text-muted-foreground">
                {data
                  ? `${data.total.toLocaleString()} total events`
                  : "Loading…"}
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={isFetching}
            className="gap-1.5 text-xs"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
      </div>

      <main className="max-w-6xl px-6 py-8 mx-auto space-y-6">
        {/* Stats */}
        <AuditStatCards />

        {/* Filters */}
        <AuditLogFiltersBar filters={filters} onChange={setFilters} />

        {/* Table */}
        <AuditLogTable
          data={data}
          isLoading={isLoading}
          filters={filters}
          onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
        />
      </main>
    </div>
  );
}
