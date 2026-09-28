"use client";

// ─────────────────────────────────────────────────────────────────────────────
// BookingAddedServicesAccordion
//
// Lets the office add extra hotel/transport/airline/guide/permit/activity/
// activity-supplier items to a booking's days AFTER the booking has already
// been created — e.g. the customer asks for one more transfer or activity
// once the trip is booked. This reuses the EXACT SAME "Add Item" popup and
// pricing/vehicle/room logic as the itinerary plan page's Day Accordion
// (TypePickerModal → ItemSearchModal → optionally ActivitySupplierRateModal)
// by rendering the real <DayAccordion/> component itself — not a
// reimplementation — against one synthetic day per real itinerary day,
// exactly like ServiceItemsBuilder already does for the "Add Service/Vendor"
// side of /bookings/new. See that file's header comment for the same
// rationale.
//
// Each synthetic day here starts EMPTY (or with whatever was already added
// in a previous edit) and only ever holds ADDITIONS — the booking's frozen,
// originally-booked items (shown read-only above, in BookingDayAccordion)
// are never touched by this component. Keeping the two separate is what
// makes the Original vs Updated comparison on the edit page possible: the
// original items always stay exactly as first booked, and everything shown
// here is, by construction, new.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from "react";
import { addDays, format } from "date-fns";
import { PackagePlus, CalendarPlus, Trash2 } from "lucide-react";
import { ItineraryDay } from "@/lib/api/itineraryApi";
import { usePermission } from "@/hooks/use-permission";
import { DayAccordion } from "../../../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
} from "../../../../itinerary/plan/[id]/components/planHelpers";

