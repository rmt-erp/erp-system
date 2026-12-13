"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, ArrowRight, Loader2, CheckCircle2, Pencil, Building2, FileText,
  Users, BedDouble, CalendarRange, ClipboardList, ReceiptText, Search,
  MapPin, CalendarDays, Square, Layers, Wrench, Lock, ClipboardCheck,
  ChevronUp, ChevronDown, GripVertical, X, PackagePlus, History, CalendarClock,
  Link2, CheckSquare,
} from "lucide-react";
import { usePermission } from "@/hooks/use-permission";
import { itineraryApi, Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { inventoryApi, InventoryAgentItem, InventoryRoomTypeItem } from "@/lib/api/vendorApi";
import { bookingApi, Booking, BookingStatus, BookingPaxDetail, BookingRoomAssignment } from "@/lib/api/bookingApi";
import { apiClient } from "@/lib/api/client";
import { PricingSheet, buildCostingLinesFromPricing, scaleCostingLinesToGroupTotal } from "../../itinerary/components/PricingSheet";
import { combineItinerariesForBooking, resolveOverlapFlags, CombinedPackageInfo } from "@/lib/booking-package-combine";
import { expandHotelPackageDays } from "@/lib/package-days";
import { DateRangeCalendar } from "./[itineraryId]/components/DateRangeCalendar";
import { BookingDayAccordion } from "./[itineraryId]/components/BookingDayAccordion";
import { PaxDetailsForm, buildEmptyPaxList, resizePaxList } from "./[itineraryId]/components/PaxDetailsForm";
import { collectItineraryFlights, pruneAssignedFlights } from "@/lib/booking-pax-flights";
import { RoomAssignmentSection, buildRoomLabelLookup, pruneRoomAssignments } from "./[itineraryId]/components/RoomAssignmentSection";
import { ServiceItemsBuilder } from "./components/ServiceItemsBuilder";
import { BookingAddedServicesAccordion, countAddedItems, emptyAddedDay } from "../[id]/edit/components/BookingAddedServicesAccordion";
import { ExtendStayControl } from "../[id]/edit/components/ExtendStayControl";
import { shiftIsoDate } from "../[id]/edit/components/booking-days";
import { buildNightDays, clampNights, findStaySourceDay, hotelNamesOf } from "@/lib/booking-nights";
import type { NightKind } from "@/lib/booking-nights";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { useIsReservation } from "@/hooks/use-is-reservation";

// ─────────────────────────────────────────────────────────────────────────────
// /bookings/new — reversed booking creation flow
//
// Step order is now: 1) Booking Details form (agent, file name, pax size,
// travel dates, pax details, room sharing) → 2) Add Items, where the office
// picks EITHER "Select Itinerary" (the original locked-itinerary picker) OR
// "Add Service/Vendor" (build the booking purely from hotel/transport/
// guide/permit/activity/activity-supplier items, via the exact same Add Item
// popup/logic as the itinerary Day Accordion — see ServiceItemsBuilder) →
// 3) Review & Create, showing the same day-by-day recap and Cost Breakdown
// either way before the office commits.
//
// Before any of that, the office first chooses WHICH kind of booking to create
// (see NewBookingPage / BookingTypeChooser at the bottom of this file):
//   • Create Booking — the flow described above, completely unchanged.
//   • Block Booking  — the same three steps, but the details step collects
//     only agent, file name, pax size, travel dates and the number of
//     Single / Double-Twin rooms (no pax details, no room sharing), and the
//     review step has no Cost Breakdown. Everything in between (Select
//     Itinerary / Add Service-Vendor) is shared as-is. See `isBlock` below.
//     A block booking is created WITHOUT a booking ref number — nothing is
//     previewed or shown here. The number is generated later, when the
//     confirmed block booking is amended (where the pax details and room
//     types are also filled in — see AmendTripDetailsModal).
//
// This route only ever creates a NEW booking with the itinerary/items still
// to be decided. Starting a booking from an itinerary's own plan/pricing
// page ("Proceed to Booking") already knows the itinerary and still goes
// straight to /bookings/new/[itineraryId], which is unchanged.
// ─────────────────────────────────────────────────────────────────────────────

type Step = "details" | "items" | "review";
type ItemMode = "itinerary" | "service" | null;

const STATUS_BADGE: Record<Itinerary["status"], string> = {
  draft: "bg-slate-100 text-slate-500",
  confirmed: "bg-emerald-50 text-emerald-600 border border-emerald-200",
  cancelled: "bg-rose-50 text-rose-500 border border-rose-200",
};

// Colors for the small status pill shown against each of an agent's past
// bookings in the "Recent Bookings for This Agent" panel below.
const BOOKING_STATUS_STYLE: Record<BookingStatus, { bg: string; color: string; border: string }> = {
  draft: { bg: "#F1F5F9", color: "#64748B", border: "#E2E8F0" },
  tentative: { bg: "#FEF9C3", color: "#A16207", border: "#FEF08A" },
  confirmed: { bg: "#EFF6FF", color: "#1D4ED8", border: "#DBEAFE" },
  partially_paid: { bg: "#FFF7ED", color: "#C2410C", border: "#FED7AA" },
  fully_paid: { bg: "#F0FDF4", color: "#15803D", border: "#DCFCE7" },
  in_progress: { bg: "#EEF2FF", color: "#4338CA", border: "#E0E7FF" },
  completed: { bg: "#F0FDF4", color: "#15803D", border: "#DCFCE7" },
  cancelled: { bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" },
};

function formatBookingStatusLabel(status: BookingStatus): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr + (dateStr.length <= 10 ? "T00:00:00" : ""));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
}

function generateBookingNumberPreview(): string {
  const yearPrefix = String(new Date().getFullYear() % 1000).padStart(3, "0");
  return `${yearPrefix}QT`;
}

async function fetchNextBookingNumber(travelDate?: string | null): Promise<string | null> {
  try {
    return await bookingApi.previewNextNumber(travelDate ?? undefined);
  } catch (err) {
    console.error("next-number fetch error", err);
    return null;
  }
}

function dayHasItems(day: ItineraryDay | any): boolean {
  return (
    (day?.hotelSelections?.length ?? 0) > 0 ||
    (day?.transportSelections?.length ?? 0) > 0 ||
    (day?.airlineSelections?.length ?? 0) > 0 ||
    (day?.guideSelections?.length ?? 0) > 0 ||
    (day?.permitSelections?.length ?? 0) > 0 ||
    (day?.activitySelections?.length ?? 0) > 0 ||
    (day?.activitySupplierSelections?.length ?? 0) > 0 ||
    (day?.activities?.length ?? 0) > 0
  );
}

