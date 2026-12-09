"use client";

// ─────────────────────────────────────────────────────────────────────────────
// ExtraServiceBuilder — the "Service type" field of Create Extra Sale.
//
// It renders the REAL itinerary <DayAccordion/> (the same "Add item" button, type picker, per-type search, global
// search, vehicle / room auto-selection and pricing the itinerary and the New Booking service builder use) against a
// client-only "synthetic" itinerary and ONE day. What comes out is a genuine ItineraryDay — hotel / transport /
// airline / guide / permit / activity selections with their pricing — so the extra sale can be shown in the booking
// Itinerary table exactly like the main itinerary (see bookings/components/ExtraSalesItinerary.tsx).
//
// Several services can be added to the day and each can be removed. A multi-day hotel package (e.g. 2N/3D) adds the
// rest of its days right after, the same way it does on the New Booking page.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from "react";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
import { inventoryApi } from "@/lib/api/vendorApi";
import { expandHotelPackageDays } from "@/lib/package-days";
import { DayAccordion } from "../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
  fetchInventoryVehicleTypes,
} from "../../itinerary/plan/[id]/components/planHelpers";

function emptyDay(dayNumber: number): ItineraryDay {
  return {
    dayNumber,
    title: null,
    activities: [],
    notes: null,
    hotelSelections: [],
    transportSelections: [],
    airlineSelections: [],
    guideSelections: [],
    permitSelections: [],
    activitySelections: [],
    activitySupplierSelections: [],
    images: [],
  };
}

export function ExtraServiceBuilder({
  days,
  onChange,
  groupSize,
  currency = "USD",
}: {
  days: ItineraryDay[];
  onChange: (days: ItineraryDay[]) => void;
  /** Pax count of the sale — sizes vehicles / rooms the same way the itinerary's group size does. */
  groupSize: number;
  currency?: string;
}) {
  const [vehicleTypes, setVehicleTypes] = useState<any[]>([]);
  const [guideRoles, setGuideRoles] = useState<any[]>([]);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<any[]>([]);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [loading, setLoading] = useState(true);

  const [openDays, setOpenDays] = useState<Record<number, boolean>>({ 1: true });
  const [activeDay, setActiveDay] = useState(1);
  const dragDayRef = useRef<number | null>(null);
  const dayRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // The same inventory the itinerary plan page fetches for its DayAccordion — the Add item modal needs it to price
  // and auto-select vehicles and rooms.
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchInventoryVehicleTypes(),
      fetchInventoryGuideRoles(),
      fetchInventoryRoomTypes(),
      inventoryApi.getUSDRate().catch(() => 135),
    ])
      .then(([vTypes, gRoles, rTypes, usdRate]) => {
        if (!alive) return;
        setVehicleTypes(vTypes);
        setGuideRoles(gRoles);
        setInventoryRoomTypes((rTypes ?? []).filter((rt: any) => rt.isActive !== false));
        setNprPerUsd(usdRate ?? 135);
      })
      .catch(() => {
        /* the modals still open; only auto-pricing of vehicles / rooms would be missing */
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // There is always one day to add services to.
  useEffect(() => {
    if (days.length === 0) onChange([emptyDay(1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const size = Math.max(1, Math.floor(groupSize) || 1);
  // Client-only "itinerary" — DayAccordion only reads these fields; none of it is ever saved as an itinerary.
  const syntheticItinerary = {
    id: "service-only",
    title: "Extra Sale",
    groupSize: size,
    hasTourLeader: false,
    tourLeaderCount: 0,
    hasGitFitPricing: true,
    hasAgentPricing: false,
    selectedAgentIds: [] as string[],
    currency,
    isLocked: false,
  } as any;
  const gitFitType: "GIT" | "FIT" = size > 6 ? "GIT" : "FIT";

  function updateDay(updated: ItineraryDay) {
    const replaced = days.map((d) => (d.dayNumber === updated.dayNumber ? updated : d));
    // A hotel item that was just given a multi-day package adds its remaining days right after this one.
    const r = expandHotelPackageDays(replaced, { onlyDayNumbers: [updated.dayNumber] });
    if (!r.changed) {
      onChange(replaced);
      return;
    }
    onChange(r.days as ItineraryDay[]);
    if (r.added > 0) {
      const at = updated.dayNumber;
      setOpenDays((prev) => {
        const next: Record<number, boolean> = { ...prev };
        for (let i = 1; i <= r.added; i++) next[at + i] = true;
        return next;
      });
    }
  }

  function reorderDay(from: number, to: number) {
    if (from === to) return;
    const list = [...days];
    const fi = list.findIndex((d) => d.dayNumber === from);
    const ti = list.findIndex((d) => d.dayNumber === to);
    if (fi < 0 || ti < 0) return;
    const [moved] = list.splice(fi, 1);
    list.splice(ti, 0, moved);
    onChange(list.map((d, i) => ({ ...d, dayNumber: i + 1 })));
  }

  if (loading) {
    return <div className="py-4 text-xs text-slate-400">Loading vendor inventory…</div>;
  }

  return (
    <div className="space-y-2">
      {days.map((day) => (
        <div key={day.dayNumber} style={{ position: "relative" }}>
          <DayAccordion
            day={day}
            itinerary={syntheticItinerary}
            isOpen={!!openDays[day.dayNumber]}
            isActive={activeDay === day.dayNumber}
            onToggle={() => setOpenDays((prev) => ({ ...prev, [day.dayNumber]: !prev[day.dayNumber] }))}
            onActivate={() => setActiveDay(day.dayNumber)}
            onUpdateDay={updateDay}
            onReorderDay={reorderDay}
            vehicleTypes={vehicleTypes}
            guideRoles={guideRoles}
            gitFitType={gitFitType}
            inventoryRoomTypes={inventoryRoomTypes}
            dragDayRef={dragDayRef}
            dayWrapRef={dayRefs}
            nprPerUsd={nprPerUsd}
            selectedAgentNames={[]}
            hideAddImages
            enableItemSearch
          />
        </div>
      ))}
    </div>
  );
}