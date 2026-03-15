"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange } from "lucide-react";
import { fiscalYearApi } from "@/lib/api/clientApi";

import { ActiveFiscalYear } from "./components/active-fiscal-year";
import { CreateFiscalYearModal } from "./components/create-fy-modal";
import { CalendarConfig } from "./components/calendar-config";
import { PeriodLockGrid } from "./components/period-lock-grid";
import { YearEndRollover } from "./components/year-end-rollover";
import { WorkingDays } from "./components/working-days";
import { HolidaySection } from "./components/holiday-section";
import FiscalYearLoading from "./loading";

export default function FiscalYearPage() {
  const [selectedFyId, setSelectedFyId] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);

  /* Only need the list to resolve the "selected" FY name + default to active */
  const { data: years = [], isLoading: isYearsLoading } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fiscalYearApi.getAll,
  });

  const activeFy = years.find((y) => y.isActive);
  const viewingFyId = selectedFyId || activeFy?.id;
  const viewingFy = years.find((y) => y.id === viewingFyId);

  if (isYearsLoading) {
    return (
      <FiscalYearLoading />
    );
  }

  return (
    <div className="max-w-5xl pb-10 mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center justify-center w-10 h-10 shadow-lg rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 shadow-rose-500/20">
          <CalendarRange className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Fiscal Year & Calendar
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Manage operating calendar, accounting periods, and public holidays
          </p>
        </div>
      </div>

      {/* 1 — Active Fiscal Year */}
      <ActiveFiscalYear
        selectedFyId={viewingFyId}
        onSelectFy={setSelectedFyId}
        onShowCreate={() => setShowCreate(true)}
      />

      {/* 2 — Calendar Config (toggles + DD-MM-YYYY) */}
      <CalendarConfig isFyClosed={!!viewingFy?.isClosed} />

      {/* 3 — Period Lock */}
      <PeriodLockGrid
        fiscalYearId={viewingFyId}
        fyName={viewingFy?.name}
        isFyClosed={!!viewingFy?.isClosed}
      />

      {/* 4 — Year-End Rollover */}
      <YearEndRollover fiscalYearId={viewingFyId} />

      {/* 5 — Working Days */}
      <WorkingDays
        fiscalYearId={viewingFyId}
        isFyClosed={!!viewingFy?.isClosed}
      />

      {/* 6 — Public Holidays */}
      <HolidaySection
        fiscalYearId={viewingFyId}
        fyName={viewingFy?.name}
        isFyClosed={!!viewingFy?.isClosed}
      />

      {/* Create / Edit Modal */}
      <CreateFiscalYearModal
        isOpen={showCreate}
        onClose={() => {
          setShowCreate(false);
        }}
      />
    </div>
  );
}