export function emptyAddedDay(dayNumber: number): ItineraryDay {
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

/** Total number of added items across every selection type for one day. */
export function countAddedItems(day: ItineraryDay | null | undefined): number {
  if (!day) return 0;
  return (
    (day.hotelSelections?.length ?? 0) +
    (day.transportSelections?.length ?? 0) +
    (day.airlineSelections?.length ?? 0) +
    (day.guideSelections?.length ?? 0) +
    (day.permitSelections?.length ?? 0) +
    (day.activitySelections?.length ?? 0) +
    (day.activitySupplierSelections?.length ?? 0)
  );
}

interface BookingAddedServicesAccordionProps {
  /** Used only to key the comment thread for these synthetic days uniquely per booking. */
  bookingId: string;
  /** Real itinerary day numbers this booking covers, in order — may extend past `originalMaxDay` when the trip has been lengthened. */
  dayNumbers: number[];
  /** Highest day number that exists on the ORIGINAL itinerary. Any day number above this is a brand-new day that didn't exist at booking creation. */
  originalMaxDay: number;
  /** yyyy-MM-dd — same date resolution rule as BookingDayAccordion. */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
  /** Current added-items state, keyed by day number. Days with nothing added yet may be omitted. */
  addedDays: Record<number, ItineraryDay>;
  onChange: (dayNumber: number, updated: ItineraryDay) => void;
  /** Appends one more day past the current last day. */
  onAddDay: () => void;
  /** Removes the last day, if `canRemoveLastDay` allows it. */
  onRemoveLastDay: () => void;
  /** Whether the trailing day is a pure manual addition (not implied by the travel dates) and can safely be removed. */
  canRemoveLastDay: boolean;
  /** Deletes any single day (trash icon on the accordion header) and syncs the travel-dates calendar. */
  onDeleteDay?: (dayNumber: number) => void;
  groupSize: number;
  hasTourLeader?: boolean;
  tourLeaderCount?: number;
  hasAgentPricing?: boolean;
  selectedAgentIds?: string[];
  selectedAgentNames?: string[];
  currency?: string;
  nprPerUsd: number;
}

export function BookingAddedServicesAccordion({
  bookingId,
  dayNumbers,
  originalMaxDay,
  departureDate,
  returnDate,
  addedDays,
  onChange,
  onAddDay,
  onRemoveLastDay,
  canRemoveLastDay,
  onDeleteDay,
  groupSize,
  hasTourLeader = false,
  tourLeaderCount = 0,
  hasAgentPricing = false,
  selectedAgentIds = [],
  selectedAgentNames = [],
  currency = "USD",
  nprPerUsd,
}: BookingAddedServicesAccordionProps) {
  const [vehicleTypes, setVehicleTypes] = useState<any[]>([]);
  const [guideRoles, setGuideRoles] = useState<any[]>([]);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [openDays, setOpenDays] = useState<Record<number, boolean>>({});
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const dragDayRef = useRef<number | null>(null);
  const dayRefs = useRef<Record<number, HTMLDivElement | null>>({});
  // Removing a (manually added) trailing day is Super Admin / Admin /
  // Administrator only, same rule as the itinerary plan page's per-day
  // delete — see ADMIN_TIER_IMPLIED_PERMISSIONS in store/auth.store.ts.
  const canDeleteDay = usePermission("itinerary.deleteDay");

  // Same inventory (vehicle types, guide roles, room types) the itinerary
  // plan page fetches for its own DayAccordion instances — needed so the
  // Add Item modal here prices/auto-selects vehicles and rooms exactly the
  // same way it would on the plan page.
  useEffect(() => {
    Promise.all([
      fetchInventoryVehicleTypes(),
      fetchInventoryGuideRoles(),
      fetchInventoryRoomTypes(),
    ])
      .then(([vTypes, gRoles, rTypes]) => {
        setVehicleTypes(vTypes ?? []);
        setGuideRoles(gRoles ?? []);
        setInventoryRoomTypes((rTypes ?? []).filter((rt: any) => rt.isActive !== false));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;
  const lastDayNumber = dayNumbers.length > 0 ? dayNumbers[dayNumbers.length - 1] : null;

  function dateForDay(dayNumber: number): Date | null {
    if (!dep) return null;
    if (ret && dayNumber === lastDayNumber) return ret;
    return addDays(dep, dayNumber - 1);
  }

  // Synthetic, client-only "itinerary" — DayAccordion only ever reads these
  // fields off it (never expects itinerary.id to resolve to a real backend
  // row, same as ServiceItemsBuilder's syntheticItinerary).
  const syntheticItinerary = {
    id: `booking-added-${bookingId}`,
    title: "Additional Services",
    groupSize: Math.max(1, groupSize || 1),
    hasTourLeader,
    tourLeaderCount,
    hasGitFitPricing: true,
    hasAgentPricing,
    selectedAgentIds,
    currency,
    isLocked: false,
  } as any;

  const gitFitType: "GIT" | "FIT" = syntheticItinerary.groupSize > 6 ? "GIT" : "FIT";

  function dayFor(dayNumber: number): ItineraryDay {
    return addedDays[dayNumber] ?? emptyAddedDay(dayNumber);
  }

  function updateDay(updated: ItineraryDay) {
    onChange(updated.dayNumber, updated);
  }

  // Day order here is fixed by the real itinerary underneath — dragging a
  // "day" of additions would desync it from the real day it belongs to, so
  // reordering is intentionally disabled (DayAccordion still shows a drag
  // handle, but dropping never moves anything).
  function reorderDay() {}

  if (loading) {
    return (
      <div style={{ padding: "20px 0", textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
        Loading vendor inventory…
      </div>
    );
  }

  if (dayNumbers.length === 0) {
    return (
      <div style={{ padding: 20, textAlign: "center", color: "#94A3B8", fontSize: 12, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        No days on this booking yet.
        <button
          type="button"
          onClick={onAddDay}
          style={{
            display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700,
            color: "#1D4ED8", background: "#EFF6FF", border: "1px solid #DBEAFE",
            borderRadius: 8, padding: "7px 12px", cursor: "pointer",
          }}
        >
          <CalendarPlus size={12} /> Add Day 1
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {dayNumbers.map((dayNumber) => {
        const date = dateForDay(dayNumber);
        const day = dayFor(dayNumber);
        const addedCount = countAddedItems(addedDays[dayNumber]);
        const isNewDay = dayNumber > originalMaxDay;
        // Give the synthetic day a title that reads clearly as "additions
        // to Day N" (or, for a day past the original itinerary's length,
        // a brand-new day) rather than a plain "Day N" — the real Day N
        // itinerary accordion is shown separately, above, and the two must
        // never look like the same editable thing.
        const labeledDay: ItineraryDay = {
          ...day,
          title:
            day.title ??
            (isNewDay
              ? (date ? `Day ${dayNumber} · ${format(date, "d MMM")} — New day` : `Day ${dayNumber} — New day`)
              : (date ? `Day ${dayNumber} · ${format(date, "d MMM")} — Add services` : `Day ${dayNumber} — Add services`)),
        };

        return (
          <div key={dayNumber} style={{ position: "relative" }}>
            {/* Badges + delete button, right-aligned on the accordion header
                (left of the chevron). The trash button is rendered here — not
                inside DayAccordion — so it always shows, on every day. */}
            <div
              style={{
                position: "absolute", top: 8, right: 44, zIndex: 5,
                display: "flex", alignItems: "center", gap: 8, pointerEvents: "none",
              }}
            >
              {isNewDay && (
                <span
                  style={{
                    fontSize: 9, fontWeight: 800, background: "#EDE9FE", color: "#6D28D9",
                    padding: "3px 8px", borderRadius: 999, textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  New day
                </span>
              )}
              {addedCount > 0 && (
                <span
                  style={{
                    fontSize: 9, fontWeight: 800, background: "#DCFCE7", color: "#15803D",
                    padding: "3px 8px", borderRadius: 999, textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  +{addedCount} added
                </span>
              )}
              {onDeleteDay && dayNumbers.length > 1 && (
                <button
                  type="button"
                  title={`Delete Day ${dayNumber}`}
                  aria-label={`Delete Day ${dayNumber}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const message = isNewDay
                      ? `Remove Day ${dayNumber}? Any items added to this day will be removed and the travel dates will be updated. This can't be undone.`
                      : `Remove Day ${dayNumber} from this booking? The day, any items added to it and its date on the calendar will be removed. This can't be undone.`;
                    if (window.confirm(message)) onDeleteDay(dayNumber);
                  }}
                  style={{
                    pointerEvents: "auto",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    width: 26, height: 26, borderRadius: 8, border: "1px solid #FEE2E2",
                    background: "#FFF1F2", color: "#E11D48", cursor: "pointer", flexShrink: 0,
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <DayAccordion
              day={labeledDay}
              itinerary={syntheticItinerary}
              isOpen={!!openDays[dayNumber]}
              isActive={activeDay === dayNumber}
              onToggle={() => setOpenDays((prev) => ({ ...prev, [dayNumber]: !prev[dayNumber] }))}
              onActivate={() => setActiveDay(dayNumber)}
              onUpdateDay={updateDay}
              onReorderDay={reorderDay}
              vehicleTypes={vehicleTypes}
              guideRoles={guideRoles}
              gitFitType={gitFitType}
              inventoryRoomTypes={inventoryRoomTypes}
              dragDayRef={dragDayRef}
              dayWrapRef={dayRefs}
              nprPerUsd={nprPerUsd}
              selectedAgentNames={selectedAgentNames}
            />
          </div>
        );
      })}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "2px 2px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#94A3B8" }}>
          <PackagePlus size={12} />
          Items added here are new — they're kept separate from what was originally booked, so you can compare both below.
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {canDeleteDay && canRemoveLastDay && (
            <button
              type="button"
              onClick={onRemoveLastDay}
              style={{
                display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700,
                color: "#B91C1C", background: "#FEF2F2", border: "1px solid #FECACA",
                borderRadius: 8, padding: "7px 12px", cursor: "pointer",
              }}
            >
              <Trash2 size={12} /> Remove Day {dayNumbers[dayNumbers.length - 1]}
            </button>
          )}
          <button
            type="button"
            onClick={onAddDay}
            style={{
              display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700,
              color: "#1D4ED8", background: "#EFF6FF", border: "1px solid #DBEAFE",
              borderRadius: 8, padding: "7px 12px", cursor: "pointer",
            }}
          >
            <CalendarPlus size={12} /> Add Day {dayNumbers.length + 1}
          </button>
        </div>
      </div>
    </div>
  );
}