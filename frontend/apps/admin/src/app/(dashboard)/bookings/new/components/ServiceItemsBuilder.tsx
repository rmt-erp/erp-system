"use client";

// ─────────────────────────────────────────────────────────────────────────────
// ServiceItemsBuilder
//
// The "Add Service/Vendor" side of the reversed /bookings/new flow. Lets the
// office build a booking purely from hotel/transport/airline/guide/permit/
// activity/activity-supplier items — no source itinerary at all — using the
// EXACT SAME "Add Item" popup and pricing/vehicle/room logic as the
// itinerary plan page's Day Accordion (TypePickerModal → ItemSearchModal →
// optionally ActivitySupplierRateModal). This isn't a reimplementation: it
// renders the real <DayAccordion/> component against a client-only
// "synthetic" itinerary + one or more synthetic days, since DayAccordion
// only ever reads `itinerary.groupSize`/`hasTourLeader`/etc. and a `day` —
// it never requires a real saved Itinerary row underneath.
//
// The days built here are hoisted to the parent (onChange) exactly in
// ItineraryDay[] shape, ready to send as `customDays` on
// CreateBookingFromItineraryDto — the backend, PricingSheet and
// buildCostingLinesFromPricing all only ever read itinerary.days/groupSize,
// so nothing downstream needs to know these days didn't come from a real
// itinerary.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Layers } from "lucide-react";
import { ItineraryDay } from "@/lib/api/itineraryApi";
import { DayAccordion } from "../../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
} from "../../../itinerary/plan/[id]/components/planHelpers";
import { inventoryApi } from "@/lib/api/vendorApi";
import { usePermission } from "@/hooks/use-permission";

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

interface ServiceItemsBuilderProps {
  days: ItineraryDay[];
  onChange: (days: ItineraryDay[]) => void;
  /** Pax size collected on the Booking Details step — drives vehicle/room auto-selection sizing, same as itinerary.groupSize does on the plan page. */
  groupSize: number;
  hasTourLeader?: boolean;
  tourLeaderCount?: number;
  currency?: string;
}

export function ServiceItemsBuilder({
  days,
  onChange,
  groupSize,
  hasTourLeader = false,
  tourLeaderCount = 0,
  currency = "USD",
}: ServiceItemsBuilderProps) {
  const [vehicleTypes, setVehicleTypes] = useState<any[]>([]);
  const [guideRoles, setGuideRoles] = useState<any[]>([]);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<any[]>([]);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [loading, setLoading] = useState(true);

  const [openDays, setOpenDays] = useState<Record<number, boolean>>({ 1: true });
  const [activeDay, setActiveDay] = useState(1);
  const dragDayRef = useRef<number | null>(null);
  const dayRefs = useRef<Record<number, HTMLDivElement | null>>({});
  // Deleting a day here is Super Admin / Admin / Administrator only, same
  // rule as the itinerary plan page's per-day delete — see
  // ADMIN_TIER_IMPLIED_PERMISSIONS in store/auth.store.ts.
  const canDeleteDay = usePermission("itinerary.deleteDay");

  // Same inventory (vehicle types, guide roles, room types, USD rate) the
  // itinerary plan page fetches for its own DayAccordion instances — the Add
  // Item modal needs these to price/auto-select vehicles and rooms exactly
  // the same way for a service-only booking.
  useEffect(() => {
    Promise.all([
      fetchInventoryVehicleTypes(),
      fetchInventoryGuideRoles(),
      fetchInventoryRoomTypes(),
      inventoryApi.getUSDRate().catch(() => 135),
    ])
      .then(([vTypes, gRoles, rTypes, usdRate]) => {
        setVehicleTypes(vTypes);
        setGuideRoles(gRoles);
        setInventoryRoomTypes((rTypes ?? []).filter((rt: any) => rt.isActive !== false));
        setNprPerUsd(usdRate ?? 135);
      })
      .finally(() => setLoading(false));
  }, []);

  // Ensure there's always at least one day to add items to.
  useEffect(() => {
    if (days.length === 0) onChange([emptyDay(1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Synthetic, client-only "itinerary" — DayAccordion only ever reads these
  // fields (never itinerary.id as anything but a comment-thread key, and
  // never expects it to resolve to a real backend row).
  const syntheticItinerary = {
    id: "service-only",
    title: "Service Booking",
    groupSize: Math.max(1, groupSize || 1),
    hasTourLeader,
    tourLeaderCount,
    hasGitFitPricing: true,
    hasAgentPricing: false,
    selectedAgentIds: [] as string[],
    currency,
    isLocked: false,
  } as any;

  const gitFitType: "GIT" | "FIT" = syntheticItinerary.groupSize > 6 ? "GIT" : "FIT";

  function updateDay(updated: ItineraryDay) {
    onChange(days.map((d) => (d.dayNumber === updated.dayNumber ? updated : d)));
  }

  function reorderDay(fromDayNumber: number, toDayNumber: number) {
    if (fromDayNumber === toDayNumber) return;
    const list = [...days];
    const fi = list.findIndex((d) => d.dayNumber === fromDayNumber);
    const ti = list.findIndex((d) => d.dayNumber === toDayNumber);
    if (fi < 0 || ti < 0) return;
    const [moved] = list.splice(fi, 1);
    list.splice(ti, 0, moved);
    onChange(list.map((d, i) => ({ ...d, dayNumber: i + 1 })));
  }

  function addDay() {
    const nextNum = days.length + 1;
    onChange([...days, emptyDay(nextNum)]);
    setOpenDays((prev) => ({ ...prev, [nextNum]: true }));
    setActiveDay(nextNum);
  }

  function removeDay(dayNumber: number) {
    const remaining = days.filter((d) => d.dayNumber !== dayNumber);
    onChange(remaining.map((d, i) => ({ ...d, dayNumber: i + 1 })));
  }

  if (loading) {
    return (
      <div style={{ padding: "32px 0", textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
        Loading vendor inventory…
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          <Layers size={13} /> {days.length} day{days.length !== 1 ? "s" : ""} of services
        </div>
        <button
          type="button"
          onClick={addDay}
          style={{
            display: "flex", alignItems: "center", gap: 6, padding: "7px 12px",
            borderRadius: 9, border: "1px solid #E2E8F0", background: "#fff",
            color: "#1D4ED8", fontSize: 12, fontWeight: 700, cursor: "pointer",
          }}
        >
          <Plus size={13} /> Add Day
        </button>
      </div>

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
          />
          {canDeleteDay && days.length > 1 && (
            <button
              type="button"
              onClick={() => removeDay(day.dayNumber)}
              title="Remove this day"
              style={{
                position: "absolute", top: 10, right: 44, zIndex: 5,
                display: "flex", alignItems: "center", justifyContent: "center",
                width: 26, height: 26, borderRadius: 8, border: "1px solid #FEE2E2",
                background: "#FFF1F2", color: "#E11D48", cursor: "pointer",
              }}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}