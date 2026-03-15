"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Briefcase } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { fiscalSettingApi, fiscalYearApi, holidayApi } from "@/lib/api/clientApi";
import { PermissionWrapper } from "@/components/permission-wrapper";
import { useState, useEffect } from "react";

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

  const [workingDays, setWorkingDays] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (serverSettings) {
      setWorkingDays(serverSettings.workingDays ?? [0, 1, 2, 3, 4, 5]);
    }
  }, [serverSettings]);

  const updateSettings = useMutation({
    mutationFn: (days: number[]) => fiscalSettingApi.update({ workingDays: days }),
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

  const toggle = (day: number) => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description: "Working day settings are read-only while viewing a closed fiscal year.",
      });
      return;
    }
    const next = workingDays.includes(day)
      ? workingDays.filter((d) => d !== day)
      : [...workingDays, day].sort((a, b) => a - b);
    setWorkingDays(next);
    setDirty(true);
  };

  const today = new Date();
  const monthYearLabel = format(today, "MMMM yyyy");
  const year = today.getFullYear();
  const month = today.getMonth();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);
  const leadingBlankDays = monthStart.getDay();
  const totalDays = monthEnd.getDate();
  const holidayDateKeys = new Set(
    holidays.map((h) => format(new Date(h.dateAd), "yyyy-MM-dd")),
  );

  return (
    <section className="overflow-hidden border shadow-sm rounded-xl bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-muted">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/10">
            <Briefcase className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Working Days</h2>
            <p className="text-[11px] text-muted-foreground">
              Select office working days (standard: Sun–Fri)
            </p>
          </div>
        </div>
        {isFyClosed && (
          <span className="rounded-md border border-red-500/20 bg-red-500/10 px-2 py-1 text-[10px] font-medium text-red-700 dark:text-red-300">
            FY Closed: Read-only
          </span>
        )}
        {dirty && !isFyClosed && (
          <PermissionWrapper requiredRole="super_admin">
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
          </PermissionWrapper>
        )}
      </div>

      {/* Body */}
      <div className="p-5">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <PermissionWrapper requiredRole="super_admin">
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day) => {
                const isActive = workingDays.includes(day.value);
                return (
                  <Button
                    key={day.value}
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
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {workingDays.length} working day
              {workingDays.length !== 1 ? "s" : ""} per week &middot;{" "}
              {7 - workingDays.length} off
            </p>

            {showCurrentMonthCalendar ? (
              <div className="p-3 mt-4 border rounded-xl bg-muted/20">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
                    Working Calendar
                  </p>
                  <p className="text-xs font-medium text-foreground">{monthYearLabel}</p>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
                  {DAYS.map((d) => (
                    <div key={`head-${d.value}`} className="py-1">
                      {d.label}
                    </div>
                  ))}

                  {Array.from({ length: leadingBlankDays }).map((_, idx) => (
                    <div key={`blank-${idx}`} className="bg-transparent rounded-md h-9" />
                  ))}

                  {Array.from({ length: totalDays }).map((_, index) => {
                    const dayNum = index + 1;
                    const date = new Date(year, month, dayNum);
                    const weekday = date.getDay();
                    const dateKey = format(date, "yyyy-MM-dd");
                    const isWorkingDay = workingDays.includes(weekday);
                    const isSaturday = weekday === 6;
                    const isHoliday = holidayDateKeys.has(dateKey);
                    const isOffDay = !isWorkingDay;

                    return (
                      <div
                        key={`day-${dayNum}`}
                        className={`flex h-9 items-center justify-center rounded-md text-xs font-medium ${
                          isHoliday || isOffDay
                            ? "bg-red-500 text-white"
                            : "bg-background text-foreground"
                        }`}
                        title={
                          isHoliday
                            ? "Holiday"
                            : isOffDay
                              ? isSaturday
                                ? "Saturday (Off day)"
                                : "Off day"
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
                    Off day (from working day setup)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
                    Holiday
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 mt-4 text-xs border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
                Current month calendar preview is shown only for the active fiscal year.
              </div>
            )}
          </PermissionWrapper>
        )}
      </div>
    </section>
  );
}
