"use client";

import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { CalendarRange, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi } from "@/lib/api/clientApi";

type ActiveFiscalYearProps = {
  selectedFyId?: string;
  onSelectFy: (id: string) => void;
  onShowCreate: () => void;
};

export function ActiveFiscalYear({
  selectedFyId,
  onSelectFy,
  onShowCreate,
}: ActiveFiscalYearProps) {
  const router = useRouter();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // ── Mutations ──────────────────────────────────────────────────
  const deleteFy = useMutation({
    mutationFn: (id: string) => fiscalYearApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-years"] });
      toast({ title: "Fiscal year deleted" });
      setConfirmDeleteId(null);
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to delete fiscal year",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Data ───────────────────────────────────────────────────────
  const { data: years = [], isLoading } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  // ── Mutations ──────────────────────────────────────────────────
  const activateFy = useMutation({
    mutationFn: (id: string) => fiscalYearApi.activate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-years"] });
      toast({ title: "Fiscal year activated" });
    },
    onError: (e: Error) =>
      toast({
        title: "Activation failed",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Derived state ──────────────────────────────────────────────
  const activeFy = years.find((y) => y.isActive);

  const plannedFy = useMemo(
    () =>
      [...years]
        .filter((y) => !y.isActive && !y.isClosed)
        .sort(
          (a, b) =>
            new Date(a.startDateAd).getTime() -
            new Date(b.startDateAd).getTime()
        )[0],
    [years]
  );

  const viewingId = selectedFyId || activeFy?.id || years[0]?.id;

  const nextSuggestion = useMemo(() => {
    if (years.length === 0) return null;

    if (plannedFy) {
      return {
        name: plannedFy.name,
        startDate: plannedFy.startDateAd,
        endDate: plannedFy.endDateAd,
        targetId: plannedFy.id,
        isExistingPlan: true,
      };
    }

    const existingNames = new Set(
      years.map((fy) => fy.name.trim().toLowerCase())
    );

    const latestFy = [...years]
      .filter((fy) => !Number.isNaN(new Date(fy.endDateAd).getTime()))
      .sort(
        (a, b) =>
          new Date(b.endDateAd).getTime() - new Date(a.endDateAd).getTime()
      )[0];

    const sourceFy = latestFy || activeFy || years[0];
    if (!sourceFy) return null;

    const start = new Date(sourceFy.startDateAd);
    const end   = new Date(sourceFy.endDateAd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
      return null;

    const nextStart = new Date(start);
    nextStart.setFullYear(start.getFullYear() + 1);
    const nextEnd = new Date(end);
    nextEnd.setFullYear(end.getFullYear() + 1);

    const incrementLabel = (label: string) => {
      const slashYearMatch = label.match(
        /^(.*?)(\d{4})\s*\/\s*(\d{2}|\d{4})(.*)$/
      );
      if (slashYearMatch) {
        const [, prefix, firstYear, secondYear, suffix] = slashYearMatch;
        const nextFirstYear  = String(Number(firstYear) + 1);
        const nextSecondYear =
          secondYear.length === 2
            ? String((Number(secondYear) + 1) % 100).padStart(2, "0")
            : String(Number(secondYear) + 1);
        return `${prefix}${nextFirstYear}/${nextSecondYear}${suffix}`;
      }
      const yearMatch = label.match(/(\d{4})/);
      if (!yearMatch) return `${label} (Planned)`;
      return label.replace(yearMatch[1], String(Number(yearMatch[1]) + 1));
    };

    let candidateName = incrementLabel(sourceFy.name);
    let safeGuard     = 0;
    while (
      existingNames.has(candidateName.trim().toLowerCase()) &&
      safeGuard < 10
    ) {
      candidateName = incrementLabel(candidateName);
      nextStart.setFullYear(nextStart.getFullYear() + 1);
      nextEnd.setFullYear(nextEnd.getFullYear() + 1);
      safeGuard += 1;
    }

    return {
      name: candidateName,
      startDate: nextStart.toISOString().split("T")[0],
      endDate: nextEnd.toISOString().split("T")[0],
      targetId: sourceFy.id,
      isExistingPlan: false,
    };
  }, [activeFy, plannedFy, years]);

  const planButtonLabel = useMemo(() => {
    if (!nextSuggestion?.name) return "Plan";
    if (nextSuggestion.isExistingPlan)
      return `Continue plan ${nextSuggestion.name}`;
    return `Plan ${nextSuggestion.name}`;
  }, [nextSuggestion?.name]);

  // ── Helpers ────────────────────────────────────────────────────
  const fmtDate = (d: string) => {
    try {
      return format(new Date(d), "dd-MM-yyyy");
    } catch {
      return d;
    }
  };

  const lifecycleBadge = (fy: (typeof years)[number]) => {
    if (fy.isClosed) {
      return (
        <Badge
          variant="outline"
          className="border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300"
        >
          Closed
        </Badge>
      );
    }
    if (fy.isActive) {
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        >
          Active
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
      >
        Planned
      </Badge>
    );
  };

  // ── Loading state ──────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8 border rounded-xl bg-card">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────
  return (
    <div className="overflow-hidden border shadow-sm rounded-xl border-border/70 bg-card">
      {/* Header */}
      <div className="flex flex-col gap-4 p-5 bg-muted/50 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 shadow-lg rounded-xl bg-primary shadow-primary/20">
            <CalendarRange className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
              Active fiscal year
            </p>
            <h2 className="text-lg font-bold tracking-tight">
              {activeFy?.name || "No active fiscal year"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {activeFy
                ? `${fmtDate(activeFy.startDateAd)} — ${fmtDate(activeFy.endDateAd)}`
                : "Create one to start accounting periods and calendar workflows."}
            </p>
          </div>
        </div>

        {/* Only settings managers see the action buttons */}
        <Can permissions={["fiscalYear.manage", "settings.manage"]}>
          <div className="flex items-center gap-2">
            {years.length === 0 ? (
              <Button
                size="sm"
                onClick={() => router.push("/settings/fiscalYear/plan/new")}
                className="h-9 gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add FY
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const isExisting = nextSuggestion?.isExistingPlan;
                  const targetId = isExisting ? nextSuggestion.targetId : "new";
                  if (!targetId) return;

                  const params = new URLSearchParams();
                  if (nextSuggestion?.name)
                    params.set("name", nextSuggestion.name);
                  if (nextSuggestion?.startDate)
                    params.set("startDate", nextSuggestion.startDate);
                  if (nextSuggestion?.endDate)
                    params.set("endDate", nextSuggestion.endDate);

                  const query = params.toString();
                  router.push(
                    `/settings/fiscalYear/plan/${encodeURIComponent(targetId)}${
                      query ? `?${query}` : ""
                    }`
                  );
                }}
                className="h-9 gap-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {planButtonLabel}
              </Button>
            )}
          </div>
        </Can>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="text-xs tracking-wide text-left uppercase border-b bg-card text-muted-foreground">
              <th className="px-5 py-3 font-medium">Fiscal year</th>
              <th className="px-5 py-3 font-medium">Date range</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {years.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-5 py-8 text-sm text-center text-muted-foreground"
                >
                  No fiscal years yet. Use Add FY to create your first fiscal
                  year.
                </td>
              </tr>
            ) : (
              years.map((fy) => {
                const isViewing = viewingId === fy.id;

                return (
                  <tr
                    key={fy.id}
                    onClick={() => onSelectFy(fy.id)}
                    className={`cursor-pointer border-b transition-colors ${
                      isViewing ? "bg-primary/5" : "hover:bg-muted/40"
                    }`}
                  >
                    <td className="px-5 py-4 text-sm font-medium text-foreground">
                      <div className="flex items-center gap-2">
                        <span>{fy.name}</span>
                        {isViewing && (
                          <Badge
                            variant="outline"
                            className="border-blue-500/20 bg-blue-500/10 text-[10px] text-blue-700 dark:text-blue-300"
                          >
                            Viewing
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-muted-foreground">
                      {fmtDate(fy.startDateAd)} — {fmtDate(fy.endDateAd)}
                    </td>
                    <td className="px-5 py-4">{lifecycleBadge(fy)}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Switch view */}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 ml-1 text-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectFy(fy.id);
                          }}
                        >
                          {isViewing ? "Viewing" : "Switch view"}
                        </Button>

                        <Can permissions={["fiscalYear.manage", "settings.manage"]}>
                          {/* Activate — only for planned fiscal years */}
                          {!fy.isActive && !fy.isClosed && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 px-2 text-xs text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/10"
                              title="Activate fiscal year"
                              disabled={activateFy.isPending}
                              onClick={(e) => {
                                e.stopPropagation();
                                activateFy.mutate(fy.id);
                              }}
                            >
                              {activateFy.isPending && activateFy.variables === fy.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                "Activate"
                              )}
                            </Button>
                          )}

                          {/* Edit — for planned and active fiscal years (not closed) */}
                          {!fy.isClosed && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 w-8 p-0"
                              title="Edit fiscal year"
                              onClick={(e) => {
                                e.stopPropagation();
                                const params = new URLSearchParams();
                                params.set("name", fy.name);
                                params.set("startDate", fy.startDateAd as unknown as string);
                                params.set("endDate", fy.endDateAd as unknown as string);
                                router.push(
                                  `/settings/fiscalYear/plan/${fy.id}?${params.toString()}`
                                );
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          {/* Delete — only for planned fiscal years */}
                          {!fy.isActive && !fy.isClosed && (
                            confirmDeleteId === fy.id ? (
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                                  Sure?
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  className="h-8 px-2 text-xs"
                                  disabled={deleteFy.isPending}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteFy.mutate(fy.id);
                                  }}
                                >
                                  {deleteFy.isPending ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    "Yes, delete"
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2 text-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(null);
                                  }}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/30"
                                title="Delete fiscal year"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(fy.id);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )
                          )}
                        </Can>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}