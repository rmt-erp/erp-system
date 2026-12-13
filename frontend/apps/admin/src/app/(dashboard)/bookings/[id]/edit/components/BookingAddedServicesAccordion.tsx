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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { addDays, format } from "date-fns";
import { dayDateOffset } from "@/lib/booking-nights";
import { PackagePlus, CalendarPlus, Trash2, X } from "lucide-react";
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

/**
 * What the "Add Day" dialog hands back to the page.
 *  - position: the 1-based day number the new day takes. Every day from that
 *    number onwards moves one day later.
 *  - dateMode: how the Travel Dates should follow —
 *      "before-start" → departure date moves one day earlier (new day is Day 1),
 *      "shift"        → return date moves one day later,
 *      "none"         → dates are left alone (used when dates are not set, or do
 *                       not yet cover every day, so a date can't be trusted).
 */
export interface InsertDayRequest {
  position: number;
  dateMode: "before-start" | "shift" | "none";
}

interface DaySlot {
  key: string;
  position: number;
  dateMode: InsertDayRequest["dateMode"];
  date: Date | null;
  title: string;
  hint: string;
}

const fmtLong = (d: Date) => format(d, "EEE, d MMM yyyy");
const fmtIso = (d: Date) => format(d, "yyyy-MM-dd");

