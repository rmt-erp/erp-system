"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2, RefreshCw, ArrowRightLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi, yearEndRolloverApi } from "@/lib/api/clientApi";

interface YearEndRolloverProps {
  fiscalYearId?: string;
}

export function YearEndRollover({ fiscalYearId }: YearEndRolloverProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  // ── Data ───────────────────────────────────────────────────────
  const { data: years = [] } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const { data: history = [], isLoading: historyLoading } = useQuery({
    queryKey: ["year-end-rollovers"],
    queryFn: yearEndRolloverApi.getHistory,
  });

  // ── Derived state ──────────────────────────────────────────────
  const [nextFyId, setNextFyId] = useState("");

  const activeFy = years.find((y) => y.isActive);
  const viewedFy = years.find((y) => y.id === fiscalYearId);
  const isPlanningFy = Boolean(
    viewedFy && !viewedFy.isActive && !viewedFy.isClosed,
  );

  const nextFyOptions = useMemo(
    () => years.filter((y) => !y.isClosed && !y.isActive),
    [years],
  );

  const filteredHistory = useMemo(() => {
    if (!fiscalYearId) return history;
    return history.filter((r) => r.nextFiscalYearId === fiscalYearId);
  }, [history, fiscalYearId]);

  useEffect(() => {
    if (!isPlanningFy || !fiscalYearId) {
      setNextFyId("");
      return;
    }
    setNextFyId((prev) => (prev ? prev : fiscalYearId));
  }, [isPlanningFy, fiscalYearId]);

  // ── Mutation ───────────────────────────────────────────────────
  const executeRollover = useMutation({
    mutationFn: () =>
      yearEndRolloverApi.execute({
        fiscalYearId: activeFy!.id,
        nextFiscalYearId: nextFyId,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-years"] });
      qc.invalidateQueries({ queryKey: ["year-end-rollovers"] });
      toast({ title: "Year-end rollover completed" });
      setNextFyId("");
    },
    onError: (e: Error) =>
      toast({
        title: "Rollover failed",
        description: e.message,
        variant: "destructive",
      }),
  });

  const fmtDate = (d: string) => {
    try {
      return format(new Date(d), "dd-MM-yyyy");
    } catch {
      return d;
    }
  };

  // ── Render ─────────────────────────────────────────────────────
  return (
    <section className="rounded-xl border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b bg-muted px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-500/10">
            <ArrowRightLeft className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Year-end rollover</h2>
            <p className="text-[11px] text-muted-foreground">
              Auto-carry receivables & payables balances
            </p>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-5">
        {/* Execute rollover — settings.manage + planning FY only */}
        {isPlanningFy && (
          <Can permissions={["fiscalYear.manage", "settings.manage"]}>
            <div className="rounded-lg border p-4 bg-muted/20">
              <p className="text-sm font-medium mb-1">
                Execute rollover from{" "}
                <span className="text-primary">
                  {activeFy?.name ?? "No active FY"}
                </span>
              </p>
              <p className="text-xs text-muted-foreground mb-3">
                Rollover source is restricted to the active fiscal year only.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="block mb-1 text-xs font-medium text-muted-foreground">
                    Roll forward to
                  </label>
                  <select
                    value={nextFyId}
                    onChange={(e) => setNextFyId(e.target.value)}
                    className="w-full h-9 px-3 text-sm border rounded-lg bg-background"
                  >
                    <option value="">Select next fiscal year…</option>
                    {nextFyOptions.map((fy) => (
                      <option key={fy.id} value={fy.id}>
                        {fy.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  size="sm"
                  onClick={() => executeRollover.mutate()}
                  disabled={!activeFy || !nextFyId || executeRollover.isPending}
                  className="h-9 text-xs gap-1.5"
                >
                  {executeRollover.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Execute rollover
                </Button>
              </div>
              {!activeFy && (
                <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                  Activate a fiscal year first to execute rollover.
                </p>
              )}
            </div>
          </Can>
        )}

        {/* Rollover history — visible to settings.view */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Rollover history
          </p>
          {historyLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : filteredHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No rollovers found for this fiscal year.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">From FY</th>
                    <th className="px-3 py-2 font-medium">To FY</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredHistory.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2 text-muted-foreground">
                        {fmtDate(r.executedAt)}
                      </td>
                      <td className="px-3 py-2">
                        {years.find((y) => y.id === r.fiscalYearId)?.name ??
                          r.fiscalYearId.slice(0, 8)}
                      </td>
                      <td className="px-3 py-2">
                        {years.find((y) => y.id === r.nextFiscalYearId)?.name ??
                          r.nextFiscalYearId.slice(0, 8)}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="secondary" className="text-[10px]">
                          {r.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
