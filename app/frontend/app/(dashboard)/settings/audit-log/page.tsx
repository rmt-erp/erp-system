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
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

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
    <div className="min-h-screen bg-background/50">
      {/* Header */}
      <Can
        permissions={["settings.view", "audit_log.view"]}
        fallback={
          <div className="flex min-h-[60vh] items-center justify-center p-8">
            <AccessDeniedFallback mode="inline" action="view audit logs" />
          </div>
        }
      >
        <div className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur-md">
          <div className="flex items-center justify-between max-w-6xl px-6 py-4 mx-auto">
            <div className="flex items-center gap-4">
              <div className="flex items-center justify-center w-10 h-10 border rounded-xl bg-primary/10 border-primary/20">
                <ShieldCheck className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-foreground">
                  Audit Logs
                </h1>
                <p className="text-xs text-muted-foreground/80">
                  {data
                    ? `${data.total.toLocaleString()} security events tracked`
                    : "Loading activity…"}
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={isFetching}
              className="gap-2 px-4 text-xs h-9 border-border/60 hover:bg-muted/50"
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
      </Can>
    </div>
  );
}
