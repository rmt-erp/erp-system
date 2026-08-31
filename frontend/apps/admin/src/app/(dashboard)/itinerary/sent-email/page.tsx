"use client";

import { useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useEmailLogs } from "@/hooks/use-email-logs";
import { EmailLogStatCards } from "./components/EmailLogStatCards";
import { EmailLogFiltersBar } from "./components/EmailLogFiltersBar";
import { EmailLogTable } from "./components/EmailLogTable";
import type { EmailLogFilters } from "@/app/types/email";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

export default function SentEmailsPage() {
  const qc = useQueryClient();

  const [filters, setFilters] = useState<EmailLogFilters>({ page: 1, limit: 20 });

  const { data, isLoading, isFetching } = useEmailLogs(filters);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["email-logs"] });
    qc.invalidateQueries({ queryKey: ["email-logs-stats"] });
  };

  return (
    <Can
      permissions={["itinerary.view", "crm.communications.view"]}
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view sent itinerary emails" />
        </div>
      }
    >
    <div className="min-h-screen bg-background/50">
      <div className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="flex items-center justify-between max-w-6xl px-6 py-4 mx-auto">
          <div className="flex items-center gap-4">
            <div className="flex items-center justify-center w-10 h-10 border rounded-xl bg-primary/10 border-primary/20">
              <Mail className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-foreground">Sent Emails</h1>
              <p className="text-xs text-muted-foreground/80">
                {data ? `${data.total.toLocaleString()} emails sent` : "Loading activity…"}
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
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <main className="max-w-6xl px-6 py-8 mx-auto space-y-6">
        <EmailLogStatCards />
        <EmailLogFiltersBar filters={filters} onChange={setFilters} />
        <EmailLogTable
          data={data}
          isLoading={isLoading}
          filters={filters}
          onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
        />
      </main>
    </div>
    </Can>
  );
}