function StepLabel({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
      <div style={{ width: 30, height: 30, borderRadius: 9, background: "#EFF6FF", color: "#1D4ED8", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={15} />
      </div>
      <div>
        <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>{title}</div>
        {subtitle && <div style={{ fontSize: 11, color: "#94A3B8" }}>{subtitle}</div>}
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: "#fff", border: "1px solid #F1F5F9", borderRadius: 16, padding: 20,
};
const fieldLabelStyle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase",
  letterSpacing: "0.04em", marginBottom: 6, display: "block",
};
const inputStyle: React.CSSProperties = {
  width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0",
  padding: "0 12px 0 36px", fontSize: 13, color: "#0F172A", outline: "none", boxSizing: "border-box",
};
const plainInputStyle: React.CSSProperties = {
  width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0",
  padding: "0 12px", fontSize: 13, color: "#0F172A", outline: "none", boxSizing: "border-box",
};

function InputWithIcon({ icon: Icon, ...props }: { icon: any } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div style={{ position: "relative" }}>
      <Icon size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
      <input {...props} style={inputStyle} />
    </div>
  );
}

function StepperHeader({ step }: { step: Step }) {
  const steps: { key: Step; label: string; icon: any }[] = [
    { key: "details", label: "Booking Details", icon: Building2 },
    { key: "items", label: "Add Items", icon: Layers },
    { key: "review", label: "Review & Create", icon: ClipboardCheck },
  ];
  const idx = steps.findIndex((s) => s.key === step);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {steps.map((s, i) => {
        const state = i < idx ? "done" : i === idx ? "active" : "todo";
        return (
          <React.Fragment key={s.key}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{
                width: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 10, fontWeight: 800,
                background: state === "todo" ? "#F1F5F9" : "#1D4ED8",
                color: state === "todo" ? "#94A3B8" : "#fff",
              }}>
                {state === "done" ? <CheckCircle2 size={12} /> : i + 1}
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, color: state === "todo" ? "#94A3B8" : "#0F172A" }}>{s.label}</span>
            </div>
            {i < steps.length - 1 && <div style={{ width: 24, height: 1, background: "#E2E8F0" }} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

type BookingType = "standard" | "block";

function NewBookingForm({ bookingType, onBackToChooser }: { bookingType: BookingType; onBackToChooser: () => void }) {
  const router = useRouter();
  // Creating bookings is exclusively a Sales task — Reservation is kept out even by direct URL.
  const isReservation = useIsReservation();
  // Block booking: a room block held for an agent. Same flow, but no pax
  // details / room sharing, no cost breakdown — see the header comment.
  const isBlock = bookingType === "block";

  const [step, setStep] = useState<Step>("details");
  const [itemMode, setItemMode] = useState<ItemMode>(null);

  // ── Booking Details (step 1) ────────────────────────────────────────────
  const [agents, setAgents] = useState<InventoryAgentItem[]>([]);
  const [agentId, setAgentId] = useState<string>("");
  const [bookingFileName, setBookingFileName] = useState("");
  const [paxSize, setPaxSize] = useState<number>(2);
  const [paxList, setPaxList] = useState<BookingPaxDetail[]>(() => buildEmptyPaxList(2));
  const [roomTypes, setRoomTypes] = useState<InventoryRoomTypeItem[]>([]);
  const [rooms, setRooms] = useState<BookingRoomAssignment[]>([]);
  // Block booking only — kept as strings so the office can clear the box
  // while typing; parsed by blockSingleRooms / blockDoubleTwinRooms below.
  const [singleRoomsInput, setSingleRoomsInput] = useState("");
  const [doubleTwinRoomsInput, setDoubleTwinRoomsInput] = useState("");
  const [tourLeaderRoomsInput, setTourLeaderRoomsInput] = useState("");
  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);
  // Lets the office pick one travel day instead of a departure→return range
  // (e.g. a single-day airport transfer or city tour). See DateRangeCalendar's
  // singleDayMode, which sets departureDate === returnDate in one click.
  const [singleDayBooking, setSingleDayBooking] = useState(false);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [vatRate, setVatRate] = useState<number>(13);
  const [bookingNumberPreview, setBookingNumberPreview] = useState<string>(() => generateBookingNumberPreview());
  const [bookingNumberLoading, setBookingNumberLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(true);

  // ── Agent's existing bookings — shown once an agent is chosen ──────────
  const [agentBookings, setAgentBookings] = useState<Booking[]>([]);
  const [agentBookingsLoading, setAgentBookingsLoading] = useState(false);
  const [agentBookingsError, setAgentBookingsError] = useState<string | null>(null);

  // ── Add Items — "Select Itinerary" path ─────────────────────────────────
  const [itinerarySearch, setItinerarySearch] = useState("");
  const [itineraryResults, setItineraryResults] = useState<Itinerary[]>([]);
  const [itineraryListLoading, setItineraryListLoading] = useState(false);
  const [itineraryListError, setItineraryListError] = useState<string | null>(null);
  // Ordered — index 0 is "first", index 1 is "second", etc. Order is
  // significant: it drives the day sequence in the combined itinerary
  // (see combineItinerariesForBooking) and the itineraryIds sent to the
  // backend, so the office can pick several packages and then decide which
  // one the trip actually starts with.
  const [selectedItineraries, setSelectedItineraries] = useState<Itinerary[]>([]);
  // Keyed by itinerary id. When set (true or false) for a package (never
  // meaningful for the first one, since there's nothing before it to overlap
  // with), it's the office's explicit override of whether that package's own
  // day 1 is treated as the SAME calendar day as the previous package's last
  // day (e.g. a 2N/3D package's arrival night starting the evening the
  // previous package's last day already covers) instead of a fresh day after
  // it — see combineItinerariesForBooking's "Overlapping handover days" note.
  // A package with no entry here isn't unset-to-false — it just hasn't been
  // touched yet, so it falls back to the auto-detected suggestion (see
  // `resolveOverlapFlags` / `previewOverlapFlags` below): overlap defaults to
  // on whenever the previous package's last day has no accommodation booked.
  const [overlapWithPrevious, setOverlapWithPrevious] = useState<Record<string, boolean | undefined>>({});
  // Full itinerary detail (with `days`, needed to auto-detect overlap) for
  // every currently-selected package, fetched lazily as packages are added —
  // the search-result rows in `selectedItineraries` are summaries only and
  // don't carry `days`. Populated by the effect below; used purely to
  // preview the auto-suggested toggle state before "Confirm Selection" is
  // clicked, when `confirmItinerarySelection` fetches its own authoritative
  // copy anyway.
  const [itineraryDetailsCache, setItineraryDetailsCache] = useState<Record<string, Itinerary>>({});
  const [itinerary, setItinerary] = useState<any | null>(null); // combined itinerary-shaped object, set once confirmed — its .days keep the ORIGINAL (pre-deletion) day numbers combineItinerariesForBooking assigned; never mutated after confirm
  const [sourceItineraries, setSourceItineraries] = useState<Itinerary[]>([]);
  const [packages, setPackages] = useState<CombinedPackageInfo[]>([]);
  const [itineraryConfirmLoading, setItineraryConfirmLoading] = useState(false);
  const [itineraryConfirmError, setItineraryConfirmError] = useState<string | null>(null);
  const isCombined = sourceItineraries.length > 1;
  // Days the office deleted out of the combined itinerary preview on the
  // Review step (see handleDeleteItineraryDay below) — holds each deleted
  // day's ORIGINAL dayNumber, i.e. the number `itinerary.days` gave it at
  // confirm time, never a renumbered-after-deletion one. Sent through as
  // `deletedDayNumbers` at submit so BookingsService#createFromItineraryPackages
  // drops the exact same day(s) from its own, independent recombination —
  // see that method's matching comment for why this round-trip matters.
  const [deletedDayNumbers, setDeletedDayNumbers] = useState<number[]>([]);
  // How many days multi-day hotel packages (e.g. 2N/3D) have already pushed
  // the return date out by — so confirming the selection again (after going
  // back and changing it) moves the date by the difference only, never twice.
  const packageDaysShiftRef = useRef(0);
  // Deleting a day here is Super Admin / Admin / Administrator only, same
  // rule as the itinerary plan page's per-day delete — see
  // ADMIN_TIER_IMPLIED_PERMISSIONS in store/auth.store.ts.
  const canDeleteItineraryDay = usePermission("itinerary.deleteDay");

  // Keeps itineraryDetailsCache filled in for whatever's currently selected,
  // so the overlap toggle can show its auto-suggested state (and the office
  // can see it) before they even click "Confirm Selection".
  useEffect(() => {
    const missing = selectedItineraries.filter((it) => !itineraryDetailsCache[it.id]);
    if (!missing.length) return;
    let cancelled = false;
    Promise.all(missing.map((it) => itineraryApi.get(it.id).catch(() => null))).then((results) => {
      if (cancelled) return;
      setItineraryDetailsCache((prev) => {
        const next = { ...prev };
        results.forEach((full, i) => { if (full) next[missing[i].id] = full; });
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [selectedItineraries, itineraryDetailsCache]);

  // Best-effort preview of the resolved (auto-detected, manually-overridden
  // where set) overlap flags for the packages currently selected — falls
  // back to the summary row (no `days`, so auto-detect reads as "no overlap")
  // until itineraryDetailsCache finishes loading the full copy for each.
  const previewOverlapFlags = useMemo(
    () => resolveOverlapFlags(
      selectedItineraries.map((it) => itineraryDetailsCache[it.id] ?? it),
      overlapWithPrevious,
    ),
    [selectedItineraries, itineraryDetailsCache, overlapWithPrevious],
  );

  // Extra days/items the office adds on top of the selected itinerary(ies),
  // right here on the Review step, before the booking is even created —
  // same mechanism (and component) as adding services to a booking later on
  // the Edit page. Only used in the "Select Itinerary" path — the "Add
  // Service/Vendor" path already lets the office add/edit anything freely
  // via ServiceItemsBuilder in Step 2.
  const [addedDays, setAddedDays] = useState<Record<number, ItineraryDay>>({});
  // Whole extra days appended past the itinerary's own length (or past
  // whatever the picked travel dates imply), via "+ Add Day" below.
  const [manualExtraDays, setManualExtraDays] = useState(0);
  // Pre night / Post night (see lib/booking-nights.ts): extra nights at the
  // first-day / last-day hotel. `preNights` blank days sit in front of the
  // itinerary (Day 1..preNights; the itinerary's own days shift later — see
  // displayItineraryDays), `postNights` is only a tally so a re-confirmed
  // selection can hand the dates back. The hotel for each night lives in
  // `addedDays` like any other added item.
  const [preNights, setPreNights] = useState(0);
  const [postNights, setPostNights] = useState(0);
  // Days appended at the end of the trip because a hotel item added on this
  // step carries a multi-day package (e.g. 2N/3D) — see handleAddedDayChange.
  // Only a tally, so a re-confirmed selection can hand the dates back.
  const [packageExtraDays, setPackageExtraDays] = useState(0);

  // ── Add Items — "Add Service/Vendor" path ───────────────────────────────
  const [customDays, setCustomDays] = useState<ItineraryDay[]>([]);
  const [bookingTitle, setBookingTitle] = useState("");
  const [bookingDestination, setBookingDestination] = useState("");

  // ── Submit ───────────────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<{ id: string; bookingNumber: string } | null>(null);

  // Load booking-agnostic reference data up front — no itinerary is known
  // yet at this point in the reversed flow.
  useEffect(() => {
    async function load() {
      try {
        const [allAgents, allRoomTypes, nextNumber, financialPolicy] = await Promise.all([
          inventoryApi.getAgents().catch(() => []),
          inventoryApi.listRoomTypes().catch(() => []),
          isBlock ? Promise.resolve(null) : fetchNextBookingNumber(null),
          apiClient.get("/settings/financial-policy").then((r) => r.data).catch(() => null),
        ]);
        setAgents(allAgents ?? []);
        setRoomTypes((allRoomTypes ?? []).filter((rt: InventoryRoomTypeItem) => rt.isActive !== false));
        if (nextNumber) setBookingNumberPreview(nextNumber);
        if (financialPolicy?.vatRate) setVatRate(Number(financialPolicy.vatRate));
        const usdRate = await inventoryApi.getUSDRate().catch(() => 135);
        setNprPerUsd(usdRate ?? 135);
      } finally {
        setDetailsLoading(false);
        setBookingNumberLoading(false);
      }
    }
    load();
  }, []);

  // Fetch this agent's existing bookings whenever the agent selector changes,
  // so the office can see that agent's booking history right away while
  // filling out a new one. Cleared out again for "No agent (direct booking)".
  useEffect(() => {
    if (!agentId) {
      setAgentBookings([]);
      setAgentBookingsError(null);
      setAgentBookingsLoading(false);
      return;
    }
    let cancelled = false;
    setAgentBookingsLoading(true);
    setAgentBookingsError(null);
    bookingApi
      .list({ agentId, limit: 8 })
      .then((res) => {
        if (cancelled) return;
        setAgentBookings(res.data ?? []);
      })
      .catch((e: any) => {
        if (cancelled) return;
        setAgentBookingsError(e?.message ?? "Failed to load this agent's bookings");
      })
      .finally(() => {
        if (!cancelled) setAgentBookingsLoading(false);
      });
    return () => { cancelled = true; };
  }, [agentId]);

  // Debounced itinerary search — mirrors the original picker page.
  useEffect(() => {
    if (step !== "items" || itemMode !== "itinerary") return;
    const handle = setTimeout(() => {
      setItineraryListLoading(true);
      itineraryApi
        // Only this booking's agent's itineraries (matched against each
        // itinerary's selected agents). No agent chosen (direct booking) =
        // no agent filter, same as before.
        .list({
          isLocked: true,
          ...(agentId ? { agentId } : {}),
          ...(itinerarySearch.trim() ? { search: itinerarySearch.trim() } : {}),
        })
        .then((data) => { setItineraryResults(data); setItineraryListError(null); })
        .catch((e: any) => setItineraryListError(e?.message ?? "Failed to load itineraries"))
        .finally(() => setItineraryListLoading(false));
    }, 300);
    return () => clearTimeout(handle);
  }, [step, itemMode, itinerary, itinerarySearch, agentId]);

  // Suggest a return date once we know how many days the trip covers —
  // itinerary path: the combined itinerary's day count; service path: the
  // number of custom days built so far. Only fires while no return date has
  // been set yet, same as the original single-itinerary flow.
  useEffect(() => {
    if (!departureDate || returnDate) return;
    const numDays = itemMode === "itinerary" ? itinerary?.numberOfDays : customDays.length;
    if (!numDays) return;
    const dep = new Date(departureDate + "T00:00:00");
    const suggested = new Date(dep);
    suggested.setDate(suggested.getDate() + Math.max(0, numDays - 1));
    const y = suggested.getFullYear();
    const m = String(suggested.getMonth() + 1).padStart(2, "0");
    const d = String(suggested.getDate()).padStart(2, "0");
    setReturnDate(`${y}-${m}-${d}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureDate, itinerary?.numberOfDays, customDays.length]);

  // Re-preview the booking ref number when the departure date crosses into a
  // different year — same logic as the original form.
  useEffect(() => {
    // A block booking has no booking ref number at creation, so there is nothing to preview.
    if (isBlock || !departureDate) return;
    const selectedYearPrefix = String(new Date(departureDate + "T00:00:00").getFullYear() % 1000).padStart(3, "0");
    const currentYearPrefix = bookingNumberPreview.slice(0, 3);
    if (selectedYearPrefix === currentYearPrefix) return;

    setBookingNumberLoading(true);
    let cancelled = false;
    async function run() {
      let nextNumber = await fetchNextBookingNumber(departureDate);
      if (!nextNumber || !nextNumber.startsWith(selectedYearPrefix)) {
        nextNumber = await fetchNextBookingNumber(departureDate);
      }
      if (cancelled) return;
      if (nextNumber && nextNumber.startsWith(selectedYearPrefix)) {
        setBookingNumberPreview(nextNumber);
        setBookingNumberLoading(false);
      } else {
        console.error("Could not resolve booking number for", departureDate);
      }
    }
    run();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureDate]);

  const selectedAgent = useMemo(() => agents.find((a) => a.id === agentId) ?? null, [agents, agentId]);
  const parseRoomCount = (raw: string) => Math.max(0, Math.floor(Number(raw) || 0));
  const blockSingleRooms = parseRoomCount(singleRoomsInput);
  const blockDoubleTwinRooms = parseRoomCount(doubleTwinRoomsInput);
  const blockTourLeaderRooms = parseRoomCount(tourLeaderRoomsInput);
  const totalBlockRooms = blockSingleRooms + blockDoubleTwinRooms + blockTourLeaderRooms;
  const roomLabelForPax = useMemo(() => buildRoomLabelLookup(paxList, rooms), [paxList, rooms]);

  function handlePaxSizeChange(raw: number) {
    const next = Math.max(1, Math.round(raw) || 1);
    setPaxSize(next);
    setPaxList((prev) => {
      const resized = resizePaxList(prev, next);
      setRooms((prevRooms) => pruneRoomAssignments(prevRooms, resized));
      return resized;
    });
  }

  function handleSingleDayToggle(checked: boolean) {
    setSingleDayBooking(checked);
    // Collapse an already-picked range down to its departure day so the
    // calendar and the "Continue" gate immediately reflect single-day mode.
    if (checked && departureDate) {
      setReturnDate(departureDate);
    }
  }

  function toggleItinerarySelection(it: Itinerary) {
    setSelectedItineraries((prev) => {
      if (prev.some((p) => p.id === it.id)) return prev.filter((p) => p.id !== it.id);
      return [...prev, it];
    });
  }

  function removeItinerarySelection(id: string) {
    setSelectedItineraries((prev) => prev.filter((p) => p.id !== id));
    setOverlapWithPrevious((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function toggleOverlapWithPrevious(id: string) {
    // Flips from whatever's currently showing — the auto-suggested value if
    // the office hasn't touched this package's toggle yet, or their own
    // previous choice if they have — and records it as an explicit
    // override from here on, so auto-detection no longer touches it even if
    // the underlying itinerary data changes.
    const idx = selectedItineraries.findIndex((it) => it.id === id);
    const current = idx >= 0 ? previewOverlapFlags[idx] : !!overlapWithPrevious[id];
    setOverlapWithPrevious((prev) => ({ ...prev, [id]: !current }));
  }

  function moveItinerarySelection(id: string, direction: -1 | 1) {
    setSelectedItineraries((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return next;
    });
  }

  async function confirmItinerarySelection() {
    if (!selectedItineraries.length) return;
    setItineraryConfirmLoading(true);
    setItineraryConfirmError(null);
    try {
      const ids = selectedItineraries.map((it) => it.id);
      const rawSources = await Promise.all(ids.map((id) => itineraryApi.get(id)));
      // Aligned index-for-index with rawSources/selectedItineraries — idx 0
      // is meaningless here and ignored inside combineItinerariesForBooking.
      // Auto-detected per package unless the office explicitly overrode it
      // via the toggle (see resolveOverlapFlags / the "no accommodation on
      // the previous day" heuristic in booking-package-combine.ts).
      const overlapFlags = resolveOverlapFlags(rawSources, overlapWithPrevious);
      const { itinerary: combined, packages: combinedPackages } = combineItinerariesForBooking(rawSources, overlapFlags);
      setSourceItineraries(rawSources);
      setItinerary(combined);
      setPackages(combinedPackages);

      // A hotel package such as 2N/3D covers three days even though it sits
      // on one itinerary day — combineItinerariesForBooking has already
      // added those days (with the package's own titles + activities), so
      // the trip is longer than the dates picked on the details step
      // assumed. Move the return date out by the same number of days.
      const packageDaysAdded = rawSources.reduce(
        (sum, src) => sum + expandHotelPackageDays((src.days ?? []) as any[]).added,
        0,
      );
      const packageDaysDelta = packageDaysAdded - packageDaysShiftRef.current;
      if (packageDaysDelta !== 0) {
        packageDaysShiftRef.current = packageDaysAdded;
        if (packageDaysDelta > 0) setSingleDayBooking(false);
        setReturnDate((prev) => {
          if (!prev || !departureDate) return prev;
          const next = new Date(prev + "T00:00:00");
          next.setDate(next.getDate() + packageDaysDelta);
          const dep = new Date(departureDate + "T00:00:00");
          if (next < dep) return departureDate;
          const y = next.getFullYear();
          const m = String(next.getMonth() + 1).padStart(2, "0");
          const d = String(next.getDate()).padStart(2, "0");
          return `${y}-${m}-${d}`;
        });
      }

      // Pre / post nights belong to the previous selection: give their dates
      // back before starting clean (they are cleared with the additions below).
      if (preNights > 0 && departureDate) setDepartureDate(shiftIsoDate(departureDate, preNights));
      if (postNights > 0) setReturnDate((prev) => (prev ? shiftIsoDate(prev, -postNights) : prev));
      if (packageExtraDays > 0) setReturnDate((prev) => (prev ? shiftIsoDate(prev, -packageExtraDays) : prev));
      setPreNights(0);
      setPostNights(0);
      setPackageExtraDays(0);

      // A fresh confirm always starts additions clean — carrying over
      // additions keyed to a previous itinerary's day numbers could land on
      // the wrong day (or a day that no longer exists) once the selection
      // changes.
      setAddedDays({});
      setManualExtraDays(0);
      setDeletedDayNumbers([]);

      const selectedIds: string[] = (combined as any)?.selectedAgentIds ?? [];
      // Only default the agent selector if the office hasn't already chosen
      // one on the Booking Details step — that earlier choice takes priority
      // now that the form comes first.
      if (!agentId) {
        const defaultAgentId: string = (combined as any)?.agentOverride?.agentId ?? selectedIds[0] ?? "";
        if (defaultAgentId) setAgentId(defaultAgentId);
      }
      setStep("review");
    } catch (e: any) {
      setItineraryConfirmError(e?.message ?? "Failed to load selected itinerary");
    } finally {
      setItineraryConfirmLoading(false);
    }
  }

  const agentNames = useMemo(() => {
    if (itemMode !== "itinerary" || !itinerary) return [] as string[];
    const selectedIds: string[] = (itinerary as any)?.selectedAgentIds ?? [];
    return agents.filter((a) => selectedIds.includes(a.id)).map((a) => a.name);
  }, [itemMode, itinerary, agents]);

  // Synthetic itinerary-shaped object for the service-only path, fed to the
  // exact same PricingSheet / buildCostingLinesFromPricing used for a real
  // itinerary — both only ever read .days/.groupSize/pricing flags.
  const serviceItinerary = useMemo(() => ({
    id: "service-only",
    title: bookingTitle.trim() || "Service Booking",
    destination: bookingDestination.trim() || null,
    days: customDays,
    groupSize: Math.max(1, paxSize || 1),
    numberOfDays: customDays.length,
    hasGitFitPricing: true,
    hasAgentPricing: false,
    selectedAgentIds: [] as string[],
    currency: "USD",
    hasTourLeader: false,
    tourLeaderCount: 0,
    hasMarkup: false,
    isLocked: false,
  }), [bookingTitle, bookingDestination, customDays, paxSize]);

  // ── Added days/items (itinerary path only) ───────────────────────────────
  // Same "original days" + "days added on top" split used on the booking
  // Edit page: `itinerary.days` (the selected itinerary(ies), untouched)
  // stays the read-only reference shown in "Itinerary Days" in the Review
  // step, while anything added via BookingAddedServicesAccordion goes into
  // `addedDays` and only ever gets merged into `effectiveItinerary` — used
  // for the live Cost Breakdown, and sent through as `addedItems` on create
  // so it's still there (and still editable) once the booking exists.
  // `itinerary.days` filtered down by whatever the office has deleted (see
  // deletedDayNumbers above) and renumbered 1..N — this, not the raw
  // `itinerary.days`, is what the Review step actually shows and what
  // everything below (added-day numbering, pricing, submit) is keyed off,
  // same as ItineraryService#deleteDay's renumbering rule on the backend.
  // Each day keeps its pre-deletion number on `_originalDayNumber` so
  // handleDeleteItineraryDay can always report the right number back to
  // `deletedDayNumbers`, however many deletions have happened before it.
  const displayItineraryDays = useMemo(() => {
    const days = (itinerary?.days ?? []) as ItineraryDay[];
    let list: any[];
    if (!deletedDayNumbers.length) {
      list = days
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((d) => ({ ...d, _originalDayNumber: d.dayNumber }));
    } else {
      const dropped = new Set(deletedDayNumbers);
      list = days
        .filter((d) => !dropped.has(d.dayNumber))
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((d, i) => ({ ...d, _originalDayNumber: d.dayNumber, dayNumber: i + 1 }));
    }
    if (!preNights) return list;
    // Pre nights: blank days in front of the itinerary (their hotel is an
    // added item — see handleExtendStay) and every itinerary day moves later.
    const lead = Array.from({ length: preNights }, (_, i) => ({
      ...emptyAddedDay(i + 1),
      title: "Pre-night stay",
      _insertedBlank: true,
    })) as any[];
    return [...lead, ...list.map((d) => ({ ...d, dayNumber: d.dayNumber + preNights }))];
  }, [itinerary, deletedDayNumbers, preNights]);

  const originalDayNumbers = useMemo(
    () => displayItineraryDays.map((d: ItineraryDay) => d.dayNumber),
    [displayItineraryDays],
  );
  const originalMaxDay = originalDayNumbers.length ? Math.max(...originalDayNumbers) : 0;

  // If the picked return date reaches past the itinerary's original length,
  // the trip itself is now longer — so the extra calendar days should show
  // up as addable days automatically, not just extra items on the last day.
  const dateSpanDays = useMemo(() => {
    if (!departureDate || !returnDate) return originalMaxDay;
    const dep = new Date(departureDate + "T00:00:00");
    const ret = new Date(returnDate + "T00:00:00");
    const diff = Math.round((ret.getTime() - dep.getTime()) / 86400000) + 1;
    return diff > 0 ? diff : originalMaxDay;
  }, [departureDate, returnDate, originalMaxDay]);

  const dayNumbers = useMemo(() => {
    const impliedMax = Math.max(originalMaxDay, dateSpanDays) + manualExtraDays;
    const nums = new Set<number>();
    for (let n = 1; n <= impliedMax; n++) nums.add(n);
    // Never hide a day that already has items added to it, even if the
    // dates were later shortened back below it.
    for (const k of Object.keys(addedDays)) nums.add(Number(k));
    return Array.from(nums).sort((a, b) => a - b);
  }, [originalMaxDay, dateSpanDays, manualExtraDays, addedDays]);

  const maxDayNumber = dayNumbers.length ? dayNumbers[dayNumbers.length - 1] : originalMaxDay;
  // Only a day that's purely a manual addition (beyond both the itinerary's
  // own length and what the current dates already imply) can be removed —
  // removing a date-implied day here would just leave it to silently
  // reappear as soon as `dayNumbers` recomputes.
  // A trailing post-night day (added by "+ Post night") can be taken off again.
  const lastDayIsPostNight = (addedDays[maxDayNumber] as any)?._nightExtension === "post";
  // A trailing day created for a multi-day hotel package can be taken off again too.
  const lastDayIsPackageDay = !!(addedDays[maxDayNumber] as any)?._packageExtension;
  const canRemoveLastDay =
    (manualExtraDays > 0 && maxDayNumber > Math.max(originalMaxDay, dateSpanDays)) || lastDayIsPostNight || lastDayIsPackageDay;

  function handleAddDay() {
    setManualExtraDays((n) => n + 1);
  }

  function handleRemoveLastDay() {
    if (!canRemoveLastDay) return;
    const removedDay = maxDayNumber;
    // Removing a post-night day hands its date back: the return date moves one day earlier.
    if (lastDayIsPostNight) {
      setAddedDays((prev) => {
        const next = { ...prev };
        delete next[removedDay];
        return next;
      });
      setPostNights((n) => Math.max(0, n - 1));
      setReturnDate((prev) => (prev && departureDate && prev > departureDate ? shiftIsoDate(prev, -1) : prev));
      return;
    }
    // Removing a package day hands its date back: the return date moves one day earlier.
    if (lastDayIsPackageDay) {
      setAddedDays((prev) => {
        const next = { ...prev };
        delete next[removedDay];
        return next;
      });
      setPackageExtraDays((n) => Math.max(0, n - 1));
      setReturnDate((prev) => (prev && departureDate && prev > departureDate ? shiftIsoDate(prev, -1) : prev));
      return;
    }
    setManualExtraDays((n) => Math.max(0, n - 1));
    setAddedDays((prev) => {
      if (!(removedDay in prev)) return prev;
      const next = { ...prev };
      delete next[removedDay];
      return next;
    });
  }

  function handleAddedDayChange(dayNumber: number, updated: ItineraryDay) {
    // A hotel item added on this day may just have been given a multi-day
    // package (e.g. 2N/3D). The day it sits on is package Day 1; the other
    // package days are added as new days so the booking and its return date
    // cover the whole package (lib/package-days.ts). Items added here are an
    // overlay on the itinerary, which can't take days in the middle, so the
    // extra days follow the current last day (same as a post night) — the
    // Edit page can move them afterwards. An already-expanded package is
    // stamped, so nothing is ever added twice.
    const probe = expandHotelPackageDays([{ ...updated, dayNumber: 1 }] as any[], { onlyDayNumbers: [1] });
    if (!probe.changed) {
      setAddedDays((prev) => ({ ...prev, [dayNumber]: updated }));
      return;
    }
    const [carrier, ...extra] = probe.days as any[];
    const last = maxDayNumber;
    setAddedDays((prev) => {
      const next: Record<number, ItineraryDay> = { ...prev, [dayNumber]: { ...carrier, dayNumber } as ItineraryDay };
      extra.forEach((d, i) => {
        next[last + i + 1] = { ...d, dayNumber: last + i + 1, _packageExtension: true } as ItineraryDay;
      });
      return next;
    });
    if (extra.length > 0) {
      setSingleDayBooking(false);
      setPackageExtraDays((c) => c + extra.length);
      if (returnDate) setReturnDate(shiftIsoDate(returnDate, extra.length));
    }
  }

  /**
   * Deletes one day out of the combined itinerary preview shown on the
   * Review step (see the BookingDayAccordion above baseItinerary/
   * effectiveItinerary) — e.g. dropping Day 3 out of a 4-day combined
   * booking. Every day after it shifts up to fill the gap (day numbers stay
   * a dense 1..N, same renumbering ItineraryService#deleteDay applies to a
   * single itinerary's own plan), any items already added to that day are
   * discarded along with it, later addedDays entries are renumbered to
   * follow, and the return date is pulled back a day to keep the trip
   * length in sync — same "startDate + (numberOfDays - 1) days" rule the
   * backend's own deleteDay uses.
   *
   * `day` is one of `displayItineraryDays` — its `_originalDayNumber` (not
   * the currently-displayed `dayNumber`, which shifts with every deletion)
   * is what actually gets recorded, since that's the stable identity
   * BookingsService#createFromItineraryPackages needs to drop the exact
   * same day out of its own, independently recombined day sequence.
   */
  function handleDeleteItineraryDay(day: ItineraryDay & { _originalDayNumber?: number }) {
    if (!canDeleteItineraryDay || displayItineraryDays.length <= 1) return;
    const original = day._originalDayNumber ?? day.dayNumber;
    const removedDisplayNumber = day.dayNumber;
    // A blank pre-night day isn't part of the itinerary, so there is nothing
    // to record in deletedDayNumbers — it just stops being a pre night.
    const isPreNightBlank = !!(day as any)._insertedBlank;

    if (isPreNightBlank) {
      setPreNights((n) => Math.max(0, n - 1));
    } else {
      setDeletedDayNumbers((prev) => (prev.includes(original) ? prev : [...prev, original]));
    }

    setAddedDays((prev) => {
      const next: Record<number, ItineraryDay> = {};
      for (const [key, value] of Object.entries(prev)) {
        const n = Number(key);
        if (n === removedDisplayNumber) continue; // the deleted day's own additions go with it
        const shifted = n > removedDisplayNumber ? n - 1 : n;
        next[shifted] = { ...value, dayNumber: shifted };
      }
      return next;
    });

    // Deleting a pre-night day hands its date back: departure moves one day
    // later, so every remaining day keeps the date it had.
    if (isPreNightBlank && departureDate && returnDate && departureDate < returnDate) {
      setDepartureDate(shiftIsoDate(departureDate, 1));
      return;
    }

    // Pull the return date back a day to match the now-shorter trip —
    // only when there's actually a day to give back (never below the
    // departure date itself).
    setReturnDate((prev) => {
      if (!prev || !departureDate) return prev;
      const ret = new Date(prev + "T00:00:00");
      const dep = new Date(departureDate + "T00:00:00");
      if (ret <= dep) return prev;
      ret.setDate(ret.getDate() - 1);
      const y = ret.getFullYear();
      const m = String(ret.getMonth() + 1).padStart(2, "0");
      const d = String(ret.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    });
  }

  const totalAddedCount = useMemo(
    () => Object.values(addedDays).reduce((sum, d) => sum + countAddedItems(d), 0),
    [addedDays],
  );

  // Itinerary path only — the selected itinerary's days (post-deletion,
  // renumbered — see displayItineraryDays) with each day's added-items
  // selections concatenated on top (for days that already exist), plus any
  // brand-new days past the itinerary's own length.
  const effectiveItinerary = useMemo(() => {
    if (itemMode !== "itinerary" || !itinerary) return itinerary;
    const originalByNumber = new Map<number, ItineraryDay>(
      displayItineraryDays.map((d: ItineraryDay) => [d.dayNumber, d]),
    );
    const days = dayNumbers.map((dayNumber) => {
      const original = originalByNumber.get(dayNumber);
      const added = addedDays[dayNumber];
      if (!original) {
        // Entirely new day beyond the itinerary's own length — use whatever
        // has been added as the day itself (or an empty placeholder day if
        // dates were extended but nothing's been added to it yet).
        return added ?? emptyAddedDay(dayNumber);
      }
      if (!added) return original;
      return {
        ...original,
        hotelSelections: [...(original.hotelSelections ?? []), ...(added.hotelSelections ?? [])],
        transportSelections: [...(original.transportSelections ?? []), ...(added.transportSelections ?? [])],
        airlineSelections: [...(original.airlineSelections ?? []), ...(added.airlineSelections ?? [])],
        guideSelections: [...(original.guideSelections ?? []), ...(added.guideSelections ?? [])],
        permitSelections: [...(original.permitSelections ?? []), ...(added.permitSelections ?? [])],
        activitySelections: [...(original.activitySelections ?? []), ...(added.activitySelections ?? [])],
        activitySupplierSelections: [...(original.activitySupplierSelections ?? []), ...(added.activitySupplierSelections ?? [])],
      };
    });
    return { ...itinerary, days, numberOfDays: Math.max(displayItineraryDays.length, dayNumbers.length) };
  }, [itemMode, itinerary, displayItineraryDays, addedDays, dayNumbers]);

  // Costing is now always computed for the booking's actual Pax Size, not
  // the itinerary's original design capacity — see PricingSheet's `forcePax`
  // (renders one tiered GIT/FIT column for exactly `paxSize` pax) and
  // buildCostingLinesFromPricing's matching `forcePax` argument below. This
  // replaces the old "only bump groupSize up, never down" hack, which left
  // the Cost Breakdown showing the itinerary's own multi-column quote sheet
  // (and the wrong per-pax tier) whenever Pax Size was lower than — or just
  // different from — the itinerary's original group size.
  // Itinerary path uses `effectiveItinerary` (original + anything added on
  // this page) rather than the raw `itinerary`, so the Cost Breakdown and
  // the create payload both reflect it.
  const baseItinerary = itemMode === "service" ? serviceItinerary : effectiveItinerary;

  // The booking's airline items (itinerary + anything added on this page) — each pax card lists them so the office
  // can tick which flights that pax is on. Nothing is assigned automatically.
  const itineraryFlights = collectItineraryFlights((baseItinerary as any)?.days);

  const originalGroupSize = baseItinerary?.groupSize ?? 1;
  const pricingTierChanged =
    !!baseItinerary && (paxSize > 6) !== (originalGroupSize > 6);

  // Hotels on the first / last day as the booking now stands (itinerary plus
  // anything added on this page) — what "Pre night" / "Post night" extend.
  const effectiveDays = ((effectiveItinerary as any)?.days ?? []) as ItineraryDay[];
  const firstDayHotelNames = hotelNamesOf(effectiveDays[0]);
  // Post night extends the last day THAT HAS A HOTEL — the literal last day is
  // normally the departure day with no hotel (see findStaySourceDay).
  const lastDayHotelNames = hotelNamesOf(findStaySourceDay(effectiveDays, "post"));

  /**
   * Pre night / Post night — extends the stay at the hotel(s) on the FIRST /
   * LAST day by adding that many days, each with a copy of the hotel, and
   * moves the travel dates to match: pre nights move the DEPARTURE date
   * earlier, post nights move the RETURN date later. The new days are stored
   * as added days (same as anything else added on this step), plus
   * `_insertedDayNumbers` for pre nights so the Edit page puts them in front.
   */
  function handleExtendStay(kind: NightKind, raw: number) {
    if (itemMode !== "itinerary" || !effectiveDays.length) return;
    const n = clampNights(raw);
    const source = findStaySourceDay(effectiveDays, kind);
    const nights = buildNightDays(source, kind, n);
    if (!nights.length) return;

    // The trip is now longer than a single day — leave single-day mode.
    setSingleDayBooking(false);

    if (kind === "pre") {
      // Every day moves n later, so everything already added moves with it,
      // then the new nights take Day 1..n.
      setAddedDays((prev) => {
        const next: Record<number, ItineraryDay> = {};
        for (const [key, value] of Object.entries(prev)) {
          const shifted = Number(key) + n;
          next[shifted] = { ...value, dayNumber: shifted };
        }
        nights.forEach((d, i) => { next[i + 1] = { ...d, dayNumber: i + 1 }; });
        return next;
      });
      setPreNights((c) => c + n);
      if (departureDate) setDepartureDate(shiftIsoDate(departureDate, -n));
    } else {
      // The new nights follow the current last day.
      const last = maxDayNumber;
      setAddedDays((prev) => {
        const next = { ...prev };
        nights.forEach((d, i) => { next[last + i + 1] = { ...d, dayNumber: last + i + 1 }; });
        return next;
      });
      setPostNights((c) => c + n);
      if (returnDate) setReturnDate(shiftIsoDate(returnDate, n));
    }
  }

  const canContinueFromDetails = !!departureDate && !!returnDate && (!isBlock || totalBlockRooms >= 1);
  const canContinueFromItems =
    itemMode === "itinerary" ? !!itinerary : itemMode === "service" ? customDays.some(dayHasItems) : false;

  // Style for the primary action mirrored into the sticky top bar (see TOP BAR
  // below). Same actions as the buttons at the bottom of each step — they are
  // kept there too — so the user never has to scroll to the end of a long
  // page to move on or to confirm the booking.
  const topBtnStyle = (enabled: boolean, bg: string): React.CSSProperties => ({
    display: "flex", alignItems: "center", gap: 6, border: "none", borderRadius: 8,
    padding: "8px 16px", fontSize: 12, fontWeight: 700, color: "#fff",
    cursor: enabled ? "pointer" : "not-allowed", background: enabled ? bg : "#CBD5E1",
  });

  async function handleSubmit() {
    if (!baseItinerary || !departureDate || !returnDate) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const costingCurrency = itemMode === "itinerary" ? (itinerary.currency ?? "USD") : "USD";

      // A block booking has no cost breakdown, so none is computed or sent
      // (the backend stores it with an empty costing and a zero total).
      let costingPayload: {
        lines: any[];
        totalsByCurrency: Record<string, number>;
        groupSize: number;
        generatedAt: string;
      } | undefined;
      if (!isBlock) {
        const perPersonLines = buildCostingLinesFromPricing(baseItinerary, nprPerUsd, agentNames, 0, costingCurrency, vatRate, paxSize);
        // Scale the per-person, pre-markup lines up to what the group is
        // actually charged (markup folded in, quantity = pax size) — see the
        // matching comment in bookings/new/[itineraryId]/page.tsx. Without
        // this the booking's stored total silently under-bills every
        // multi-pax or marked-up booking.
        const costingLines = scaleCostingLinesToGroupTotal(perPersonLines, baseItinerary, paxSize);
        const totalsByCurrency = costingLines.reduce<Record<string, number>>((acc, l) => {
          acc[l.currency] = (acc[l.currency] ?? 0) + l.total;
          return acc;
        }, {});
        costingPayload = {
          lines: costingLines.map((l) => ({ ...l, dayNumber: null })),
          totalsByCurrency,
          groupSize: paxSize,
          generatedAt: new Date().toISOString(),
        };
      }

      // Block bookings capture no individual pax / room sharing.
      const paxDetailsWithRooms = isBlock
        ? []
        : pruneAssignedFlights(paxList, itineraryFlights).map((pax) => {
            const room = rooms.find((r) => r.paxIds.includes(pax.id));
            return { ...pax, roomTypeId: room?.roomTypeId ?? null, roomTypeName: room?.roomTypeName ?? null };
          });

      // Aligned index-for-index with selectedItineraries/itineraryIds below —
      // the same auto-detected-unless-overridden flags confirmItinerarySelection
      // resolved (recomputed here, rather than reused from that handler,
      // since it runs well before submit and its own local `overlapFlags`
      // isn't in scope here). Resolved from `sourceItineraries` — the full,
      // `days`-carrying copies fetched at confirm time — rather than the
      // summary rows in `selectedItineraries`, so it sees real accommodation
      // data even if itineraryDetailsCache hasn't caught up.
      const overlapFlags = resolveOverlapFlags(sourceItineraries, overlapWithPrevious);

      const commonPayload = {
        agentId: agentId || undefined,
        agentName: selectedAgent?.name,
        bookingFileName: bookingFileName.trim() || undefined,
        departureDate,
        returnDate,
        adultsCount: paxSize,
        paxSize,
        paxDetails: paxDetailsWithRooms,
        roomAssignments: isBlock ? [] : rooms,
        currency: costingCurrency,
        ...(costingPayload ? { costing: costingPayload } : {}),
        // Only sent for a block booking — a standard booking's payload is
        // exactly what it always was.
        ...(isBlock
          ? { bookingType: "block" as const, blockSingleRooms, blockDoubleTwinRooms, blockTourLeaderRooms }
          : {}),
      };

      const booking =
        itemMode === "itinerary"
          ? await bookingApi.createFromItinerary({
              // Always the real source package ids — never the synthetic
              // combined itinerary's own id — same as before.
              itineraryIds: selectedItineraries.map((it) => it.id),
              // The office's overlap toggle choices for each package (see
              // the toggle UI below / combineItinerariesForBooking) — sent
              // through so the backend's saved itinerarySnapshot actually
              // matches the combined preview shown here, instead of
              // silently falling back to plain day concatenation.
              overlapWithPrevious: overlapFlags,
              // Days the office deleted out of the combined preview on this
              // page (see handleDeleteItineraryDay) — the ORIGINAL day
              // numbers combineItinerariesForBooking assigned before any
              // deletion, so BookingsService#createFromItineraryPackages
              // drops the exact same day(s) out of its own independent
              // recombination instead of silently bringing them back.
              deletedDayNumbers,
              // Any days/items added on the Review step (beyond the
              // selected itinerary's own content) — same shape/place they'd
              // land in if added later on the booking Edit page instead.
              // Pre nights also send which leading days are the inserted ones,
              // so the Edit page puts them in front of the itinerary's days.
              addedItems: (preNights > 0
                ? { ...addedDays, _insertedDayNumbers: Array.from({ length: preNights }, (_, i) => i + 1) }
                : addedDays) as any,
              ...commonPayload,
            })
          : await bookingApi.createFromItinerary({
              customDays,
              bookingTitle: bookingTitle.trim() || undefined,
              bookingDestination: bookingDestination.trim() || undefined,
              ...commonPayload,
            });

      // Go straight to the new booking's detail page — no separate
      // "View Booking" click needed. `submitting` is intentionally left
      // true on success so the button stays disabled during the redirect
      // (prevents a double-click from creating a duplicate booking).
      router.push(`/bookings/${booking.id}`);
    } catch (e: any) {
      setSubmitError(e?.response?.data?.message ?? e?.message ?? "Failed to create booking");
      setSubmitting(false);
    }
  }

  if (isReservation) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <AccessDeniedFallback mode="inline" action="create a booking — new bookings are created by Sales" />
      </div>
    );
  }

  return (
    <Can
      permission="bookings.create"
      fallback={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
          <AccessDeniedFallback mode="inline" action="create a booking" />
        </div>
      }
    >
    <div style={{ minHeight: "100vh", background: "#F8FAFC", fontFamily: "'DM Sans', 'Segoe UI', sans-serif" }}>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>

      {/* ── TOP BAR ──────────────────────────────────────────────────── */}
      <div style={{
        background: "#fff", borderBottom: "1px solid #F1F5F9", padding: "14px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 40,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            onClick={() => (step === "details" ? onBackToChooser() : setStep(step === "review" ? "items" : "details"))}
            style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>{isBlock ? "New Block Booking" : "New Booking"}</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>{paxSize} PAX</div>
          </div>
        </div>
        <StepperHeader step={step} />
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* A block booking has no booking ref number until it is amended after confirmation */}
          {!isBlock && (
            <div style={{ fontSize: 10, fontWeight: 700, background: "#F0FDF4", color: "#15803D", border: "1px solid #DCFCE7", padding: "6px 12px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
              <span style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 9, opacity: 0.75 }}>Booking Ref Number</span>
              {bookingNumberLoading ? <Loader2 size={12} className="animate-spin" /> : bookingNumberPreview}
            </div>
          )}

          {/* Primary action for the current step, always visible at the top */}
          {step === "details" && (
            <button
              onClick={() => setStep("items")}
              disabled={!canContinueFromDetails}
              style={topBtnStyle(canContinueFromDetails, "#1D4ED8")}
            >
              Continue to Add Items <ArrowRight size={14} />
            </button>
          )}
          {step === "items" && itemMode === "itinerary" && selectedItineraries.length > 0 && (
            <button
              onClick={confirmItinerarySelection}
              disabled={itineraryConfirmLoading}
              style={topBtnStyle(!itineraryConfirmLoading, "#1D4ED8")}
            >
              {itineraryConfirmLoading ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
              Continue to Review
            </button>
          )}
          {step === "items" && itemMode === "service" && (
            <button
              onClick={() => setStep("review")}
              disabled={!canContinueFromItems}
              style={topBtnStyle(canContinueFromItems, "#1D4ED8")}
            >
              Continue to Review <ArrowRight size={14} />
            </button>
          )}
          {step === "review" && baseItinerary && (
            createdBooking ? (
              <button
                onClick={() => router.push(`/bookings/${createdBooking.id}`)}
                style={topBtnStyle(true, "#16A34A")}
              >
                <CheckCircle2 size={14} /> View Booking
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={submitting || (itemMode === "itinerary" && !itinerary.isLocked)}
                style={{
                  ...topBtnStyle(!(submitting || (itemMode === "itinerary" && !itinerary.isLocked)), "#16A34A"),
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                {submitting ? "Creating…" : "Create Booking"}
              </button>
            )
          )}
        </div>
      </div>

      {submitError && (
        <div style={{ margin: "12px 24px 0", background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
          {submitError}
        </div>
      )}
      {createdBooking && (
        <div style={{ margin: "12px 24px 0", background: "#F0FDF4", border: "1px solid #DCFCE7", color: "#15803D", borderRadius: 10, padding: "10px 14px", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} /> Booking {createdBooking.bookingNumber} created.
          </span>
          <span style={{ display: "flex", gap: 8 }}>
            <Link href={`/bookings/new/${createdBooking.id}/edit-pdf`} style={{ display: "flex", alignItems: "center", gap: 4, color: "#15803D", fontWeight: 700, textDecoration: "none" }}>
              <Pencil size={12} /> Edit PDF
            </Link>
            <button onClick={() => router.push(`/bookings/${createdBooking.id}`)} style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 6, padding: "4px 10px", cursor: "pointer", fontSize: 11, fontWeight: 700 }}>
              View Booking
            </button>
          </span>
        </div>
      )}

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "20px 24px 40px" }}>

        {/* ── STEP 1: BOOKING DETAILS ─────────────────────────────────── */}
        {step === "details" && (
          detailsLoading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
              <Loader2 size={24} className="animate-spin" color="#94A3B8" />
            </div>
          ) : (
          <div style={{ display: "grid", gridTemplateColumns: "380px minmax(0, 1fr)", gap: 20, alignItems: "start" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={cardStyle}>
                <StepLabel icon={Building2} title="Booking Details" subtitle="Agent, file reference, and pax size" />
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div>
                    <label style={fieldLabelStyle}>Choose Agent</label>
                    <select style={plainInputStyle} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                      <option value="">No agent (direct booking)</option>
                      {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </div>

                  {agentId && (
                    <div style={{ border: "1px solid #F1F5F9", borderRadius: 12, padding: 12, background: "#F8FAFC" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                        <History size={13} color="#64748B" />
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#334155" }}>
                          Bookings for {selectedAgent?.name ?? "this agent"}
                        </span>
                      </div>

                      {agentBookingsLoading ? (
                        <div style={{ display: "flex", justifyContent: "center", padding: 14 }}>
                          <Loader2 size={16} className="animate-spin" color="#94A3B8" />
                        </div>
                      ) : agentBookingsError ? (
                        <div style={{ fontSize: 11.5, color: "#EF4444" }}>{agentBookingsError}</div>
                      ) : !agentBookings.length ? (
                        <div style={{ fontSize: 11.5, color: "#94A3B8" }}>No bookings yet for this agent.</div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                          {agentBookings.map((b) => {
                            const badge = BOOKING_STATUS_STYLE[b.status] ?? BOOKING_STATUS_STYLE.draft;
                            return (
                              <Link
                                key={b.id}
                                href={`/bookings/${b.id}`}
                                target="_blank"
                                style={{
                                  display: "flex", flexDirection: "column", gap: 3, textDecoration: "none",
                                  background: "#fff", border: "1px solid #F1F5F9", borderRadius: 9, padding: "8px 10px",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0F172A" }}>{b.bookingNumber || "Block booking"}</span>
                                  <span style={{
                                    fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 999,
                                    background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`,
                                  }}>
                                    {formatBookingStatusLabel(b.status)}
                                  </span>
                                </div>
                                <div style={{ fontSize: 11, color: "#64748B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {b.itineraryTitle || "Service Booking"}
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10, color: "#94A3B8" }}>
                                  <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                    <CalendarDays size={9} />
                                    {formatShortDate(b.departureDate)}
                                    {b.returnDate && b.returnDate !== b.departureDate ? ` – ${formatShortDate(b.returnDate)}` : ""}
                                  </span>
                                  <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                    <Users size={9} /> {b.paxSize} pax
                                  </span>
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label style={fieldLabelStyle}>Booking File Name</label>
                    <InputWithIcon icon={FileText} value={bookingFileName} onChange={(e) => setBookingFileName(e.target.value)} placeholder="e.g. Sharma Family - Oct 2026" />
                  </div>
                  <div style={{ display: "flex", gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={fieldLabelStyle}>Pax Size</label>
                      <div style={{ position: "relative" }}>
                        <Users size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                        <input type="number" min={1} value={paxSize} onChange={(e) => handlePaxSizeChange(Number(e.target.value))} style={{ ...inputStyle, fontWeight: 700 }} />
                      </div>
                      {!isBlock && pricingTierChanged && (
                        <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 600, color: "#B45309", display: "flex", alignItems: "center", gap: 4 }}>
                          <Users size={11} /> {paxSize} pax prices as {paxSize > 6 ? "GIT" : "FIT"}
                        </div>
                      )}
                    </div>
                    {!isBlock && (
                      <div style={{ flex: 1 }}>
                        <label style={fieldLabelStyle}>Booking Ref Number</label>
                        <div style={{ display: "flex", alignItems: "center", height: 40, borderRadius: 10, border: "1px solid #E2E8F0", padding: "0 12px", background: "#F8FAFC", fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                          {bookingNumberLoading ? <Loader2 size={13} className="animate-spin" color="#94A3B8" /> : bookingNumberPreview}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div style={cardStyle}>
                <StepLabel
                  icon={CalendarRange}
                  title="Travel Dates"
                  subtitle={singleDayBooking ? "Click a day to set the booking date" : "Click to set departure, click again to set return"}
                />
                <label style={{
                  display: "flex", alignItems: "center", gap: 8, marginBottom: 12, padding: "8px 10px",
                  border: "1px solid #F1F5F9", borderRadius: 9, background: "#F8FAFC", cursor: "pointer",
                }}>
                  <input
                    type="checkbox"
                    checked={singleDayBooking}
                    onChange={(e) => handleSingleDayToggle(e.target.checked)}
                    style={{ width: 14, height: 14, cursor: "pointer" }}
                  />
                  <CalendarClock size={13} color="#64748B" />
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "#334155" }}>
                    Single day booking (no return date needed)
                  </span>
                </label>
                <DateRangeCalendar
                  departureDate={departureDate}
                  returnDate={returnDate}
                  singleDayMode={singleDayBooking}
                  onChange={(d, r) => { setDepartureDate(d); setReturnDate(r); }}
                />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {isBlock ? (
                <div style={cardStyle}>
                  <StepLabel icon={BedDouble} title="Number of Rooms" subtitle="How many rooms to block for this booking" />
                  <div style={{ display: "flex", gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={fieldLabelStyle}>Single Rooms</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={singleRoomsInput}
                        onChange={(e) => setSingleRoomsInput(e.target.value)}
                        placeholder="0"
                        style={{ ...plainInputStyle, fontWeight: 700 }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={fieldLabelStyle}>Double / Twin Rooms</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={doubleTwinRoomsInput}
                        onChange={(e) => setDoubleTwinRoomsInput(e.target.value)}
                        placeholder="0"
                        style={{ ...plainInputStyle, fontWeight: 700 }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={fieldLabelStyle}>Tour Leader Rooms</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={tourLeaderRoomsInput}
                        onChange={(e) => setTourLeaderRoomsInput(e.target.value)}
                        placeholder="0"
                        style={{ ...plainInputStyle, fontWeight: 700 }}
                      />
                    </div>
                  </div>
                  <div style={{ marginTop: 12, fontSize: 11.5, fontWeight: 600, color: totalBlockRooms >= 1 ? "#334155" : "#B45309" }}>
                    {totalBlockRooms >= 1
                      ? `Total rooms: ${totalBlockRooms}`
                      : "Enter at least one single, double/twin or tour leader room to continue."}
                  </div>
                </div>
              ) : (
                <>
                  <div style={cardStyle}>
                    <StepLabel icon={Users} title="Pax Details" subtitle={`${paxSize} form${paxSize === 1 ? "" : "s"}`} />
                    <PaxDetailsForm paxList={paxList} onChange={setPaxList} roomLabelForPax={roomLabelForPax} itineraryFlights={itineraryFlights} />
                  </div>
                  <div style={cardStyle}>
                    <StepLabel icon={BedDouble} title="Room Sharing" subtitle="Connect pax to share a room" />
                    <RoomAssignmentSection paxList={paxList} roomTypes={roomTypes} rooms={rooms} onChange={setRooms} />
                  </div>
                </>
              )}
            </div>
          </div>
          )
        )}

        {/* ── STEP 2: ADD ITEMS ────────────────────────────────────────── */}
        {step === "items" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {!itemMode && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <button
                  onClick={() => setItemMode("itinerary")}
                  style={{ ...cardStyle, textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#EFF6FF", color: "#1D4ED8", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <ClipboardList size={17} />
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>Select Itinerary</div>
                  <div style={{ fontSize: 12, color: "#64748B" }}>
                    Book against one or more Verified &amp; Locked itinerary costing packages prepared on the Itinerary module.
                  </div>
                </button>
                <button
                  onClick={() => setItemMode("service")}
                  style={{ ...cardStyle, textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: "#F0FDFA", color: "#0D9488", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Wrench size={17} />
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>Add Service / Vendor</div>
                  <div style={{ fontSize: 12, color: "#64748B" }}>
                    Book hotel, transport, guide, permit, activity or activity-supplier items directly — no itinerary needed.
                  </div>
                </button>
              </div>
            )}

            {itemMode === "itinerary" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <button
                  onClick={() => {
                    setItemMode(null);
                    setSelectedItineraries([]);
                    setOverlapWithPrevious({});
                    setItineraryDetailsCache({});
                    setItinerary(null);
                    setSourceItineraries([]);
                    setPackages([]);
                    setItineraryConfirmError(null);
                    setAddedDays({});
                    setManualExtraDays(0);
                    setDeletedDayNumbers([]);
                  }}
                  style={{ alignSelf: "flex-start", background: "none", border: "none", color: "#64748B", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                >
                  <ArrowLeft size={12} /> Choose a different way to add items
                </button>

                {selectedItineraries.length > 0 && (
                  <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #F1F5F9", overflow: "hidden" }}>
                    <div style={{ padding: "12px 16px", borderBottom: "1px solid #F8FAFC", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      Trip order — first package sets day 1
                    </div>
                    {selectedItineraries.map((it, idx) => (
                      <div
                        key={it.id}
                        style={{
                          borderBottom: idx < selectedItineraries.length - 1 ? "1px solid #F8FAFC" : "none",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px" }}>
                          <GripVertical size={14} color="#CBD5E1" />
                          <div style={{
                            width: 20, height: 20, borderRadius: "50%", background: "#EFF6FF", color: "#1D4ED8",
                            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0,
                          }}>
                            {idx + 1}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{it.title}</div>
                            <div style={{ display: "flex", gap: 10, marginTop: 2, fontSize: 10.5, color: "#94A3B8" }}>
                              {it.destination && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><MapPin size={9} />{it.destination}</span>}
                              <span style={{ display: "flex", alignItems: "center", gap: 3 }}><CalendarDays size={9} />{it.numberOfDays} days</span>
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                            <button
                              onClick={() => moveItinerarySelection(it.id, -1)}
                              disabled={idx === 0}
                              title="Move earlier"
                              style={{ background: "none", border: "none", padding: 4, cursor: idx === 0 ? "not-allowed" : "pointer", color: idx === 0 ? "#E2E8F0" : "#64748B" }}
                            >
                              <ChevronUp size={15} />
                            </button>
                            <button
                              onClick={() => moveItinerarySelection(it.id, 1)}
                              disabled={idx === selectedItineraries.length - 1}
                              title="Move later"
                              style={{ background: "none", border: "none", padding: 4, cursor: idx === selectedItineraries.length - 1 ? "not-allowed" : "pointer", color: idx === selectedItineraries.length - 1 ? "#E2E8F0" : "#64748B" }}
                            >
                              <ChevronDown size={15} />
                            </button>
                            <button
                              onClick={() => removeItinerarySelection(it.id)}
                              title="Remove"
                              style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "#94A3B8" }}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        </div>
                        {/* Only packages after the first can overlap with what
                            comes before them — there's nothing before #1. */}
                        {idx > 0 && (() => {
                          const isChecked = !!previewOverlapFlags[idx];
                          const isManual = overlapWithPrevious[it.id] !== undefined;
                          return (
                            <button
                              type="button"
                              onClick={() => toggleOverlapWithPrevious(it.id)}
                              style={{
                                display: "flex", alignItems: "center", gap: 6, width: "100%",
                                padding: "6px 16px 10px 40px", background: "none", border: "none",
                                cursor: "pointer", textAlign: "left",
                              }}
                              title="Turn this on when this package's day 1 is the same calendar day/night as the previous package's last day (e.g. an arrival night), instead of the day after it. Auto-detected from whether the previous package's last day has accommodation booked, until you set it yourself."
                            >
                              {isChecked ? (
                                <CheckSquare size={13} color="#1D4ED8" />
                              ) : (
                                <Square size={13} color="#CBD5E1" />
                              )}
                              <Link2 size={11} color="#94A3B8" />
                              <span style={{ fontSize: 11, color: isChecked ? "#1D4ED8" : "#64748B", fontWeight: isChecked ? 700 : 500 }}>
                                Day 1 continues the same day/night package {idx} ends (e.g. arrival night)
                              </span>
                              {!isManual && (
                                <span style={{ fontSize: 9.5, fontWeight: 700, color: "#94A3B8", background: "#F1F5F9", borderRadius: 5, padding: "1px 6px" }}>
                                  {isChecked ? "Auto-detected" : "Auto"}
                                </span>
                              )}
                            </button>
                          );
                        })()}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ position: "relative", maxWidth: 420 }}>
                  <Search style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} size={16} />
                  <input
                    value={itinerarySearch}
                    onChange={(e) => setItinerarySearch(e.target.value)}
                    placeholder="Search itineraries by title or destination…"
                    style={{ width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0", paddingLeft: 36, fontSize: 13, outline: "none" }}
                  />
                </div>

                <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #F1F5F9", overflow: "hidden" }}>
                  {itineraryListLoading ? (
                    <div style={{ padding: 40, textAlign: "center" }}><Loader2 className="animate-spin" size={22} color="#94A3B8" /></div>
                  ) : itineraryListError ? (
                    <div style={{ padding: 40, textAlign: "center", color: "#EF4444", fontSize: 13 }}>{itineraryListError}</div>
                  ) : !itineraryResults.length ? (
                    <div style={{ padding: 48, textAlign: "center" }}>
                      <ClipboardList size={32} color="#E2E8F0" style={{ marginBottom: 10 }} />
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>{agentId ? "No verified & locked itineraries found for this agent" : "No verified & locked itineraries found"}</div>
                    </div>
                  ) : (
                    <div>
                      {itineraryResults.map((it) => {
                        const selectedIdx = selectedItineraries.findIndex((p) => p.id === it.id);
                        const isSelected = selectedIdx !== -1;
                        return (
                          <button
                            key={it.id}
                            onClick={() => toggleItinerarySelection(it)}
                            style={{
                              width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 18px",
                              textAlign: "left", background: isSelected ? "#EFF6FF" : "transparent", border: "none",
                              borderBottom: "1px solid #F8FAFC", cursor: "pointer",
                            }}
                          >
                            {isSelected ? (
                              <div style={{
                                width: 16, height: 16, borderRadius: "50%", background: "#1D4ED8", color: "#fff",
                                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 800, flexShrink: 0,
                              }}>
                                {selectedIdx + 1}
                              </div>
                            ) : (
                              <Square size={16} color="#CBD5E1" />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span style={{ fontWeight: 700, fontSize: 13, color: "#0F172A" }}>{it.title}</span>
                                <span className={STATUS_BADGE[it.status]} style={{ fontSize: 9, padding: "2px 6px", borderRadius: 999, fontWeight: 700 }}>{it.status}</span>
                              </div>
                              <div style={{ display: "flex", gap: 12, marginTop: 4, fontSize: 11, color: "#64748B" }}>
                                {it.destination && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><MapPin size={10} />{it.destination}</span>}
                                <span style={{ display: "flex", alignItems: "center", gap: 3 }}><CalendarDays size={10} />{it.numberOfDays} days</span>
                                <span style={{ display: "flex", alignItems: "center", gap: 3 }}><Users size={10} />{it.groupSize} pax</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {itineraryConfirmError && <div style={{ color: "#EF4444", fontSize: 12 }}>{itineraryConfirmError}</div>}

                {selectedItineraries.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#fff", border: "1px solid #F1F5F9", borderRadius: 12, padding: "10px 16px" }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                      {selectedItineraries.length} package{selectedItineraries.length !== 1 ? "s" : ""} selected
                    </div>
                    <button
                      onClick={confirmItinerarySelection}
                      disabled={itineraryConfirmLoading}
                      style={{ display: "flex", alignItems: "center", gap: 6, background: "#1D4ED8", color: "#fff", border: "none", borderRadius: 9, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                    >
                      {itineraryConfirmLoading ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
                      Continue to Review
                    </button>
                  </div>
                )}
              </div>
            )}

            {itemMode === "service" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <button onClick={() => setItemMode(null)} style={{ alignSelf: "flex-start", background: "none", border: "none", color: "#64748B", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                  <ArrowLeft size={12} /> Choose a different way to add items
                </button>

                <div style={{ ...cardStyle, display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={fieldLabelStyle}>Booking Title</label>
                    <input value={bookingTitle} onChange={(e) => setBookingTitle(e.target.value)} placeholder="e.g. Kathmandu Airport Transfer + City Guide" style={plainInputStyle} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={fieldLabelStyle}>Destination (optional)</label>
                    <input value={bookingDestination} onChange={(e) => setBookingDestination(e.target.value)} placeholder="e.g. Kathmandu" style={plainInputStyle} />
                  </div>
                </div>

                <div style={cardStyle}>
                  <StepLabel icon={Wrench} title="Add Service / Vendor Items" subtitle="Same Add Item popup used on the itinerary Day Accordion — hotel, transport, airline, guide, permit, activity, or activity supplier." />
                  <ServiceItemsBuilder
                    days={customDays}
                    onChange={setCustomDays}
                    groupSize={paxSize}
                    onDaysAdded={(n) => {
                      // A multi-day hotel package added days — the trip is longer, so move the return date out too.
                      setSingleDayBooking(false);
                      setReturnDate((prev) => (prev ? shiftIsoDate(prev, n) : prev));
                    }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    onClick={() => setStep("review")}
                    disabled={!canContinueFromItems}
                    style={{
                      display: "flex", alignItems: "center", gap: 6, border: "none", borderRadius: 9, padding: "10px 18px",
                      fontSize: 13, fontWeight: 700, cursor: canContinueFromItems ? "pointer" : "not-allowed",
                      background: canContinueFromItems ? "#1D4ED8" : "#CBD5E1", color: "#fff",
                    }}
                  >
                    Continue to Review <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: REVIEW & CREATE ──────────────────────────────────── */}
        {step === "review" && baseItinerary && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {itemMode === "itinerary" && !itinerary.isLocked && (
              <div style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 12 }}>
                <Lock size={18} color="#B45309" />
                <div style={{ fontSize: 13, color: "#B45309" }}>
                  One of the selected itineraries is no longer Verified &amp; Locked — go back and re-select.
                </div>
              </div>
            )}

            {isBlock && (
              <div style={cardStyle}>
                <StepLabel icon={BedDouble} title="Block Booking Details" subtitle="Rooms held for this booking" />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14 }}>
                  {[
                    { label: "Agent", value: selectedAgent?.name ?? "Direct booking" },
                    { label: "Booking File Name", value: bookingFileName.trim() || "—" },
                    { label: "Pax Size", value: String(paxSize) },
                    {
                      label: "Travel Dates",
                      value: `${formatShortDate(departureDate)}${returnDate && returnDate !== departureDate ? ` – ${formatShortDate(returnDate)}` : ""}`,
                    },
                    { label: "Single Rooms", value: String(blockSingleRooms) },
                    { label: "Double / Twin Rooms", value: String(blockDoubleTwinRooms) },
                    { label: "Tour Leader Rooms", value: String(blockTourLeaderRooms) },
                  ].map((f) => (
                    <div key={f.label}>
                      <div style={{ ...fieldLabelStyle, marginBottom: 3 }}>{f.label}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{f.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14, fontSize: 11.5, color: "#64748B" }}>
                  The booking ref number is generated later, when this block booking is amended after it is confirmed.
                  Pax details and room types are added during that amendment.
                </div>
              </div>
            )}

            <div style={cardStyle}>
              <StepLabel
                icon={ClipboardList}
                title={itemMode === "itinerary" ? itinerary.title : (bookingTitle.trim() || "Service Booking")}
                subtitle={
                  itemMode === "itinerary"
                    ? `${effectiveItinerary?.numberOfDays ?? itinerary.numberOfDays} days · ${itinerary.destination ?? "—"}${isCombined ? ` · Combined from ${packages.length} packages` : ""}`
                    : `${customDays.length} day${customDays.length !== 1 ? "s" : ""} of services${bookingDestination.trim() ? ` · ${bookingDestination.trim()}` : ""}`
                }
              />
              <BookingDayAccordion
                days={itemMode === "itinerary" ? displayItineraryDays : customDays}
                departureDate={departureDate}
                // This recap lists the itinerary's own days only, so its last day must not take the date added by post nights.
                returnDate={returnDate && postNights > 0 ? shiftIsoDate(returnDate, -postNights) : returnDate}
                onDeleteDay={itemMode === "itinerary" && canDeleteItineraryDay ? handleDeleteItineraryDay : undefined}
              />
            </div>

            {/* Itinerary path only — the "Add Service/Vendor" path already
                lets the office add/edit anything freely via
                ServiceItemsBuilder back in Step 2. */}
            {itemMode === "itinerary" && (
              <div style={cardStyle}>
                <StepLabel
                  icon={PackagePlus}
                  title="Add Days / Items to This Booking"
                  subtitle={
                    totalAddedCount > 0
                      ? `${totalAddedCount} item${totalAddedCount === 1 ? "" : "s"} added on top of the selected itinerary`
                      : "Need something the itinerary doesn't cover? Add hotel, transport, guide, permit or activity items per day — or add a whole new day below"
                  }
                />
                {/* Pre night / Post night — extend the first-day / last-day hotel's stay. */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12, padding: "10px 12px", background: "#FAF5FF", border: "1px solid #EDE9FE", borderRadius: 12 }}>
                  <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#5B21B6" }}>Extend hotel stay</div>
                    <div style={{ fontSize: 11, color: "#7C3AED", marginTop: 1 }}>
                      Pre night adds nights before departure at the Day 1 hotel; post night adds nights after the last day at the last day's hotel. Travel dates update automatically.
                      {(preNights > 0 || postNights > 0) && (
                        <span style={{ fontWeight: 700 }}>
                          {" "}Added so far: {preNights} pre-night{preNights === 1 ? "" : "s"}, {postNights} post-night{postNights === 1 ? "" : "s"}.
                        </span>
                      )}
                    </div>
                  </div>
                  <ExtendStayControl kind="pre" hotelNames={firstDayHotelNames} onConfirm={(n) => handleExtendStay("pre", n)} />
                  <ExtendStayControl kind="post" hotelNames={lastDayHotelNames} onConfirm={(n) => handleExtendStay("post", n)} />
                </div>
                <BookingAddedServicesAccordion
                  bookingId="new"
                  dayNumbers={dayNumbers}
                  originalMaxDay={originalMaxDay}
                  departureDate={departureDate}
                  returnDate={returnDate}
                  addedDays={addedDays}
                  onChange={handleAddedDayChange}
                  onAddDay={handleAddDay}
                  onRemoveLastDay={handleRemoveLastDay}
                  canRemoveLastDay={canRemoveLastDay}
                  groupSize={paxSize}
                  hasTourLeader={!!itinerary.hasTourLeader}
                  tourLeaderCount={itinerary.tourLeaderCount ?? 0}
                  hasAgentPricing={!!itinerary.hasAgentPricing}
                  selectedAgentIds={itinerary.selectedAgentIds ?? []}
                  selectedAgentNames={agentNames}
                  currency={itinerary.currency ?? "USD"}
                  nprPerUsd={nprPerUsd}
                />
              </div>
            )}

            {/* Block bookings have no cost breakdown. */}
            {!isBlock && (
            <div style={{ ...cardStyle, overflowX: "auto" }}>
              <StepLabel
                icon={ReceiptText}
                title="Cost Breakdown"
                subtitle={
                  pricingTierChanged
                    ? `Repriced as ${paxSize > 6 ? "GIT" : "FIT"} for ${paxSize} pax`
                    : totalAddedCount > 0
                    ? `Priced for ${paxSize} pax, including ${totalAddedCount} added item${totalAddedCount === 1 ? "" : "s"}`
                    : `Priced for ${paxSize} pax (this booking's size)`
                }
              />
              <PricingSheet itinerary={baseItinerary} nprPerUsd={nprPerUsd} agentNames={agentNames} readOnly forcePax={paxSize} />
            </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              {createdBooking ? (
                <button onClick={() => router.push(`/bookings/${createdBooking.id}`)} style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 9, padding: "10px 20px", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>
                  <CheckCircle2 size={15} /> View Booking
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitting || (itemMode === "itinerary" && !itinerary.isLocked)}
                  style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 9, padding: "10px 20px", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, opacity: submitting ? 0.7 : 1 }}
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  {submitting ? "Creating…" : "Create Booking"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── FOOTER NAV (details → items) ─────────────────────────────── */}
        {step === "details" && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
            <button
              onClick={() => setStep("items")}
              disabled={!canContinueFromDetails}
              style={{
                display: "flex", alignItems: "center", gap: 6, border: "none", borderRadius: 9, padding: "10px 18px",
                fontSize: 13, fontWeight: 700, cursor: canContinueFromDetails ? "pointer" : "not-allowed",
                background: canContinueFromDetails ? "#1D4ED8" : "#CBD5E1", color: "#fff",
              }}
            >
              Continue to Add Items <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
    </Can>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// First screen of /bookings/new — asks which kind of booking to create.
// The sidebar "New Bookings" link, the Bookings page "New Booking" button and
// the dashboard quick action all land here, so every way into booking
// creation gets the same question. (Starting from an itinerary's own
// "Proceed to Booking" still goes straight to /bookings/new/[itineraryId].)
// ─────────────────────────────────────────────────────────────────────────────
function BookingTypeChooser({ onChoose }: { onChoose: (type: BookingType) => void }) {
  const router = useRouter();
  const options: { type: BookingType; icon: any; iconBg: string; iconColor: string; title: string; body: string }[] = [
    {
      type: "standard",
      icon: ClipboardList,
      iconBg: "#EFF6FF",
      iconColor: "#1D4ED8",
      title: "Create Booking",
      body: "A full booking — agent, pax details, room sharing, itinerary or services, and the cost breakdown.",
    },
    {
      type: "block",
      icon: BedDouble,
      iconBg: "#FFF7ED",
      iconColor: "#C2410C",
      title: "Block Booking",
      body: "Block rooms for an agent — agent, file name, pax size, travel dates and the number of single and double/twin rooms. No pax details or costing.",
    },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#F8FAFC", fontFamily: "'DM Sans', 'Segoe UI', sans-serif" }}>
      <div style={{
        background: "#fff", borderBottom: "1px solid #F1F5F9", padding: "14px 24px",
        display: "flex", alignItems: "center", gap: 14, position: "sticky", top: 0, zIndex: 40,
      }}>
        <button
          onClick={() => router.push("/bookings")}
          style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
        >
          <ArrowLeft size={14} /> Back
        </button>
        <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>New Booking</div>
      </div>

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "56px 24px 40px" }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#0F172A" }}>What would you like to create?</div>
          <div style={{ fontSize: 13, color: "#64748B", marginTop: 6 }}>Choose the type of booking to start.</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
          {options.map((o) => (
            <button
              key={o.type}
              onClick={() => onChoose(o.type)}
              style={{ ...cardStyle, textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 }}
            >
              <div style={{ width: 36, height: 36, borderRadius: 10, background: o.iconBg, color: o.iconColor, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <o.icon size={17} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>{o.title}</div>
              <div style={{ fontSize: 12, color: "#64748B" }}>{o.body}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function NewBookingPage() {
  // null = still on the chooser screen.
  const [bookingType, setBookingType] = useState<BookingType | null>(null);
  // Creating bookings is exclusively a Sales task — Reservation is kept out even by direct URL.
  const isReservation = useIsReservation();

  if (isReservation) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <AccessDeniedFallback mode="inline" action="create a booking — new bookings are created by Sales" />
      </div>
    );
  }

  if (!bookingType) {
    return (
      <Can
        permission="bookings.create"
        fallback={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
            <AccessDeniedFallback mode="inline" action="create a booking" />
          </div>
        }
      >
        <BookingTypeChooser onChoose={setBookingType} />
      </Can>
    );
  }

  return <NewBookingForm bookingType={bookingType} onBackToChooser={() => setBookingType(null)} />;
}