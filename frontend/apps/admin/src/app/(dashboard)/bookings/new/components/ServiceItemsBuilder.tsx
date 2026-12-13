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
import { ItineraryDay, itineraryApi } from "@/lib/api/itineraryApi";
import { DayAccordion } from "../../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
} from "../../../itinerary/plan/[id]/components/planHelpers";
import { inventoryApi } from "@/lib/api/vendorApi";
import { usePermission } from "@/hooks/use-permission";
import { AddPackageDialog } from "../../components/AddPackageDialog";
import { collectPackageIds, insertItineraryAtDay } from "../../[id]/edit/components/booking-days";
import { expandHotelPackageDays } from "@/lib/package-days";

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
  /**
   * Called when a multi-day hotel package (e.g. 2N/3D) picked inside a hotel
   * item added extra days to the list, so the page can move the return date
   * out by the same amount. Not called for anything else.
   */
  onDaysAdded?: (added: number) => void;
}

export function ServiceItemsBuilder({
  days,
  onChange,
  groupSize,
  hasTourLeader = false,
  tourLeaderCount = 0,
  currency = "USD",
  onDaysAdded,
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
  // "Add package" — the day the picker was opened from (null = closed).
  const [pkgDay, setPkgDay] = useState<number | null>(null);
  const [pkgBusy, setPkgBusy] = useState(false);
  const [pkgError, setPkgError] = useState<string | null>(null);
  const pkgCache = useRef<Record<string, any>>({});
  // The latest days, readable after an await (the list may have changed meanwhile).
  const daysRef = useRef<ItineraryDay[]>(days);
  daysRef.current = days;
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
    const replaced = days.map((d) => (d.dayNumber === updated.dayNumber ? updated : d));

    // A hotel item on this day may just have been given a multi-day package
    // (e.g. 2N/3D): its remaining days are added right after this one so the
    // booking covers the whole package (lib/package-days.ts). Only this day
    // is checked, and an already-expanded package is stamped, so nothing is
    // ever added twice.
    const r = expandHotelPackageDays(replaced, { onlyDayNumbers: [updated.dayNumber] });
    if (!r.changed) {
      onChange(replaced);
      return;
    }
    onChange(r.days as ItineraryDay[]);
    if (r.added > 0) {
      const at = updated.dayNumber;
      const added = r.added;
      // Days after this one moved down — keep their open state and show the new days.
      setOpenDays((prev) => {
        const next: Record<number, boolean> = {};
        for (const [k, v] of Object.entries(prev)) {
          const n = Number(k);
          next[n > at ? n + added : n] = v;
        }
        for (let i = 1; i <= added; i++) next[at + i] = true;
        return next;
      });
      onDaysAdded?.(added);
    }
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

  /**
   * Adds a locked itinerary at the day "Add package" was clicked on: its Day 1
   * merges into that day, its other days follow right after it, and the days
   * that were after it move down (see insertItineraryAtDay).
   */
  async function addPackageAt(itineraryId: string) {
    if (pkgDay == null) return;
    const at = pkgDay;
    setPkgBusy(true);
    setPkgError(null);
    try {
      if (!pkgCache.current[itineraryId]) pkgCache.current[itineraryId] = await itineraryApi.get(itineraryId);
      const src = pkgCache.current[itineraryId];
      if (!src?.days?.length) throw new Error(`"${src?.title ?? "That itinerary"}" has no days to add`);
      if (collectPackageIds(daysRef.current).includes(itineraryId)) throw new Error("That itinerary is already on this booking");

      const result = insertItineraryAtDay(daysRef.current, src, at);
      const added = result.added;
      onChange(result.days);

      // Days after the chosen one moved down by `added` — keep their open state, and open the chosen day.
      setOpenDays((prev) => {
        const next: Record<number, boolean> = {};
        for (const [k, v] of Object.entries(prev)) {
          const n = Number(k);
          next[n > at ? n + added : n] = v;
        }
        next[at] = true;
        return next;
      });
      setActiveDay(at);
      setPkgDay(null);
    } catch (e: any) {
      const m = e?.response?.data?.message ?? e?.message ?? "Failed to add that itinerary";
      setPkgError(Array.isArray(m) ? m.join(", ") : String(m));
    } finally {
      setPkgBusy(false);
    }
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
            bookingFlightFields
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
            onAddPackage={(d) => {
              setPkgError(null);
              setPkgDay(d.dayNumber);
            }}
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

      {pkgDay != null && (
        <AddPackageDialog
          dayNumber={pkgDay}
          excludeIds={collectPackageIds(days)}
          busy={pkgBusy}
          error={pkgError}
          onClose={() => setPkgDay(null)}
          onPick={addPackageAt}
        />
      )}
    </div>
  );
}