function AddDayDialog({
  dayCount,
  dep,
  ret,
  onCancel,
  onConfirm,
}: {
  dayCount: number;
  dep: Date | null;
  ret: Date | null;
  onCancel: () => void;
  onConfirm: (req: InsertDayRequest) => void;
}) {
  // Date-driven only when the travel dates cover exactly the days shown —
  // otherwise a date can't be mapped to a day reliably, so we fall back to
  // choosing by position.
  const dateAware =
    !!dep && !!ret && Math.round((ret.getTime() - dep.getTime()) / 86400000) + 1 === dayCount;

  const slots = useMemo<DaySlot[]>(() => {
    const out: DaySlot[] = [];
    if (dateAware && dep && ret) {
      const before = addDays(dep, -1);
      out.push({
        key: "start",
        position: 1,
        dateMode: "before-start",
        date: before,
        title: `${fmtLong(before)} — before the trip starts`,
        hint: `Becomes Day 1 and moves the departure date to ${fmtLong(before)}. Every existing day keeps its date (Day 1 becomes Day 2, and so on).`,
      });
      for (let k = 1; k <= dayCount; k++) {
        const d = addDays(dep, k - 1);
        out.push({
          key: `d${k}`,
          position: k,
          dateMode: "shift",
          date: d,
          title: k === 1 ? `${fmtLong(d)} — on the departure date` : fmtLong(d),
          hint: `Becomes Day ${k}. Day ${k}${k < dayCount ? `–${dayCount}` : ""} move one day later and the return date becomes ${fmtLong(addDays(ret, 1))}.`,
        });
      }
      const after = addDays(ret, 1);
      out.push({
        key: "end",
        position: dayCount + 1,
        dateMode: "shift",
        date: after,
        title: `${fmtLong(after)} — after the last day`,
        hint: `Becomes Day ${dayCount + 1} and extends the return date to ${fmtLong(after)}. No existing day moves.`,
      });
    } else {
      for (let k = 1; k <= dayCount; k++) {
        out.push({
          key: `d${k}`,
          position: k,
          dateMode: "none",
          date: null,
          title: `Before Day ${k}`,
          hint: `Becomes Day ${k}. Day ${k}${k < dayCount ? `–${dayCount}` : ""} move one day later. Travel dates are not changed.`,
        });
      }
      out.push({
        key: "end",
        position: dayCount + 1,
        dateMode: "none",
        date: null,
        title: `After Day ${dayCount}`,
        hint: `Becomes Day ${dayCount + 1}. No existing day moves. Travel dates are not changed.`,
      });
    }
    return out;
  }, [dateAware, dep, ret, dayCount]);

  // Default to "after the last day" — the same thing the old button did.
  const [selectedKey, setSelectedKey] = useState<string>("end");
  const selected = slots.find((s) => s.key === selectedKey) ?? slots[slots.length - 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const minIso = dateAware && dep ? fmtIso(addDays(dep, -1)) : undefined;
  const maxIso = dateAware && ret ? fmtIso(addDays(ret, 1)) : undefined;

  return (
    <div
      onClick={onCancel}
      style={{
        position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a day"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff", borderRadius: 16, width: "100%", maxWidth: 480, maxHeight: "90vh",
          display: "flex", flexDirection: "column", boxShadow: "0 20px 50px rgba(15,23,42,0.25)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "16px 18px 10px" }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>Add a day</div>
            <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 2 }}>
              {dateAware
                ? "Pick the date the new day should fall on — at the start, anywhere in the middle, or after the last day."
                : "Pick where the new day goes. Set both travel dates (covering every day) to choose by date instead."}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            style={{ border: "none", background: "transparent", color: "#94A3B8", cursor: "pointer", padding: 2 }}
          >
            <X size={16} />
          </button>
        </div>

        {dateAware && (
          <div style={{ padding: "0 18px 10px" }}>
            <label style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 5 }}>
              Date of the new day
            </label>
            <input
              type="date"
              min={minIso}
              max={maxIso}
              value={selected?.date ? fmtIso(selected.date) : ""}
              onChange={(e) => {
                const match = slots.find((s) => s.date && fmtIso(s.date) === e.target.value);
                if (match) setSelectedKey(match.key);
              }}
              style={{
                width: "100%", height: 38, borderRadius: 10, border: "1px solid #E2E8F0",
                padding: "0 10px", fontSize: 13, color: "#0F172A", outline: "none", boxSizing: "border-box",
              }}
            />
          </div>
        )}

        <div style={{ padding: "0 18px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
          {slots.map((slot) => {
            const on = slot.key === selected?.key;
            return (
              <button
                key={slot.key}
                type="button"
                onClick={() => setSelectedKey(slot.key)}
                style={{
                  display: "flex", alignItems: "center", gap: 10, textAlign: "left", cursor: "pointer",
                  borderRadius: 10, padding: "8px 10px",
                  border: on ? "1px solid #93C5FD" : "1px solid #E2E8F0",
                  background: on ? "#EFF6FF" : "#fff",
                }}
              >
                <span
                  style={{
                    width: 14, height: 14, borderRadius: 999, flexShrink: 0,
                    border: on ? "4px solid #2563EB" : "1.5px solid #CBD5E1", background: "#fff", boxSizing: "border-box",
                  }}
                />
                <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 600, color: "#0F172A" }}>{slot.title}</span>
                <span
                  style={{
                    fontSize: 9.5, fontWeight: 800, color: on ? "#1D4ED8" : "#64748B", background: on ? "#DBEAFE" : "#F1F5F9",
                    padding: "3px 8px", borderRadius: 999, textTransform: "uppercase", letterSpacing: "0.04em", flexShrink: 0,
                  }}
                >
                  New Day {slot.position}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ padding: "10px 18px 0", fontSize: 11.5, color: "#475569", minHeight: 34 }}>{selected?.hint}</div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "12px 18px 16px" }}>
          <button
            type="button"
            onClick={onCancel}
            style={{ fontSize: 12, fontWeight: 700, color: "#475569", background: "#F1F5F9", border: "none", borderRadius: 8, padding: "8px 14px", cursor: "pointer" }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => selected && onConfirm({ position: selected.position, dateMode: selected.dateMode })}
            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#fff", background: "#2563EB", border: "none", borderRadius: 8, padding: "8px 14px", cursor: "pointer" }}
          >
            <CalendarPlus size={12} /> Add Day {selected?.position}
          </button>
        </div>
      </div>
    </div>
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
  /** Appends one more day past the current last day. Still used by the New Booking page and the "no days yet" state. */
  onAddDay: () => void;
  /**
   * When provided, "Add Day" opens a dialog to choose WHERE the new day goes
   * (start / middle / end, by date) and calls this with the choice instead of
   * `onAddDay`. Omit to keep the original one-click append behaviour.
   */
  onInsertDay?: (req: InsertDayRequest) => void;
  /** Day numbers (current numbering) that are blank days inserted in the middle of the original itinerary — badged "New day". */
  insertedDayNumbers?: number[];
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
  onInsertDay,
  insertedDayNumbers,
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
  const [showAddDay, setShowAddDay] = useState(false);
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
    const day = addedDays[dayNumber] as any;
    if (ret && dayNumber === lastDayNumber && day?._nightExtension !== "post") return ret;
    return addDays(dep, dayDateOffset(day, dayNumber));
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

  const insertedSet = new Set(insertedDayNumbers ?? []);

  // Dialog confirmed: shift the open/active bookkeeping to follow the days
  // that just moved later, open the new day, then let the page do the real work.
  function confirmInsertDay(req: InsertDayRequest) {
    const p = req.position;
    setShowAddDay(false);
    setOpenDays((prev) => {
      const next: Record<number, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        const n = Number(k);
        next[n >= p ? n + 1 : n] = v;
      }
      next[p] = true;
      return next;
    });
    setActiveDay((prev) => (prev !== null && prev >= p ? prev + 1 : prev));
    onInsertDay?.(req);
  }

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
        const isNewDay = dayNumber > originalMaxDay || insertedSet.has(dayNumber);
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
              bookingFlightFields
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
              hideAddImages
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
            onClick={() => (onInsertDay ? setShowAddDay(true) : onAddDay())}
            style={{
              display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700,
              color: "#1D4ED8", background: "#EFF6FF", border: "1px solid #DBEAFE",
              borderRadius: 8, padding: "7px 12px", cursor: "pointer",
            }}
          >
            <CalendarPlus size={12} /> {onInsertDay ? "Add Day" : `Add Day ${dayNumbers.length + 1}`}
          </button>
        </div>
      </div>
      {onInsertDay && showAddDay && (
        <AddDayDialog
          dayCount={dayNumbers.length}
          dep={dep}
          ret={ret}
          onCancel={() => setShowAddDay(false)}
          onConfirm={confirmInsertDay}
        />
      )}
    </div>
  );
}