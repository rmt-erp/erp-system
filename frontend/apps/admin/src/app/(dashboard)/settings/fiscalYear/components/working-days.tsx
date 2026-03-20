"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2, Briefcase } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import {
  fiscalSettingApi,
  fiscalYearApi,
  holidayApi,
} from "@/lib/api/clientApi";

const DAYS = [
  { label: "Sun", value: 0 },
  { label: "Mon", value: 1 },
  { label: "Tue", value: 2 },
  { label: "Wed", value: 3 },
  { label: "Thu", value: 4 },
  { label: "Fri", value: 5 },
  { label: "Sat", value: 6 },
];

interface WorkingDaysProps {
  fiscalYearId?: string;
  isFyClosed?: boolean;
}

export function WorkingDays({
  fiscalYearId,
  isFyClosed = false,
}: WorkingDaysProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  // ── Data ───────────────────────────────────────────────────────
  const { data: serverSettings, isLoading } = useQuery({
    queryKey: ["fiscal-settings"],
    queryFn: fiscalSettingApi.get,
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ["holidays", fiscalYearId ?? "all"],
    queryFn: () => holidayApi.getAll(fiscalYearId),
    enabled: !!fiscalYearId,
  });

  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const activeFiscalYearId = fiscalYears.find((fy) => fy.isActive)?.id;
  const showCurrentMonthCalendar = Boolean(
    fiscalYearId && activeFiscalYearId && fiscalYearId === activeFiscalYearId,
  );

  // ── Local state ────────────────────────────────────────────────
  const [workingDays, setWorkingDays] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (serverSettings) {
      setWorkingDays(serverSettings.workingDays ?? [0, 1, 2, 3, 4, 5]);
    }
  }, [serverSettings]);

  // ── Mutation ───────────────────────────────────────────────────
  const updateSettings = useMutation({
    mutationFn: (days: number[]) =>
      fiscalSettingApi.update({ workingDays: days }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-settings"] });
      toast({ title: "Working days updated" });
      setDirty(false);
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to save working days",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Handlers ───────────────────────────────────────────────────
  const toggle = (day: number) => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description:
          "Working day settings are read-only while viewing a closed fiscal year.",
      });
      return;
    }
    const next = workingDays.includes(day)
      ? workingDays.filter((d) => d !== day)
      : [...workingDays, day].sort((a, b) => a - b);
    setWorkingDays(next);
    setDirty(true);
  };

  // ── Calendar helpers ───────────────────────────────────────────
  const today = new Date();
  const monthYearLabel = format(today, "MMMM yyyy");
  const year = today.getFullYear();
  const month = today.getMonth();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);
  const leadingBlanks = monthStart.getDay();
  const totalDays = monthEnd.getDate();
  const holidayDateKeys = new Set(
    holidays.map((h) => format(new Date(h.dateAd), "yyyy-MM-dd")),
  );

  // ── Render ─────────────────────────────────────────────────────
  return (
    <section className="overflow-hidden border shadow-sm rounded-xl bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-muted">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/10">
            <Briefcase className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Working days</h2>
            <p className="text-[11px] text-muted-foreground">
              Select office working days (standard: Sun–Fri)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isFyClosed && (
            <span className="rounded-md border border-red-500/20 bg-red-500/10 px-2 py-1 text-[10px] font-medium text-red-700 dark:text-red-300">
              FY closed: read-only
            </span>
          )}
          {dirty && !isFyClosed && (
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              <Button
                size="sm"
                onClick={() => updateSettings.mutate(workingDays)}
                disabled={updateSettings.isPending}
                className="h-8 text-xs"
              >
                {updateSettings.isPending && (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                )}
                Save
              </Button>
            </Can>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* Day toggles — visible to all, interactive for settings.manage */}
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day) => {
                const isActive = workingDays.includes(day.value);
                return (
                  <Can
                    key={day.value}
                    permissions={["fiscalYear.manage", "settings.manage"]}
                    fallback={
                      // Read-only pill for viewers
                      <span
                        className={`inline-flex h-9 items-center rounded-full px-5 text-xs border ${
                          isActive
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground border-border"
                        }`}
                      >
                        {day.label}
                      </span>
                    }
                  >
                    <Button
                      type="button"
                      variant={isActive ? "default" : "outline"}
                      size="sm"
                      className={`h-9 rounded-full px-5 text-xs ${
                        isActive ? "bg-emerald-500 hover:opacity-90" : ""
                      }`}
                      onClick={() => toggle(day.value)}
                      disabled={isFyClosed}
                    >
                      {day.label}
                    </Button>
                  </Can>
                );
              })}
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              {workingDays.length} working day
              {workingDays.length !== 1 ? "s" : ""} per week ·{" "}
              {7 - workingDays.length} off
            </p>

            {/* Month calendar preview */}
            {showCurrentMonthCalendar ? (
              <div className="p-3 mt-4 border rounded-xl bg-muted/20">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
                    Working calendar
                  </p>
                  <p className="text-xs font-medium text-foreground">
                    {monthYearLabel}
                  </p>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
                  {DAYS.map((d) => (
                    <div key={`head-${d.value}`} className="py-1">
                      {d.label}
                    </div>
                  ))}

                  {Array.from({ length: leadingBlanks }).map((_, idx) => (
                    <div key={`blank-${idx}`} className="rounded-md h-9" />
                  ))}

                  {Array.from({ length: totalDays }).map((_, index) => {
                    const dayNum = index + 1;
                    const date = new Date(year, month, dayNum);
                    const weekday = date.getDay();
                    const dateKey = format(date, "yyyy-MM-dd");
                    const isWorking = workingDays.includes(weekday);
                    const isHoliday = holidayDateKeys.has(dateKey);
                    const isOff = !isWorking;

                    return (
                      <div
                        key={`day-${dayNum}`}
                        className={`flex h-9 items-center justify-center rounded-md text-xs font-medium ${
                          isHoliday || isOff
                            ? "bg-red-500 text-white"
                            : "bg-background text-foreground"
                        }`}
                        title={
                          isHoliday
                            ? "Holiday"
                            : isOff
                              ? "Off day"
                              : "Working day"
                        }
                      >
                        {dayNum}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
                    Off day / holiday
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 mt-4 text-xs border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
                Current month calendar preview is shown only for the active
                fiscal year.
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
