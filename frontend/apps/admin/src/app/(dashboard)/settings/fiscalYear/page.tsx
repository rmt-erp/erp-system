"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, RefreshCw } from "lucide-react";
import { fiscalYearApi } from "@/lib/api/clientApi";
import { Can } from "@/components/can";
import { useRouter } from "next/navigation";

import { ActiveFiscalYear } from "./components/active-fiscal-year";
import { CalendarConfig } from "./components/calendar-config";
import { PeriodLockGrid } from "./components/period-lock-grid";
import { YearEndRollover } from "./components/year-end-rollover";
import { WorkingDays } from "./components/working-days";
import { HolidaySection } from "./components/holiday-section";
import { ImportFromFiscalYear } from "@/components/ImportFromFiscalYear";
import FiscalYearLoading from "./loading";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

export default function FiscalYearPage() {
  const [selectedFyId, setSelectedFyId] = useState<string | undefined>();
  const router = useRouter();

  const {
    data: years = [],
    isLoading: isYearsLoading,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const activeFy = years.find((y) => y.isActive);
  const fallbackFy = activeFy ?? years[0];

  useEffect(() => {
    if (!years.length) return;
    if (!selectedFyId) {
      setSelectedFyId(fallbackFy?.id);
      return;
    }
    const exists = years.some((y) => y.id === selectedFyId);
    if (!exists) setSelectedFyId(fallbackFy?.id);
  }, [years, selectedFyId, fallbackFy?.id]);

  const viewingFyId = selectedFyId || fallbackFy?.id;
  const viewingFy = years.find((y) => y.id === viewingFyId);

  if (isYearsLoading) return <FiscalYearLoading />;

  if (isError) {
    return (
      <div className="max-w-5xl pb-10 mx-auto">
        <div className="p-6 border rounded-xl bg-destructive/5 border-destructive/20">
          <h2 className="text-base font-semibold">
            Failed to load fiscal years
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Please check your connection and try again.
          </p>
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 px-3 py-2 mt-4 text-sm font-medium border rounded-lg hover:bg-muted"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const hasFiscalYear = !!viewingFyId;

  return (
    <Can
      permissions={["settings.view", "fiscalYear.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback
            mode="inline"
            action="view fiscal year & calendar settings"
          />
        </div>
      }
    >
      <div className="max-w-5xl pb-10 mx-auto space-y-6">
        {/* ── Header ───────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center w-10 h-10 shadow-lg rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 shadow-rose-500/20">
              <CalendarRange className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Fiscal Year & Calendar
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Manage operating calendar, accounting periods, and public
                holidays
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-xs text-muted-foreground">Currently viewing</p>
            <p className="text-sm font-semibold">
              {viewingFy?.name ?? "No fiscal year selected"}
            </p>
            {isFetching && (
              <p className="text-[11px] text-muted-foreground">Syncing…</p>
            )}
          </div>
        </div>

        {/* ── Active Fiscal Year table ──────────────────────────── */}
        <ActiveFiscalYear
          selectedFyId={viewingFyId}
          onSelectFy={setSelectedFyId}
          onShowCreate={() => router.push("/settings/fiscalYear/plan/new")}
        />

        {/* ── No FY yet ─────────────────────────────────────────── */}
        {!hasFiscalYear ? (
          <div className="p-8 text-center border rounded-xl bg-muted/30">
            <h3 className="text-base font-semibold">No fiscal year found</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create your first fiscal year to configure calendar, period lock,
              and holidays.
            </p>
            {/* Users with the granular fiscalYear.manage permission, or blanket settings.manage, can create */}
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              <button
                onClick={() => router.push("/settings/fiscalYear/plan/new")}
                className="px-4 py-2 mt-4 text-sm font-medium border rounded-lg hover:bg-muted"
              >
                Create fiscal year
              </button>
            </Can>
          </div>
        ) : (
          <>
            {/* ── Calendar config ─────────────────────────────────── */}
            <CalendarConfig isFyClosed={!!viewingFy?.isClosed} />

            {/* ── Period lock ─────────────────────────────────────── */}
            <PeriodLockGrid
              fiscalYearId={viewingFyId}
              fyName={viewingFy?.name}
              isFyClosed={!!viewingFy?.isClosed}
            />

            {/* ── Year-end rollover ────────────────────────────────── */}
            <YearEndRollover fiscalYearId={viewingFyId} />

            {/* ── Working days ─────────────────────────────────────── */}
            <WorkingDays
              fiscalYearId={viewingFyId}
              isFyClosed={!!viewingFy?.isClosed}
            />

            {/* ── Public holidays ──────────────────────────────────── */}
            <HolidaySection
              fiscalYearId={viewingFyId}
              fyName={viewingFy?.name}
              isFyClosed={!!viewingFy?.isClosed}
            />

            {/* ── Import from another FY ──────────────────────────── */}
            <ImportFromFiscalYear
              targetFyId={viewingFyId!}
              targetFyName={viewingFy?.name ?? ""}
              years={years}
              isFyClosed={!!viewingFy?.isClosed}
            />
          </>
        )}
      </div>
    </Can>
  );
}