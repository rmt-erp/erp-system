"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Unlock, Loader2, ShieldCheck, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { accountingPeriodApi, fiscalSettingApi } from "@/lib/api/clientApi";
import { formatDateForDisplay } from "@/lib/date-format";

interface PeriodLockGridProps {
  fiscalYearId?: string;
  fyName?: string;
  isFyClosed?: boolean;
}

export function PeriodLockGrid({
  fiscalYearId,
  fyName,
  isFyClosed = false,
}: PeriodLockGridProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();

  const autoLockInProgressRef = useRef(false);
  const autoLockProcessedFyRef = useRef<string | null>(null);

  // ── Data ───────────────────────────────────────────────────────
  const queryKey = useMemo(
    () => ["accounting-periods", fiscalYearId ?? ""],
    [fiscalYearId],
  );

  const { data: periods = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => accountingPeriodApi.getByFiscalYear(fiscalYearId!),
    enabled: !!fiscalYearId,
  });

  const { data: fiscalSettings } = useQuery({
    queryKey: ["fiscal-settings"],
    queryFn: fiscalSettingApi.get,
  });

  const isAutoLockEnabled = Boolean(fiscalSettings?.lockPreviousPeriods);

  // ── Local state ────────────────────────────────────────────────
  const [lockingId, setLockingId] = useState<string>();
  const [lockingAll, setLockingAll] = useState(false);

  // ── Mutations ──────────────────────────────────────────────────
  const closePeriod = useMutation({
    mutationFn: ({ id, closedBy }: { id: string; closedBy: string }) =>
      accountingPeriodApi.closePeriod(id, closedBy),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Period locked" });
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to lock period",
        description: e.message,
        variant: "destructive",
      }),
    onSettled: () => setLockingId(undefined),
  });

  const reopenPeriod = useMutation({
    mutationFn: (id: string) => accountingPeriodApi.reopenPeriod(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Period unlocked" });
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to unlock period",
        description: e.message,
        variant: "destructive",
      }),
    onSettled: () => setLockingId(undefined),
  });

  const generatePeriods = useMutation({
    mutationFn: () => accountingPeriodApi.generate(fiscalYearId!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Periods generated" });
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to generate periods",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Handlers ───────────────────────────────────────────────────
  const handleLock = (id: string) => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description:
          "Period lock changes are disabled for closed fiscal years.",
      });
      return;
    }
    setLockingId(id);
    closePeriod.mutate({ id, closedBy: user?.id ?? "system" });
  };

  const handleUnlock = (id: string) => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description:
          "Period lock changes are disabled for closed fiscal years.",
      });
      return;
    }
    setLockingId(id);
    reopenPeriod.mutate(id);
  };

  const handleLockAllPast = async () => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description:
          "All periods are treated as locked in a closed fiscal year.",
      });
      return;
    }
    setLockingAll(true);
    const now = new Date();
    const openPast = periods.filter(
      (p) => p.status === "OPEN" && new Date(p.endDate) < now,
    );
    try {
      for (const p of openPast) {
        await accountingPeriodApi.closePeriod(p.id, user?.id ?? "system");
      }
      qc.invalidateQueries({ queryKey });
      toast({
        title: `${openPast.length} period${openPast.length !== 1 ? "s" : ""} locked`,
      });
    } catch (e: unknown) {
      toast({
        title: "Error locking periods",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLockingAll(false);
    }
  };

  // ── Derived counts ─────────────────────────────────────────────
  const now = new Date();
  const lockedCount = periods.filter((p) => p.status === "CLOSED").length;
  const openCount = periods.filter((p) => p.status === "OPEN").length;
  const displayLockedCount = isFyClosed ? periods.length : lockedCount;
  const displayOpenCount = isFyClosed ? 0 : openCount;
  const currentPeriod = periods.find(
    (p) => new Date(p.startDate) <= now && now <= new Date(p.endDate),
  );
  const pastOpenCount = periods.filter(
    (p) => p.status === "OPEN" && new Date(p.endDate) < now,
  ).length;
  const displayPastOpenCount = isFyClosed ? 0 : pastOpenCount;

  // ── Auto-lock effect ───────────────────────────────────────────
  useEffect(() => {
    if (!fiscalYearId || isFyClosed || isLoading) return;
    if (!isAutoLockEnabled) return;
    if (autoLockProcessedFyRef.current === fiscalYearId) return;
    if (autoLockInProgressRef.current) return;

    const openPast = periods.filter(
      (p) => p.status === "OPEN" && new Date(p.endDate) < new Date(),
    );
    if (openPast.length === 0) {
      autoLockProcessedFyRef.current = fiscalYearId;
      return;
    }

    autoLockInProgressRef.current = true;
    (async () => {
      try {
        for (const period of openPast) {
          await accountingPeriodApi.closePeriod(
            period.id,
            user?.id ?? "system",
          );
        }
        qc.invalidateQueries({ queryKey });
        toast({
          title: `Auto-locked ${openPast.length} past period${
            openPast.length !== 1 ? "s" : ""
          }`,
        });
      } catch (e: unknown) {
        toast({
          title: "Auto-lock failed",
          description: e instanceof Error ? e.message : "Unknown error",
          variant: "destructive",
        });
      } finally {
        autoLockInProgressRef.current = false;
        autoLockProcessedFyRef.current = fiscalYearId;
      }
    })();
  }, [
    periods,
    fiscalYearId,
    isLoading,
    isAutoLockEnabled,
    isFyClosed,
    user?.id,
    qc,
    queryKey,
    toast,
  ]);

  // ── Render ─────────────────────────────────────────────────────
  return (
    <section className="overflow-hidden border shadow-sm rounded-xl bg-card">
      {/* Header */}
      <div className="flex flex-col gap-3 px-5 py-4 border-b sm:flex-row sm:items-center sm:justify-between bg-muted">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/10">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">
              Period lock{fyName ? ` — ${fyName}` : ""}
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {displayLockedCount} locked · {displayOpenCount} open of{" "}
              {periods.length} periods
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="border-sky-500/20 bg-sky-500/10 text-[10px] text-sky-700 dark:text-sky-300"
          >
            <Lock className="mr-0.5 h-2.5 w-2.5" /> {displayLockedCount} locked
          </Badge>
          <Badge variant="secondary" className="text-[10px]">
            <Unlock className="mr-0.5 h-2.5 w-2.5" /> {displayOpenCount} open
          </Badge>
          {!isFyClosed && isAutoLockEnabled && (
            <Badge
              variant="outline"
              className="text-[10px] border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            >
              Auto-lock enabled
            </Badge>
          )}
          {isFyClosed && (
            <Badge variant="destructive" className="text-[10px]">
              FY closed
            </Badge>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : !fiscalYearId ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Select a fiscal year to view periods.
          </p>
        ) : periods.length === 0 ? (
          <div className="py-10 text-center">
            <ShieldCheck className="w-10 h-10 mx-auto text-muted-foreground/40" />
            <p className="mt-3 text-sm text-muted-foreground">
              No accounting periods found.
            </p>
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              <Button
                size="sm"
                className="mt-3"
                onClick={() => generatePeriods.mutate()}
                disabled={generatePeriods.isPending || isFyClosed}
              >
                {generatePeriods.isPending ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                )}
                Generate periods
              </Button>
            </Can>
          </div>
        ) : (
          <>
            {/* Period grid */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {periods.map((p, i) => {
                const isCurrent = currentPeriod?.id === p.id;
                const isLocked = p.status === "CLOSED";
                const isEffectivelyLocked = isFyClosed || isLocked;
                const isPast = new Date(p.endDate) < now;
                const isBusy = lockingId === p.id || lockingAll;

                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      if (isFyClosed) return;
                      if (isLocked) handleUnlock(p.id);
                      else handleLock(p.id);
                    }}
                    disabled={isFyClosed || isBusy}
                    className={`group relative flex flex-col items-center gap-1.5 rounded-xl border-2 px-2 py-3 text-center transition-all ${
                      isCurrent
                        ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
                        : isEffectivelyLocked
                          ? "border-border bg-[#100C08]"
                          : "border-border bg-card hover:border-muted-foreground hover:shadow-sm"
                    } ${!isBusy ? "cursor-pointer" : "cursor-default"}`}
                  >
                    {isBusy ? (
                      <Loader2 className="w-5 h-5 my-2 animate-spin text-muted-foreground" />
                    ) : (
                      <>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span
                          className={`text-xs font-semibold leading-tight ${
                            isEffectivelyLocked ? "text-muted-foreground" : ""
                          }`}
                        >
                          {p.name}
                        </span>
                        <span className="text-[9px] text-muted-foreground">
                          {formatDateForDisplay(p.startDate)} –{" "}
                          {formatDateForDisplay(p.endDate)}
                        </span>
                        <span
                          className={`flex items-center gap-0.5 text-[10px] font-medium mt-0.5 ${
                            isCurrent
                              ? "text-primary"
                              : isEffectivelyLocked
                                ? "text-muted-foreground"
                                : isPast
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {isEffectivelyLocked ? (
                            <>
                              <Lock className="h-2.5 w-2.5" />
                              {isFyClosed ? "Locked (FY closed)" : "Locked"}
                            </>
                          ) : isCurrent ? (
                            <>
                              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                              Current
                            </>
                          ) : isPast ? (
                            <>
                              <Unlock className="h-2.5 w-2.5" /> Unlocked
                            </>
                          ) : (
                            "Open"
                          )}
                        </span>
                      </>
                    )}

                    {/* Hover tooltip */}
                    {!isBusy && (
                      <div className="absolute z-10 flex gap-1 transition-opacity -translate-x-1/2 opacity-0 pointer-events-none -top-10 left-1/2 group-hover:opacity-100">
                        <span className="whitespace-nowrap rounded bg-foreground px-2 py-1 text-[10px] text-background">
                          {isFyClosed
                            ? "FY is closed"
                            : `Click to ${isLocked ? "unlock" : "lock"}`}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              <div className="flex flex-col gap-2 pt-4 mt-4 border-t sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  {isFyClosed
                    ? "This fiscal year is closed. Period operations are locked."
                    : !isAutoLockEnabled
                      ? "Auto-lock of past periods is disabled in fiscal settings."
                      : displayPastOpenCount > 0
                        ? `${displayPastOpenCount} past period${
                            displayPastOpenCount !== 1 ? "s" : ""
                          } still unlocked`
                        : "All past periods are locked"}
                </p>
                {isAutoLockEnabled && displayPastOpenCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleLockAllPast}
                    disabled={lockingAll || isFyClosed}
                    className="h-8 text-xs"
                  >
                    {lockingAll ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Lock className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Lock all past periods
                  </Button>
                )}
              </div>
            </Can>
          </>
        )}
      </div>
    </section>
  );
}
