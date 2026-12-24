"use client";

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeft, Loader2, Printer, CalendarRange, ClipboardList, ReceiptText, CheckCircle2,
  Building2, FileText, Users, BedDouble, Lock, Layers, RotateCcw, RotateCw, AlertCircle, GitMerge, Save,
} from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
import { combineItinerariesForBooking } from "@/lib/booking-package-combine";
import { overlapPackageIds, withBookingMarkup } from "@/lib/booking-markup";
import { inventoryApi, InventoryAgentItem, InventoryRoomTypeItem } from "@/lib/api/vendorApi";
import { bookingApi, Booking, BookingPaxDetail, BookingRoomAssignment, BookingPackageInfo } from "@/lib/api/bookingApi";
import { apiClient } from "@/lib/api/client";
import { PricingSheet, buildCostingLinesFromPricing, scaleCostingLinesToGroupTotal } from "../../../itinerary/components/PricingSheet";
import { DateRangeCalendar } from "../../new/[itineraryId]/components/DateRangeCalendar";
import { getDayItems } from "../../new/[itineraryId]/components/BookingDayAccordion";
import { expandHotelPackageDays } from "@/lib/package-days";
import type { PackageDayInfo } from "@/lib/package-days";
import type { DisplayItem } from "../../new/[itineraryId]/components/BookingDayAccordion";
import { PaxDetailsForm, buildEmptyPaxList, resizePaxList } from "../../new/[itineraryId]/components/PaxDetailsForm";
import { collectItineraryFlights, pruneAssignedFlights } from "@/lib/booking-pax-flights";
import { PaxSizeField, PaxRemovalDialog } from "../../new/[itineraryId]/components/PaxRemoval";
import { removePaxByIds, paxHasDetails } from "@/lib/booking-pax";
import { RoomAssignmentSection, buildRoomLabelLookup, pruneRoomAssignments } from "../../new/[itineraryId]/components/RoomAssignmentSection";
import { hasBookingRef } from "@/lib/booking-ref";
import { DayAccordion } from "../../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
} from "../../../itinerary/plan/[id]/components/planHelpers";
import { AddPackageDialog } from "../../components/AddPackageDialog";
import { BookingPackageMergePanel } from "./components/BookingPackageMergePanel";
import type { MergePanelPackage } from "./components/BookingPackageMergePanel";
import { BookingComparisonPanel, ComparisonSide, AddedServiceEntry } from "./components/BookingComparisonPanel";
import {
  SELECTION_KEYS,
  addItineraryDays,
  buildLegacyWorkingDays,
  countDayItems,
  countDaysByPackage,
  dayPackageId,
  dayPackageTitle,
  daySourceTitles,
  deleteDay,
  insertEmptyDay,
  insertItineraryAtDay,
  isoSpanDays,
  mergeDays,
  extendStay,
  moveDay,
  normalizeDays,
  removeItineraryDays,
  reorderDaysByPackages,
  shiftIsoDate,
} from "./components/booking-days";
import { ExtendStayControl } from "./components/ExtendStayControl";
import { clampNights, dayDateOffset, findStaySourceDay, hotelNamesOf } from "@/lib/booking-nights";
import type { NightKind } from "@/lib/booking-nights";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";
import { parseAmendQuery } from "@/lib/booking-amend";
import { AmendBookingEditor } from "./components/AmendBookingEditor";

// ─────────────────────────────────────────────────────────────────────────────
// /bookings/[id]/edit
//
// ONE working list of days (numbered 1..N) that the office edits directly:
//   • merge any days they pick (adjacent or not, same itinerary or not),
//   • add / move / delete days,
//   • add or remove the items (hotels, transport, flights, guides, permits,
//     activities…) of any day — original items included,
//   • add, re-order or remove whole itineraries — down to none at all.
// Nothing is saved automatically: edit freely, then press the Save button
// (top bar) to store EVERYTHING on the page at once. Undo / Redo (buttons or
// Ctrl/Cmd+Z) step through the history of day-list changes.
//
// How it is stored (no migration needed):
//   • Booking.itinerarySnapshot  = the working day list, exactly as shown here.
//   • Booking.itineraryIds/packages = the itineraries that still contribute.
//   • Booking.addedItems[_editor] = the booking AS ORIGINALLY BOOKED (days +
//     itinerary ids), so "Original Pricing Sheet — Locked" and the Original vs
//     Updated comparison keep working however much is changed.
// Bookings saved by the older Edit page (frozen snapshot + deleted days +
// inserted days + added items) are converted to a plain list when opened, and
// stored in the new shape on their first change.
// ─────────────────────────────────────────────────────────────────────────────

/** Reserved key inside Booking.addedItems — see the header comment above. */
const EDITOR_KEY = "_editor";
/** Reserved key the previous Edit page used for blank days inserted mid-itinerary (read once, to convert old bookings). */
const INSERTED_DAYS_KEY = "_insertedDayNumbers";

const HISTORY_LIMIT = 60;
const COALESCE_MS = 1200;

type Plan = { days: ItineraryDay[]; departureDate: string | null; returnDate: string | null };
type Base = { originalDays: ItineraryDay[]; originalIds: string[]; originalMeta: any; fallbackMeta: any };
type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
type SyncedRefs = { plan: Plan; paxSize: number; paxList: BookingPaxDetail[]; rooms: BookingRoomAssignment[]; agentId: string; bookingFileName: string; blockSingleInput: string; blockDoubleInput: string; blockTourLeaderInput: string };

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
  background: "#fff",
  border: "1px solid #F1F5F9",
  borderRadius: 16,
  padding: 20,
};

const fieldLabelStyle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase",
  letterSpacing: "0.04em", marginBottom: 6, display: "block",
};

const inputStyle: React.CSSProperties = {
  width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0",
  padding: "0 12px 0 36px", fontSize: 13, color: "#0F172A", outline: "none",
  boxSizing: "border-box",
};

const plainInputStyle: React.CSSProperties = {
  width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0",
  padding: "0 12px", fontSize: 13, color: "#0F172A", outline: "none",
  boxSizing: "border-box",
};

const toolbarBtn = (kind: "primary" | "soft" | "plain", disabled = false): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700,
  borderRadius: 8, padding: "7px 12px", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
  ...(kind === "primary"
    ? { color: "#fff", background: "#1D4ED8", border: "1px solid #1D4ED8" }
    : kind === "soft"
    ? { color: "#1D4ED8", background: "#EFF6FF", border: "1px solid #DBEAFE" }
    : { color: "#475569", background: "#F1F5F9", border: "1px solid #E2E8F0" }),
});

function InputWithIcon({ icon: Icon, ...props }: { icon: any } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div style={{ position: "relative" }}>
      <Icon size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
      <input {...props} style={inputStyle} />
    </div>
  );
}

// Fixed height for both the left (Booking Details + Travel Dates) and right
// (Pax Details + Itinerary Days) columns — same as the New Booking page.
const COLUMN_HEIGHT = "620px";

// ── Small pure helpers ───────────────────────────────────────────────────────

function newDayUid(): string {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const uidOf = (d: any): string => d?._uid as string;

/**
 * A pre night: marked `_nightExtension: "pre"` (every night added on the Edit page / New booking / Additional booking),
 * or — for older bookings whose night lost its marker — titled "Pre-night …" / a blank inserted pre-night day.
 * A day marked as anything else (post night, airport transfer) is never a pre night.
 */
function isPreNightDay(d: any): boolean {
  if (!d) return false;
  if (d._nightExtension) return d._nightExtension === "pre";
  if (d._airportTransfer) return false;
  return !!d._insertedBlank || /^\s*pre[\s-]?night\b/i.test(String(d.title ?? ""));
}

/** Gives every day a stable id (kept through merge / move / renumber) — React keys, open state and PDF-override bookkeeping use it. */
function ensureUids(days: ItineraryDay[]): ItineraryDay[] {
  let changed = false;
  const out = days.map((d) => {
    if (uidOf(d)) return d;
    changed = true;
    return { ...d, _uid: newDayUid() } as ItineraryDay;
  });
  return changed ? out : days;
}

/** Itineraries that own at least one day, in the order their first day appears. */
function ownerOrderedIds(days: ItineraryDay[]): string[] {
  const out: string[] = [];
  for (const d of days) {
    const id = dayPackageId(d);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Every itinerary still contributing to the booking: owners first, then ones that only survive as items inside merged days. */
function orderedPackageIds(days: ItineraryDay[]): string[] {
  const out = ownerOrderedIds(days);
  const push = (id?: string) => {
    if (id && !out.includes(id)) out.push(id);
  };
  for (const d of days as any[]) {
    for (const key of SELECTION_KEYS) (d[key] ?? []).forEach((it: any) => push(it?._sourcePackageId));
    (d.activities ?? []).forEach((a: any) => push(a?._sourcePackageId));
  }
  return out;
}

function dayTouchesPackage(day: any, pkgId: string): boolean {
  if (dayPackageId(day) === pkgId) return true;
  for (const key of SELECTION_KEYS) if ((day?.[key] ?? []).some((it: any) => it?._sourcePackageId === pkgId)) return true;
  return (day?.activities ?? []).some((a: any) => a?._sourcePackageId === pkgId);
}

/** Title of an itinerary that is only known through the items it left on merged days. */
function titleFromItems(days: ItineraryDay[], pkgId: string): string | undefined {
  for (const d of days as any[]) {
    for (const key of SELECTION_KEYS) {
      const hit = (d[key] ?? []).find((it: any) => it?._sourcePackageId === pkgId && it?._sourcePackageTitle);
      if (hit) return hit._sourcePackageTitle;
    }
  }
  return undefined;
}

/**
 * Days stored before itineraries were tagged per day (older bookings) carry no
 * owner. Give them one so "remove this itinerary" knows which days are its own:
 * a single-itinerary booking owns every day; for several, the recorded package
 * day-offsets decide.
 */
function assignPackageTags(
  days: any[],
  ids: string[],
  packages: BookingPackageInfo[] | null | undefined,
  titleOf: (id: string) => string | undefined,
): any[] {
  if (!ids.length || days.every((d) => dayPackageId(d))) return days;
  const tag = (d: any, id: string) => ({
    ...d,
    _packageItineraryId: id,
    packageItineraryId: id,
    _packageTitle: titleOf(id) ?? d.packageTitle,
    packageTitle: titleOf(id) ?? d.packageTitle,
  });
  if (ids.length === 1) return days.map((d) => (dayPackageId(d) ? d : tag(d, ids[0])));
  const pk = packages ?? [];
  if (pk.length !== ids.length) return days;
  return days.map((d, i) => {
    if (dayPackageId(d)) return d;
    let owner = -1;
    pk.forEach((p, idx) => {
      if ((p.dayOffset ?? 0) <= i) owner = idx;
    });
    return owner >= 0 ? tag(d, pk[owner].itineraryId) : d;
  });
}

/** Keeps the trip's return date in step with the number of days (an empty booking counts as a 1-day span). */
function syncReturnDate(p: Plan, prevLen: number, nextLen: number): Plan {
  const delta = Math.max(nextLen, 1) - Math.max(prevLen, 1);
  if (!delta || !p.returnDate) return p;
  let next = shiftIsoDate(p.returnDate, delta);
  if (p.departureDate && next < p.departureDate) next = p.departureDate;
  return { ...p, returnDate: next };
}

/** Swaps in a new day list, renumbering ids and moving the return date by however many days were gained / lost. */
function withDays(p: Plan, nextDays: ItineraryDay[]): Plan {
  const days = ensureUids(nextDays);
  return syncReturnDate({ ...p, days }, p.days.length, days.length);
}

function replaceDayByUid(days: ItineraryDay[], updated: ItineraryDay): ItineraryDay[] {
  const key = uidOf(updated);
  const idx = days.findIndex((d) => uidOf(d) === key);
  if (idx < 0) return days; // the day was deleted / merged away while an async edit was in flight
  const next = [...days];
  next[idx] = { ...updated, dayNumber: days[idx].dayNumber } as ItineraryDay;
  return next;
}

const itemSig = (it: DisplayItem) => `${it.type}|${it.name ?? ""}|${it.detail ?? ""}`;

const fmtDayDate = (iso: string) => format(new Date(iso + "T00:00:00"), "EEE, d MMM yyyy");
const fmtShortDate = (iso: string) => format(new Date(iso + "T00:00:00"), "d MMM");

function errMsg(e: any, fallback: string): string {
  const m = e?.response?.data?.message ?? e?.message ?? fallback;
  return Array.isArray(m) ? m.join(", ") : String(m);
}

// ─────────────────────────────────────────────────────────────────────────────

function EditBookingPage() {
  const { id: bookingId } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [base, setBase] = useState<Base | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  // VAT rate from Financial Policy settings — used so the "Direct Cost" line
  // items (buildCostingLinesFromPricing) match the same VAT-inclusive Guide/Staff
  // totals shown in the PricingSheet, which self-fetches this same rate.
  const [vatRate, setVatRate] = useState<number>(13);

  // Agent + booking file
  const [agents, setAgents] = useState<InventoryAgentItem[]>([]);
  const [agentId, setAgentId] = useState<string>("");
  const [bookingFileName, setBookingFileName] = useState("");

  // Block bookings only: how many Single / Double-Twin rooms are held. Kept as
  // text so the field can be cleared while typing; parsed on save.
  const [blockSingleInput, setBlockSingleInput] = useState("0");
  const [blockDoubleInput, setBlockDoubleInput] = useState("0");
  const [blockTourLeaderInput, setBlockTourLeaderInput] = useState("0");
  // A block booking only has the fields it was created with (agent, file name, pax size,
  // travel dates, room counts, itineraries / days) — pax details, room sharing, the booking
  // ref number and costing are hidden for it. Standard bookings show everything, as before.
  const isBlock = booking?.bookingType === "block";
  // Once QT Generate has run (the block booking has its ref number, and its pax details + room types are
  // saved) the booking is shown like a normal one: ref number, Pax Details and Room Sharing come back.
  // Costing stays hidden — a block booking has none.
  const qtDone = isBlock && hasBookingRef(booking);
  const showPaxAndRooms = !isBlock || qtDone;
  const showRefNumber = !isBlock || qtDone;

  // Pax size + pax details. Room booking is handled separately in `rooms`
  // (see RoomAssignmentSection) since a room is normally shared across
  // several pax rather than owned by a single pax.
  const [paxSize, setPaxSize] = useState<number>(1);
  const [paxList, setPaxList] = useState<BookingPaxDetail[]>([]);
  const [roomTypes, setRoomTypes] = useState<InventoryRoomTypeItem[]>([]);
  const [rooms, setRooms] = useState<BookingRoomAssignment[]>([]);

  // Inventory the "Add item" popup of the day editor needs (same as the itinerary plan page).
  const [vehicleTypes, setVehicleTypes] = useState<any[]>([]);
  const [guideRoles, setGuideRoles] = useState<any[]>([]);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<any[]>([]);
  const [inventoryReady, setInventoryReady] = useState(false);

  // Deleting a day outright is Super Admin / Admin / Administrator only, same
  // rule as the itinerary plan page's own delete-day control.
  const canDeleteItineraryDay = usePermission("itinerary.deleteDay");

  // ── The working plan: day list + travel dates, with undo / redo ────────────
  // `planRef` is the source of truth (so several changes in one event never
  // read a stale value); `plan` mirrors it for rendering.
  const [plan, setPlan] = useState<Plan>({ days: [], departureDate: null, returnDate: null });
  const planRef = useRef<Plan>(plan);
  const historyRef = useRef<{ past: Plan[]; future: Plan[] }>({ past: [], future: [] });
  const coalesceRef = useRef<{ key: string; at: number } | null>(null);
  const [, bumpHistory] = useReducer((n: number) => n + 1, 0);
  const { days, departureDate, returnDate } = plan;

  const commit = useCallback((update: (p: Plan) => Plan, opts?: { coalesceKey?: string }) => {
    const prev = planRef.current;
    const next = update(prev);
    if (next === prev) return;
    const now = Date.now();
    const co = coalesceRef.current;
    // Rapid-fire edits to the same thing (typing in a field, two calendar
    // clicks) become ONE undo step.
    const coalesce = !!opts?.coalesceKey && co?.key === opts.coalesceKey && now - co.at < COALESCE_MS;
    coalesceRef.current = opts?.coalesceKey ? { key: opts.coalesceKey, at: now } : null;
    planRef.current = next;
    setPlan(next);
    const h = historyRef.current;
    if (!coalesce) {
      h.past.push(prev);
      if (h.past.length > HISTORY_LIMIT) h.past.shift();
    }
    h.future = [];
    bumpHistory();
  }, []);

  const undo = useCallback(() => {
    const h = historyRef.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(planRef.current);
    coalesceRef.current = null;
    planRef.current = prev;
    setPlan(prev);
    bumpHistory();
  }, []);

  const redo = useCallback(() => {
    const h = historyRef.current;
    const nxt = h.future.pop();
    if (!nxt) return;
    h.past.push(planRef.current);
    coalesceRef.current = null;
    planRef.current = nxt;
    setPlan(nxt);
    bumpHistory();
  }, []);

  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;

  // ── Itineraries: cache of the source itineraries (for titles / pricing flags) ──
  const sourceCache = useRef<Record<string, any>>({});
  const [cacheTick, setCacheTick] = useState(0);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  // "Add package" on a day: the uid of the day the picker was opened from (null = closed).
  const [packageDayUid, setPackageDayUid] = useState<string | null>(null);
  const [packageDayError, setPackageDayError] = useState<string | null>(null);

  // ── Day-list UI state ──────────────────────────────────────────────────────
  const [openUids, setOpenUids] = useState<Record<string, boolean>>({});
  const [activeUid, setActiveUid] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  // Hides the "hotel package covers more days" banner for this visit.
  const [packageGapDismissed, setPackageGapDismissed] = useState(false);
  const noticeSeq = useRef(0);
  const dragDayRef = useRef<number | null>(null);
  const dayWrapRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const say = useCallback((text: string) => {
    noticeSeq.current += 1;
    setNotice({ id: noticeSeq.current, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice((n) => (n?.id === notice.id ? null : n)), 9000);
    return () => clearTimeout(t);
  }, [notice]);

  // ── Load ───────────────────────────────────────────────────────────────────
  const syncedRef = useRef<SyncedRefs | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const bk = await bookingApi.getOne(bookingId);

        // A booking can come from ONE OR MORE itineraries (itineraryIds, in the
        // order they were picked; itineraryId is only the first/primary one).
        const currentIds: string[] = bk.itineraryIds?.length ? bk.itineraryIds : bk.itineraryId ? [bk.itineraryId] : [];
        const rawAdded: Record<string, any> = (bk as any).addedItems ?? {};
        const editor = rawAdded[EDITOR_KEY];
        const isNewShape = editor?.version === 2 && Array.isArray(bk.itinerarySnapshot);
        // A day list that was stored as something other than day objects (e.g. [[],[]]) is
        // unusable — restore from the as-originally-booked copy kept next to it.
        const snapshotCorrupt =
          isNewShape && (bk.itinerarySnapshot as any[]).some((d: any) => !d || typeof d !== "object" || Array.isArray(d));
        const repaired = snapshotCorrupt && Array.isArray(editor?.originalDays);
        // The itineraries the booking was ORIGINALLY made from (for the locked
        // Original sheet). Older bookings never changed them, so = current.
        const originalIds: string[] = isNewShape && Array.isArray(editor.originalItineraryIds) ? editor.originalItineraryIds : currentIds;
        const allIds = Array.from(new Set([...currentIds, ...originalIds, ...overlapPackageIds(bk.itinerarySnapshot as any[])]));

        const [rawSources, usdRate, allAgents, allRoomTypes, financialPolicy, vTypes, gRoles, rTypes] = await Promise.all([
          Promise.all(
            allIds.map((id) =>
              itineraryApi.get(id).catch((err) => {
                // An itinerary that was only on the ORIGINAL booking may be gone — that must not block editing.
                if (currentIds.includes(id)) throw err;
                return null;
              }),
            ),
          ),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
          inventoryApi.listRoomTypes().catch(() => []),
          apiClient.get("/settings/financial-policy").then((r) => r.data).catch(() => null),
          fetchInventoryVehicleTypes().catch(() => []),
          fetchInventoryGuideRoles().catch(() => []),
          fetchInventoryRoomTypes().catch(() => []),
        ]);

        const sources = (rawSources as any[]).filter(Boolean);
        sourceCache.current = Object.fromEntries(sources.map((s) => [s.id, s]));
        const titleOf = (id: string) => sourceCache.current[id]?.title ?? bk.packages?.find((p) => p.itineraryId === id)?.title;

        // Pricing flags / metadata (hasGitFitPricing, hasTourLeader, groupSize,
        // selectedAgentIds, currency…). Days are NOT taken from here.
        const flagsFor = (ids: string[]) => {
          const srcs = ids.map((id) => sourceCache.current[id]).filter(Boolean);
          if (!srcs.length) return null;
          const combined = combineItinerariesForBooking(srcs, srcs.map(() => false)).itinerary;
          return withBookingMarkup(combined, (id) => sourceCache.current[id], ids, bk.itinerarySnapshot as any[]);
        };
        const minimalMeta = {
          days: [],
          numberOfDays: 0,
          destination: bk.destination ?? null,
          title: bk.itineraryTitle,
          currency: bk.currency ?? "USD",
        };
        const originalMeta: any = flagsFor(originalIds) ?? flagsFor(currentIds) ?? minimalMeta;

        // ── Original days (what the booking was first booked with) ──
        let originalDays: ItineraryDay[];
        if (isNewShape) {
          originalDays = Array.isArray(editor.originalDays) ? editor.originalDays : [];
        } else if (bk.itinerarySnapshot?.length) {
          originalDays = bk.itinerarySnapshot;
        } else {
          const srcs = currentIds.map((id) => sourceCache.current[id]).filter(Boolean);
          originalDays = srcs.length ? ((combineItinerariesForBooking(srcs).itinerary as any).days ?? []) : [];
        }

        // ── Working days ──
        let working: ItineraryDay[];
        if (isNewShape) {
          working = normalizeDays((repaired ? editor.originalDays : bk.itinerarySnapshot) as ItineraryDay[]);
        } else {
          // The backend tags each snapshot day with packageItineraryId/packageTitle;
          // mirror them to the underscore names the rest of the UI reads.
          const mirrored = originalDays.map((d: any) => ({
            ...d,
            _packageItineraryId: d._packageItineraryId ?? d.packageItineraryId,
            _packageTitle: d._packageTitle ?? d.packageTitle,
          }));
          const tagged = assignPackageTags(mirrored, currentIds, bk.packages, titleOf);

          const parsedAdded: Record<number, ItineraryDay> = {};
          for (const [k, v] of Object.entries(rawAdded)) {
            if (k === INSERTED_DAYS_KEY || k === EDITOR_KEY) continue;
            const n = Number(k);
            if (!Number.isNaN(n) && v) parsedAdded[n] = v as ItineraryDay;
          }
          const rawInserted = rawAdded[INSERTED_DAYS_KEY];
          const insertedDayNumbers: number[] = Array.isArray(rawInserted)
            ? Array.from(new Set<number>(rawInserted.map(Number).filter((n: number) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
            : [];

          working = buildLegacyWorkingDays({
            frozenDays: tagged as ItineraryDay[],
            deletedDayNumbers: bk.deletedDayNumbers ?? [],
            insertedDayNumbers,
            addedDays: parsedAdded,
            departureDate: bk.departureDate ?? null,
            returnDate: bk.returnDate ?? null,
          });
        }
        working = ensureUids(working);

        const firstPlan: Plan = {
          days: working,
          departureDate: bk.departureDate ?? null,
          returnDate: bk.returnDate ?? null,
        };
        planRef.current = firstPlan;
        historyRef.current = { past: [], future: [] };

        setBooking(bk);
        setBase({ originalDays, originalIds, originalMeta, fallbackMeta: originalMeta });
        setNprPerUsd(usdRate ?? 135);
        if ((financialPolicy as any)?.vatRate) setVatRate(Number((financialPolicy as any).vatRate));
        setAgents((allAgents as InventoryAgentItem[]) ?? []);
        setRoomTypes(((allRoomTypes as InventoryRoomTypeItem[]) ?? []).filter((rt) => rt.isActive !== false));
        setVehicleTypes((vTypes as any[]) ?? []);
        setGuideRoles((gRoles as any[]) ?? []);
        setInventoryRoomTypes(((rTypes as any[]) ?? []).filter((rt: any) => rt.isActive !== false));
        setInventoryReady(true);

        // Pre-fill everything from the existing booking.
        const size = bk.paxSize ?? bk.adultsCount ?? 1;
        const loadedPax = bk.paxDetails?.length ? bk.paxDetails : buildEmptyPaxList(size);
        const loadedRooms = bk.roomAssignments ?? [];
        setAgentId(bk.agentId ?? "");
        setBookingFileName(bk.bookingFileName ?? "");
        setBlockSingleInput(String(bk.blockSingleRooms ?? 0));
        setBlockDoubleInput(String(bk.blockDoubleTwinRooms ?? 0));
        setBlockTourLeaderInput(String(bk.blockTourLeaderRooms ?? 0));
        setPaxSize(size);
        setPaxList(loadedPax);
        setRooms(loadedRooms);
        setPlan(firstPlan);
        setOpenUids(working.length ? { [uidOf(working[0])]: true } : {});
        setCacheTick((t) => t + 1);

        // Nothing is saved just for opening the page: what's on screen IS what's stored.
        syncedRef.current = {
          // When repaired, a different object keeps the page marked as having unsaved changes until Save is pressed.
          plan: repaired ? { ...firstPlan } : firstPlan,
          paxSize: size,
          paxList: loadedPax,
          rooms: loadedRooms,
          agentId: bk.agentId ?? "",
          bookingFileName: bk.bookingFileName ?? "",
          blockSingleInput: String(bk.blockSingleRooms ?? 0),
          blockDoubleInput: String(bk.blockDoubleTwinRooms ?? 0),
          blockTourLeaderInput: String(bk.blockTourLeaderRooms ?? 0),
        };
        setHydrated(true);
        if (repaired) say("Your last saved changes were not stored correctly, so this booking was restored to its original days. Please redo your last edits.");
      } catch (e: any) {
        setError(errMsg(e, "Failed to load booking"));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [bookingId]);

  const selectedAgent = useMemo(() => agents.find((a) => a.id === agentId) ?? null, [agents, agentId]);

  // ── Itineraries currently on the booking (derived from the days) ──────────
  const packageIds = useMemo(() => orderedPackageIds(days), [days]);

  const packageInfos = useMemo(() => {
    const own = countDaysByPackage(days);
    return packageIds.map((id) => {
      const src = sourceCache.current[id];
      const saved = booking?.packages?.find((p) => p.itineraryId === id);
      const ownerDay = days.find((d) => dayPackageId(d) === id);
      return {
        itineraryId: id,
        title: src?.title ?? saved?.title ?? dayPackageTitle(ownerDay) ?? titleFromItems(days, id) ?? "Itinerary",
        destination: (src?.destination ?? saved?.destination ?? null) as string | null,
        numberOfDays: days.filter((d) => dayTouchesPackage(d, id)).length,
        dayOffset: Math.max(0, days.findIndex((d) => dayPackageId(d) === id)),
        ownDays: own[id] ?? 0,
      };
    });
    // cacheTick: sourceCache is a ref, so titles refresh when it fills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, packageIds, booking, cacheTick]);

  const overlapKey = overlapPackageIds(days).join(",");

  // Pricing flags / agents come from whichever itineraries are on the booking now.
  const meta = useMemo(() => {
    if (!base) return null;
    const srcs = packageIds.map((id) => sourceCache.current[id]).filter(Boolean);
    if (!srcs.length) return base.fallbackMeta;
    const combined = combineItinerariesForBooking(srcs, srcs.map(() => false)).itinerary as any;
    return withBookingMarkup(combined, (id) => sourceCache.current[id], packageIds, days) as any;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, packageIds, overlapKey, cacheTick]);

  const agentNames = useMemo(() => {
    const ids: string[] = meta?.selectedAgentIds ?? [];
    return agents.filter((a) => ids.includes(a.id)).map((a) => a.name);
  }, [agents, meta]);

  const hadItineraries = !!base && (base.originalIds.length > 0 || packageIds.length > 0);

  const headerTitle = packageInfos.length
    ? packageInfos.map((p) => p.title).join(" + ")
    : hadItineraries
    ? "No itineraries"
    : booking?.itineraryTitle ?? "Booking";

  // Read-only "Room" label shown on each pax's card in PaxDetailsForm,
  // derived live from the Room Sharing section.
  const roomLabelForPax = useMemo(() => buildRoomLabelLookup(paxList, rooms), [paxList, rooms]);

  // The airline items of the working day list — each pax card lists them so the office can tick which flights that
  // pax is on. A flight removed from its day simply stops being listed (and is dropped from the pax when saving).
  const itineraryFlights = useMemo(() => collectItineraryFlights(plan.days), [plan.days]);

  // Pax size can be adjusted just like on the New Booking page — either down
  // or up past the itinerary's original group size. Resizing preserves
  // already-entered pax details for anyone still within the new size.
  //
  // Growing adds blank forms at the end. SHRINKING never removes anyone by
  // itself: it opens a dialog and the user ticks exactly which travellers go
  // (see confirmPaxRemoval) — nothing changes until then.
  const [pendingPaxSize, setPendingPaxSize] = useState<number | null>(null);

  function handlePaxSizeChange(raw: number) {
    if (!base) return;
    const next = Math.max(1, Math.round(raw) || 1);
    if (next === paxList.length) return;
    if (next < paxList.length) {
      // A block booking usually has no traveller details yet, so there is nobody to
      // choose between — just shrink. If details were already filled in (via an
      // amendment), fall through to the normal "who goes" dialog.
      if (isBlock && !paxList.some(paxHasDetails)) {
        const trimmed = paxList.slice(0, next);
        setPaxSize(next);
        setPaxList(trimmed);
        setRooms((prevRooms) => pruneRoomAssignments(prevRooms, trimmed));
        return;
      }
      setPendingPaxSize(next);
      return;
    }
    const resized = resizePaxList(paxList, next);
    setPaxSize(next);
    setPaxList(resized);
  }

  function confirmPaxRemoval(removeIds: string[]) {
    const resized = removePaxByIds(paxList, removeIds);
    setPendingPaxSize(null);
    if (resized.length === 0) return;
    setPaxSize(resized.length);
    setPaxList(resized);
    // Drop the removed pax from room assignments too.
    setRooms((prevRooms) => pruneRoomAssignments(prevRooms, resized));
  }

  // ── Effective itinerary + costing ─────────────────────────────────────────
  const hasDays = days.length > 0;

  const effectiveItinerary = useMemo(() => {
    if (!meta) return null;
    return {
      ...meta,
      days,
      numberOfDays: days.length,
      totalDays: days.length,
      totalNights: Math.max(0, days.length - 1),
    };
  }, [meta, days]);

  const costingCurrency: string = effectiveItinerary?.currency ?? booking?.currency ?? "USD";

  const pricingTierChanged = !!meta && (paxSize > 6) !== ((meta.groupSize ?? 1) > 6);

  // buildCostingLinesFromPricing returns each category's per-person, pre-markup
  // rate for this pax-size column — scaled to the group total exactly as the
  // New Booking page does, so what's shown here is what gets saved.
  const costingLines = useMemo(() => {
    if (!effectiveItinerary || !hasDays) return [];
    const perPersonLines = buildCostingLinesFromPricing(effectiveItinerary, nprPerUsd, agentNames, 0, costingCurrency, vatRate, paxSize);
    return scaleCostingLinesToGroupTotal(perPersonLines, effectiveItinerary, paxSize);
  }, [effectiveItinerary, hasDays, nprPerUsd, agentNames, costingCurrency, vatRate, paxSize]);

  const updatedTotalsByCurrency = useMemo(
    () => costingLines.reduce<Record<string, number>>((acc, l) => { acc[l.currency] = (acc[l.currency] ?? 0) + l.total; return acc; }, {}),
    [costingLines],
  );

  // ── Original (locked) itinerary for the "Original Pricing Sheet" ──────────
  // The booking as first booked — frozen days, with the pricing flags of the
  // itineraries it was first made from.
  const originalItineraryForSheet = useMemo(
    () => (base ? { ...base.originalMeta, days: base.originalDays } : null),
    [base],
  );
  const originalPaxSize = booking?.originalCosting?.groupSize ?? booking?.paxSize ?? paxSize;

  // ── Original vs Updated comparison ─────────────────────────────────────────
  const originalItemCount = useMemo(
    () => (base?.originalDays ?? []).reduce((sum: number, d: ItineraryDay) => sum + getDayItems(d).length, 0),
    [base],
  );
  const updatedItemCount = useMemo(() => days.reduce((sum, d) => sum + getDayItems(d).length, 0), [days]);

  // Items that are on the booking now but weren't originally booked.
  const addedServices: AddedServiceEntry[] = useMemo(() => {
    const pool = new Map<string, number>();
    for (const d of base?.originalDays ?? []) {
      for (const it of getDayItems(d)) pool.set(itemSig(it), (pool.get(itemSig(it)) ?? 0) + 1);
    }
    const out: AddedServiceEntry[] = [];
    for (const d of days) {
      for (const it of getDayItems(d)) {
        const sig = itemSig(it);
        const left = pool.get(sig) ?? 0;
        if (left > 0) pool.set(sig, left - 1);
        else out.push({ dayNumber: d.dayNumber, type: it.type, name: it.name, detail: it.detail });
      }
    }
    return out;
  }, [base, days]);

  const originalSide: ComparisonSide = {
    totalsByCurrency: booking?.originalCosting?.totalsByCurrency ?? {},
    paxSize: booking?.originalCosting?.groupSize ?? booking?.paxSize ?? paxSize,
    departureDate: booking?.originalCosting ? (booking?.departureDate ?? departureDate) : departureDate,
    returnDate: booking?.originalCosting ? (booking?.returnDate ?? returnDate) : returnDate,
    itemCount: originalItemCount,
  };
  const updatedSide: ComparisonSide = {
    totalsByCurrency: updatedTotalsByCurrency,
    paxSize,
    departureDate,
    returnDate,
    itemCount: updatedItemCount,
  };
  const originalTotalsFlat = Object.entries(originalSide.totalsByCurrency).map(([k, v]) => `${k}:${v}`).join(",");
  const updatedTotalsFlat = Object.entries(updatedSide.totalsByCurrency).map(([k, v]) => `${k}:${v}`).join(",");
  const showComparison = !!booking?.originalCosting && (addedServices.length > 0 || originalTotalsFlat !== updatedTotalsFlat);

  // ── Manual save (the Save button) ──────────────────────────────────────────
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const saver = useRef<{ dirty: boolean; running: Promise<boolean> | null }>({
    dirty: false,
    running: null,
  });
  const hasSavedRef = useRef(false);

  // Always holds what the next save needs (read at save time, never stale).
  const latestRef = useRef<any>(null);
  latestRef.current = {
    booking, base, plan, paxSize, paxList, rooms, agentId, bookingFileName, selectedAgent,
    isBlock, blockSingleInput, blockDoubleInput, blockTourLeaderInput,
    costingLines, costingCurrency, packageIds, packageInfos,
  };

  const doSave = useCallback(async () => {
    const L = latestRef.current;
    if (!L?.booking || !L.base) return;
    const pl: Plan = L.plan;

    // Dates are only sent once BOTH are picked, so a half-chosen range never
    // overwrites the stored one.
    const dates = pl.departureDate && pl.returnDate ? { departureDate: pl.departureDate, returnDate: pl.returnDate } : {};

    // Stamp each pax's roomTypeId/roomTypeName from whichever room they're connected to.
    const paxDetailsWithRooms = pruneAssignedFlights(L.paxList as BookingPaxDetail[], collectItineraryFlights(pl.days)).map((pax) => {
      const room = (L.rooms as BookingRoomAssignment[]).find((r) => r.paxIds.includes(pax.id));
      return { ...pax, roomTypeId: room?.roomTypeId ?? null, roomTypeName: room?.roomTypeName ?? null };
    });

    const lines = L.costingLines as any[];
    const totalsByCurrency = lines.reduce<Record<string, number>>((acc, l) => {
      acc[l.currency] = (acc[l.currency] ?? 0) + l.total;
      return acc;
    }, {});
    // totalAmount/balanceAmount are sent explicitly (belt-and-suspenders with the
    // backend re-deriving them from `costing`) so the stored total never drifts.
    const recomputedTotal = totalsByCurrency[L.costingCurrency] ?? Object.values(totalsByCurrency)[0] ?? 0;
    const paidSoFar = L.booking.paidAmount ?? 0;

    const packages: BookingPackageInfo[] = (L.packageInfos as any[]).map((p) => ({
      itineraryId: p.itineraryId,
      title: p.title,
      destination: p.destination,
      numberOfDays: p.numberOfDays,
      dayOffset: p.dayOffset,
      overlapsWithPrevious: false,
    }));

    // Block bookings: room counts are part of the booking, and at least one room must be held.
    const toRoomCount = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
    const blockRooms = L.isBlock
      ? {
          blockSingleRooms: toRoomCount(L.blockSingleInput),
          blockDoubleTwinRooms: toRoomCount(L.blockDoubleInput),
          blockTourLeaderRooms: toRoomCount(L.blockTourLeaderInput),
        }
      : {};
    if (
      L.isBlock &&
      (blockRooms as any).blockSingleRooms + (blockRooms as any).blockDoubleTwinRooms + (blockRooms as any).blockTourLeaderRooms < 1
    ) {
      throw new Error("A block booking needs at least one single, double/twin or tour leader room.");
    }

    const res = await bookingApi.update(L.booking.id, {
      // The working day list IS the booking's itinerary now. itineraryIds may be
      // empty (every itinerary removed); the backend stores both as sent.
      itineraryIds: L.packageIds,
      itinerarySnapshot: pl.days,
      packages,
      agentId: L.agentId || undefined,
      agentName: L.selectedAgent?.name,
      bookingFileName: L.bookingFileName.trim() || undefined,
      ...blockRooms,
      ...dates,
      adultsCount: L.paxSize,
      paxSize: L.paxSize,
      paxDetails: paxDetailsWithRooms,
      roomAssignments: L.rooms,
      currency: L.costingCurrency,
      costing: {
        lines: lines.map((l) => ({ ...l, dayNumber: null })),
        totalsByCurrency,
        groupSize: L.paxSize,
        generatedAt: new Date().toISOString(),
      },
      totalAmount: recomputedTotal,
      balanceAmount: Math.max(0, recomputedTotal - paidSoFar),
      // Keeps the booking as ORIGINALLY booked next to the working list, so the
      // locked Original sheet and Original vs Updated always have a baseline.
      // (Everything added / merged / removed is already inside the day list.)
      addedItems: {
        [EDITOR_KEY]: { version: 2, originalDays: L.base.originalDays, originalItineraryIds: L.base.originalIds },
      } as any,
      deletedDayNumbers: [],
    });

    syncedRef.current = {
      plan: pl,
      paxSize: L.paxSize,
      paxList: L.paxList,
      rooms: L.rooms,
      agentId: L.agentId,
      bookingFileName: L.bookingFileName,
      blockSingleInput: L.blockSingleInput,
      blockDoubleInput: L.blockDoubleInput,
      blockTourLeaderInput: L.blockTourLeaderInput,
    };
    // Pick up what the server stamped (originalCosting on the first edit, totals…).
    setBooking((prev) => (prev ? { ...prev, ...res } : prev));
  }, []);

  /** Saves right now (joins a save that's already running). Resolves false if it failed. */
  const saveNow = useCallback((): Promise<boolean> => {
    const s = saver.current;
    if (s.running) return s.running;
    s.running = (async () => {
      let ok = true;
      while (s.dirty) {
        s.dirty = false;
        setSaveState("saving");
        try {
          await doSave();
          hasSavedRef.current = true;
          setSaveError(null);
        } catch (e: any) {
          s.dirty = true;
          ok = false;
          setSaveError(errMsg(e, "Failed to save booking"));
          setSaveState("error");
          break;
        }
      }
      if (ok) setSaveState("saved");
      return ok;
    })().finally(() => {
      s.running = null;
    });
    return s.running;
  }, [doSave]);

  // Only FLAGS the page as having unsaved changes — it never saves by itself and
  // does no work per keystroke beyond this (the state setters below bail out
  // without re-rendering once the value is already "dirty" / true).
  const markDirty = useCallback(() => {
    const s = saver.current;
    s.dirty = true;
    setTouched(true);
    setSaveState((prev) => (s.running ? prev : "dirty"));
  }, []);

  // Any change to anything that's saved marks the page as unsaved.
  useEffect(() => {
    if (!hydrated) return;
    const sy = syncedRef.current;
    if (
      sy &&
      sy.plan === plan && sy.paxSize === paxSize && sy.paxList === paxList &&
      sy.rooms === rooms && sy.agentId === agentId && sy.bookingFileName === bookingFileName &&
      sy.blockSingleInput === blockSingleInput && sy.blockDoubleInput === blockDoubleInput &&
      sy.blockTourLeaderInput === blockTourLeaderInput
    ) {
      // Identical to what's already stored (e.g. everything undone back to the saved state).
      const s = saver.current;
      if (!s.running) {
        s.dirty = false;
        setSaveState((prev) => (prev === "dirty" ? "idle" : prev));
      }
      return;
    }
    markDirty();
  }, [hydrated, plan, paxSize, paxList, rooms, agentId, bookingFileName, blockSingleInput, blockDoubleInput, blockTourLeaderInput, markDirty]);

  const invalidateBooking = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: (q) => {
        const k = q.queryKey?.[0];
        // "booking-suppliers" / "department-dashboard" hold the per-item statuses, which a save can set back to Pending.
        return k === "booking" || k === "bookings" || k === "booking-suppliers" || k === "department-dashboard";
      },
    });
  }, [queryClient]);

  // Leaving the page: nothing is saved automatically, but if the Save button
  // was used, make sure other pages refetch the updated booking.
  useEffect(() => {
    return () => {
      if (hasSavedRef.current) invalidateBooking();
    };
  }, [invalidateBooking]);

  // Warn if the tab is closed / reloaded while there are unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = saver.current;
      if (s.dirty || s.running) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y — but never while typing in a field (the field keeps its own undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  /**
   * The Save button: saves everything on the page right now (days, travel
   * dates, pax, rooms, agent, file name, costing). Forces a save even when
   * nothing is pending, so a click always really writes to the server.
   */
  async function handleSaveClick() {
    if (saver.current.running) {
      await saver.current.running; // let the save in flight finish, then save again below
    }
    saver.current.dirty = true;
    await saveNow();
  }

  async function handleBack() {
    const s = saver.current;
    if (s.running) await s.running; // let a save that's already in flight finish first
    if (s.dirty && !window.confirm("You have unsaved changes. Leave this page without saving?")) return;
    invalidateBooking();
    router.push(`/bookings/${bookingId}`);
  }

  // ── Day-list actions (all instant, all undoable; stored when Save is pressed) ──
  // A day normally takes its date from its position (departure + day number − 1). A day with a pinned date
  // (`_additionalDate`, set when a pre night in front of it is removed — see handleDeleteDay) keeps exactly that date.
  const dateFor = (n: number): string | null => {
    const day = days.find((d) => d.dayNumber === n) as any;
    const pinned = day?._additionalDate;
    if (typeof pinned === "string" && /^\d{4}-\d{2}-\d{2}$/.test(pinned.trim().slice(0, 10))) return pinned.trim().slice(0, 10);
    return departureDate ? shiftIsoDate(departureDate, dayDateOffset(day, n)) : null;
  };
  const openOnly = (uid: string | undefined) => {
    if (uid) setOpenUids((prev) => ({ ...prev, [uid]: true }));
  };

  /** The day editor (DayAccordion) reports every change to a day through here. */
  function handleUpdateDay(updated: ItineraryDay) {
    // A hotel item on THIS day may just have been given a multi-day package
    // (e.g. 2N/3D). Its remaining days are added right away, so the booking's
    // days and return date cover the whole package (lib/package-days.ts).
    // Only this day is checked — older, not-yet-expanded packages elsewhere
    // are still left to the "Add package days" banner. Packages already
    // expanded are stamped, so this never adds days twice.
    const expandOnDay = (days: ItineraryDay[]) => {
      const target = days.find((d) => uidOf(d) === uidOf(updated));
      return target ? expandHotelPackageDays(days, { onlyDayNumbers: [target.dayNumber] }) : null;
    };
    const basePreview = replaceDayByUid(planRef.current.days, updated);
    const preview = basePreview === planRef.current.days ? null : expandOnDay(basePreview);

    commit((p) => {
      const nextDays = replaceDayByUid(p.days, updated);
      if (nextDays === p.days) return p;
      const r = expandOnDay(nextDays);
      if (r?.changed) return withDays(p, normalizeDays(r.days as ItineraryDay[]));
      return { ...p, days: nextDays };
    }, { coalesceKey: `day-${uidOf(updated)}` });

    if (preview?.changed && preview.added > 0) {
      say(
        `Added ${preview.added} day${preview.added === 1 ? "" : "s"} for the hotel package — the travel dates moved with ${preview.added === 1 ? "it" : "them"}.`,
      );
    }
  }

  function handleReorderDay(from: number, to: number) {
    commit((p) => {
      const nextDays = moveDay(p.days, from, to);
      return nextDays === p.days ? p : { ...p, days: nextDays };
    });
  }

  function handleDeleteDay(dayNumber: number) {
    commit((p) => {
      const out = withDays(p, deleteDay(p.days, dayNumber));
      // Removing a PRE night must never move any other day's date. Dates run on from the departure date (day N =
      // departure + N − 1) unless a day carries its own pinned date (`_additionalDate`), so:
      //   • every day AFTER the removed one moves up one place, so the departure date moves one day LATER — each of those
      //     days (the arrival / trip days) keeps exactly the date it had; the return date stays put;
      //   • every day BEFORE it (the pre nights in front of it) would slide a day later with the departure date, so each
      //     one without a pinned date is pinned to the date it has right now: removing pre night 2 of 1 Jan / 2 Jan, with
      //     the arrival on 3 Jan, leaves 1 Jan and 3 Jan exactly as they were.
      // This does not depend on what sits in front of the trip (a pre night, an airport arrival …) — it only looks at
      // where the removed day was. Other deletions behave exactly as before.
      const removedIdx = p.days.findIndex((d) => d.dayNumber === dayNumber);
      const removed = (removedIdx >= 0 ? p.days[removedIdx] : null) as any;
      if (!isPreNightDay(removed) || !p.departureDate) return out;
      const pinned = out.days.map((d, i) => {
        if (i >= removedIdx) return d;
        const existing = (d as any)._additionalDate;
        if (typeof existing === "string" && /^\d{4}-\d{2}-\d{2}$/.test(existing.trim().slice(0, 10))) return d; // already pinned — keep it
        return { ...d, _additionalDate: shiftIsoDate(p.departureDate as string, dayDateOffset(d, i + 1)) } as ItineraryDay;
      });
      return { ...out, days: pinned, departureDate: shiftIsoDate(p.departureDate, 1), returnDate: p.returnDate };
    });
    say(`Day ${dayNumber} deleted.`);
  }

  function handleAddDay(position: number) {
    commit((p) => {
      const out = withDays(p, insertEmptyDay(p.days, position));
      // A new first day takes the date BEFORE departure, so every existing day keeps its date.
      if (position === 1 && p.days.length > 0 && p.departureDate) {
        return { ...out, departureDate: shiftIsoDate(p.departureDate, -1), returnDate: p.returnDate };
      }
      return out;
    });
    openOnly(uidOf(planRef.current.days[Math.max(0, position - 1)]));
  }

  /**
   * Pre night / Post night — extends the stay at the hotel(s) on the FIRST day /
   * the LAST day that has a hotel. Adds that many new days (each with a copy of the hotel) before
   * the first / after the last day, and moves the travel dates to match:
   * pre nights move the DEPARTURE date earlier, post nights move the RETURN
   * date later. Every existing day keeps its date. One undo step.
   */
  function handleExtendStay(kind: NightKind, raw: number) {
    const n = clampNights(raw);
    if (!extendStay(planRef.current.days, kind, n).added) return;
    let names: string[] = [];
    commit((p) => {
      const r = extendStay(p.days, kind, n);
      if (!r.added) return p;
      names = r.hotelNames;
      const out = withDays(p, r.days);
      if (kind === "pre") {
        // The new first nights take the dates BEFORE departure; the return date stays where it was.
        // If the night that was first until now has a pinned date (a pre night in front of it was deleted earlier), the
        // new nights are dated directly before THAT date instead, so no two nights land on the same date.
        const firstPin = String((p.days[0] as any)?._additionalDate ?? "").trim().slice(0, 10);
        const days = /^\d{4}-\d{2}-\d{2}$/.test(firstPin)
          ? out.days.map((d, i) => (i < r.added ? ({ ...d, _additionalDate: shiftIsoDate(firstPin, i - r.added) } as ItineraryDay) : d))
          : out.days;
        return {
          ...out,
          days,
          departureDate: p.departureDate ? shiftIsoDate(p.departureDate, -r.added) : p.departureDate,
          returnDate: p.returnDate,
        };
      }
      // withDays has already moved the return date later by the number of days added.
      return out;
    });
    const after = planRef.current;
    openOnly(uidOf(kind === "pre" ? after.days[0] : after.days[after.days.length - 1]));
    const dateNote =
      kind === "pre"
        ? after.departureDate ? ` — departure is now ${fmtDayDate(after.departureDate)}` : ""
        : after.returnDate ? ` — return is now ${fmtDayDate(after.returnDate)}` : "";
    say(`Added ${n} ${kind === "pre" ? "pre" : "post"}-night${n === 1 ? "" : "s"} at ${names.join(", ")}${dateNote}.`);
  }

  function handleClearAllDays() {
    if (!days.length) return;
    if (!window.confirm(`Remove all ${days.length} day${days.length === 1 ? "" : "s"} (and every item on them) from this booking? You can undo this.`)) return;
    commit((p) => withDays(p, []));
    setSelected(new Set());
    setSelectMode(false);
    say("All days removed — the booking is empty.");
  }

  function toggleSelect(uid: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }

  function handleMergeSelected() {
    const numbers = planRef.current.days.filter((d) => selected.has(uidOf(d))).map((d) => d.dayNumber);
    if (numbers.length < 2) return;
    const preview = mergeDays(planRef.current.days, numbers);
    if (!preview.removed) return;
    commit((p) => withDays(p, mergeDays(p.days, numbers).days));
    openOnly(uidOf(planRef.current.days[preview.targetDayNumber - 1]));
    exitSelectMode();
    say(`Merged Days ${numbers.join(", ")} into Day ${preview.targetDayNumber} — every item was kept.`);
  }

  /**
   * Gives every multi-day hotel package on the booking its full set of days
   * (e.g. a 2N/3D package picked on one day → 3 days), with the package's own
   * day titles + activities. The return date moves with the day count, and
   * the whole thing is one undo step. Bookings created from now on already
   * come with these days; this is for ones saved before that, and it never
   * runs by itself — opening a booking never changes it.
   */
  function handleAddPackageDays() {
    const preview = expandHotelPackageDays(planRef.current.days);
    if (!preview.changed) return;
    commit((p) => {
      const r = expandHotelPackageDays(p.days);
      if (!r.changed) return p;
      return withDays(p, normalizeDays(r.days as ItineraryDay[]));
    });
    setPackageGapDismissed(true);
    say(
      preview.added > 0
        ? `Added ${preview.added} day${preview.added === 1 ? "" : "s"} for the hotel package${preview.added === 1 ? "" : "s"} — the travel dates moved with them.`
        : "Hotel package details added to the days.",
    );
  }

  function handleMatchDatesToDays() {
    commit((p) => {
      if (!p.departureDate) return p;
      const ret = shiftIsoDate(p.departureDate, Math.max(0, p.days.length - 1));
      return ret === p.returnDate ? p : { ...p, returnDate: ret };
    });
  }

  // ── Itinerary actions ──────────────────────────────────────────────────────
  async function handleAddPackage(id: string, position: "start" | "end") {
    if (orderedPackageIds(planRef.current.days).includes(id)) return;
    setMergeBusy(true);
    setMergeError(null);
    try {
      if (!sourceCache.current[id]) sourceCache.current[id] = await itineraryApi.get(id);
      const src = sourceCache.current[id];
      if (!src?.days?.length) throw new Error(`"${src?.title ?? "That itinerary"}" has no days to add`);
      commit((p) => {
        if (orderedPackageIds(p.days).includes(id)) return p;
        return withDays(p, addItineraryDays(p.days, src, position).days);
      });
      setCacheTick((t) => t + 1);
      say(`Added "${src.title}" ${position === "start" ? "at the start" : "at the end"}.`);
    } catch (e: any) {
      setMergeError(errMsg(e, "Failed to load that itinerary"));
    } finally {
      setMergeBusy(false);
    }
  }

  /**
   * "Add package" on one day: the itinerary's Day 1 merges into that day, its
   * other days are added right after it and the booking's later days move
   * down. One undo step; the return date moves with the day count.
   */
  async function handleAddPackageAtDay(id: string) {
    const uid = packageDayUid;
    if (!uid) return;
    if (orderedPackageIds(planRef.current.days).includes(id)) {
      setPackageDayError("That itinerary is already on this booking.");
      return;
    }
    setMergeBusy(true);
    setPackageDayError(null);
    try {
      if (!sourceCache.current[id]) sourceCache.current[id] = await itineraryApi.get(id);
      const src = sourceCache.current[id];
      if (!src?.days?.length) throw new Error(`"${src?.title ?? "That itinerary"}" has no days to add`);

      let landed: { targetDayNumber: number; added: number } | null = null;
      commit((p) => {
        if (orderedPackageIds(p.days).includes(id)) return p;
        const target = p.days.find((d) => uidOf(d) === uid);
        if (!target) return p; // the day was deleted while the itinerary loaded
        const r = insertItineraryAtDay(p.days, src, target.dayNumber);
        landed = { targetDayNumber: r.targetDayNumber, added: r.added };
        return withDays(p, r.days);
      });
      if (!landed) throw new Error("That day is no longer on the booking");
      const { targetDayNumber, added } = landed as { targetDayNumber: number; added: number };

      openOnly(uid);
      setCacheTick((t) => t + 1);
      setPackageDayUid(null);
      say(
        added > 0
          ? `Added "${src.title}" — its Day 1 is merged into Day ${targetDayNumber} and its other ${added} day${added === 1 ? "" : "s"} follow as Day ${targetDayNumber + 1}${added > 1 ? `–${targetDayNumber + added}` : ""}.`
          : `Added "${src.title}" — merged into Day ${targetDayNumber}.`,
      );
    } catch (e: any) {
      setPackageDayError(errMsg(e, "Failed to load that itinerary"));
    } finally {
      setMergeBusy(false);
    }
  }

  function handleRemovePackage(id: string) {
    const title = packageInfos.find((p) => p.itineraryId === id)?.title ?? "Itinerary";
    commit((p) => {
      const isLast = orderedPackageIds(p.days).length <= 1;
      return withDays(p, removeItineraryDays(p.days, id, isLast).days);
    });
    say(`Removed "${title}" from the booking.`);
  }

  function handleMovePackage(index: number, direction: -1 | 1) {
    commit((p) => {
      const ids = ownerOrderedIds(p.days);
      const j = index + direction;
      if (index < 0 || index >= ids.length || j < 0 || j >= ids.length) return p;
      [ids[index], ids[j]] = [ids[j], ids[index]];
      return { ...p, days: reorderDaysByPackages(p.days, ids) };
    });
  }

  // ── Derived display values ────────────────────────────────────────────────
  const syntheticItinerary = useMemo(
    () =>
      ({
        // Not a UUID on purpose: DayAccordion only loads comment threads for real itinerary ids.
        id: `booking-edit-${bookingId}`,
        title: "Booking itinerary",
        groupSize: Math.max(1, paxSize || 1),
        hasTourLeader: !!meta?.hasTourLeader,
        tourLeaderCount: meta?.tourLeaderCount ?? 0,
        hasGitFitPricing: true,
        hasAgentPricing: !!meta?.hasAgentPricing,
        selectedAgentIds: meta?.selectedAgentIds ?? [],
        currency: meta?.currency ?? "USD",
        isLocked: false,
      }) as any,
    [bookingId, paxSize, meta],
  );
  const gitFitType: "GIT" | "FIT" = paxSize > 6 ? "GIT" : "FIT";

  const mergePanelPackages: MergePanelPackage[] = packageInfos.map((p) => ({
    id: p.itineraryId,
    title: p.title,
    destination: p.destination,
    numberOfDays: p.numberOfDays,
    isNew: !!base && !base.originalIds.includes(p.itineraryId),
    movable: p.ownDays > 0,
  }));

  const totalItems = useMemo(() => days.reduce((sum, d) => sum + countDayItems(d), 0), [days]);

  // Multi-day hotel packages whose days aren't on the booking yet (see
  // lib/package-days.ts). Empty for bookings created with the package days
  // already in (their hotel selections are stamped as expanded).
  const packageGap = useMemo(() => {
    const r = expandHotelPackageDays(days);
    if (!r.changed || r.added <= 0) return null;
    const hadInfo = new Set(
      (days as any[]).filter((d) => (d._packageDays ?? []).length).map((d) => uidOf(d)),
    );
    const names: string[] = [];
    for (const d of r.days as any[]) {
      if (hadInfo.has(uidOf(d))) continue;
      for (const info of (d._packageDays ?? []) as PackageDayInfo[]) {
        if (info.dayIndex !== 1) continue;
        const label = `${info.packageName}${info.duration ? ` (${info.duration})` : ` (${info.totalDays} days)`}`;
        if (!names.includes(label)) names.push(label);
      }
    }
    return { added: r.added, names };
  }, [days]);
  const distinctOwners = new Set(days.map((d) => dayPackageId(d)).filter(Boolean));
  const showPackageHeaders = distinctOwners.size > 1;
  const dateSpan = isoSpanDays(departureDate, returnDate);
  const datesMismatch = hasDays && dateSpan > 0 && dateSpan !== days.length;
  const selectedCount = days.filter((d) => selected.has(uidOf(d))).length;
  const showPdfNote = !!booking?.pdfBodyHtml && touched;

  // ───────────────────────────────────────────────────────────────────────────

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={28} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading booking…</p>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error || !base || !booking || !meta) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#EF4444", fontSize: 14, marginBottom: 8 }}>{error ?? "Booking not found."}</p>
        <button onClick={() => router.back()} style={{ color: "#1D4ED8", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  const statusPill = (() => {
    const base: React.CSSProperties = { display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, padding: "6px 10px", borderRadius: 8 };
    if (saveState === "saving") return <span style={{ ...base, color: "#475569", background: "#F1F5F9" }}><Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> Saving…</span>;
    if (saveState === "dirty") return <span style={{ ...base, color: "#B45309", background: "#FFFBEB" }}><AlertCircle size={13} /> Unsaved changes</span>;
    if (saveState === "error") {
      return (
        <button
          type="button"
          onClick={() => void saveNow()}
          title={saveError ?? "Couldn't save"}
          style={{ ...base, color: "#B91C1C", background: "#FEF2F2", border: "1px solid #FECACA", cursor: "pointer" }}
        >
          <AlertCircle size={13} /> Couldn&apos;t save — retry
        </button>
      );
    }
    if (saveState === "saved") return <span style={{ ...base, color: "#15803D", background: "#F0FDF4" }}><CheckCircle2 size={13} /> All changes saved</span>;
    // idle: nothing has changed since the booking was loaded, so everything is already saved.
    return <span style={{ ...base, color: "#15803D", background: "#F0FDF4" }}><CheckCircle2 size={13} /> All changes saved</span>;
  })();

  const isSaving = saveState === "saving";

  const undoRedoBtn = (disabled: boolean): React.CSSProperties => ({
    width: 34, height: 34, borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", color: "#334155",
    display: "flex", alignItems: "center", justifyContent: "center",
    cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1,
  });

  const addDayOptions: { value: number; label: string }[] = [];
  if (days.length === 0) {
    addDayOptions.push({ value: 1, label: "Day 1" });
  } else {
    addDayOptions.push({ value: days.length + 1, label: `At the end (Day ${days.length + 1})` });
    for (let n = 1; n <= days.length; n++) {
      const firstDate = n === 1 ? dateFor(1) : null;
      const dt = n === 1 && firstDate ? shiftIsoDate(firstDate, -1) : dateFor(n);
      addDayOptions.push({ value: n, label: `Before Day ${n}${dt ? ` · ${fmtShortDate(dt)}` : ""}` });
    }
  }

  return (
    <Can
      fallback={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
          <AccessDeniedFallback mode="inline" action="edit this booking" />
        </div>
      }
    >
    <div style={{ minHeight: "100vh", background: "#F8FAFC", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", overflowX: "hidden" }}>
      <style>{`
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @media print{
          .no-print{display:none!important}
          body{background:#fff!important}
          .booking-left-col,.booking-right-col{max-height:none!important;height:auto!important;overflow:visible!important}
        }
      `}</style>

      {/* ── TOP BAR ──────────────────────────────────────────────────── */}
      <div className="no-print" style={{
        background: "#fff", borderBottom: "1px solid #F1F5F9", padding: "14px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        position: "sticky", top: 0, zIndex: 40,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <button
            onClick={handleBack}
            style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, flexShrink: 0 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Edit Booking — {headerTitle}</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>
              {days.length} day{days.length === 1 ? "" : "s"} · {paxSize} PAX · {meta.destination ?? booking.destination ?? "—"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          {showRefNumber && (
            <div style={{ fontSize: 10, fontWeight: 700, background: "#F0FDF4", color: "#15803D", border: "1px solid #DCFCE7", padding: "6px 12px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
              <span style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 9, opacity: 0.75 }}>Booking Ref Number</span>
              {booking.bookingNumber}
            </div>
          )}
          <button type="button" title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo} style={undoRedoBtn(!canUndo)}>
            <RotateCcw size={15} />
          </button>
          <button type="button" title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo} style={undoRedoBtn(!canRedo)}>
            <RotateCw size={15} />
          </button>
          {statusPill}
          <button
            type="button"
            onClick={() => void handleSaveClick()}
            disabled={isSaving}
            title="Save all changes"
            style={{
              background: "#1D4ED8", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px",
              cursor: isSaving ? "default" : "pointer", opacity: isSaving ? 0.7 : 1,
              display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700,
            }}
          >
            {isSaving ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Save size={14} />}
            {isSaving ? "Saving…" : "Save"}
          </button>
          <button
            onClick={() => window.print()}
            style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <Printer size={14} /> Print / PDF
          </button>
        </div>
      </div>

      {saveState === "error" && saveError && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
          {saveError}
        </div>
      )}

      {/* ── BODY ─────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: "auto", margin: "0 auto", padding: "20px 24px 0" }}>

        {/* Top row: Booking Details + Travel Dates (left) and Pax / Rooms /
            Itineraries / Itinerary Days (right). Both columns share the same
            fixed height and scroll their own content internally, same as the
            New Booking page. */}
        <div style={{ display: "grid", gridTemplateColumns: "380px minmax(0, 1fr)", gap: 20, alignItems: "start" }}>

          {/* Left column: booking details + dates */}
          <div
            className="booking-left-col"
            style={{
              display: "flex", flexDirection: "column", gap: 16, minWidth: 0,
              height: COLUMN_HEIGHT, overflowY: "auto", paddingRight: 4,
            }}
          >

            <div style={cardStyle}>
              <StepLabel icon={Building2} title="Booking Details" subtitle="Agent, file reference, and pax size" />
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <label style={fieldLabelStyle}>Choose Agent</label>
                  <select
                    style={plainInputStyle}
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                  >
                    <option value="">No agent (direct booking)</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={fieldLabelStyle}>Booking File Name</label>
                  <InputWithIcon
                    icon={FileText}
                    value={bookingFileName}
                    onChange={(e) => setBookingFileName(e.target.value)}
                    placeholder="e.g. Sharma Family - Oct 2026"
                  />
                </div>
                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={fieldLabelStyle}>Pax Size</label>
                    <PaxSizeField value={paxSize} onCommit={handlePaxSizeChange} inputStyle={inputStyle} />
                    {!isBlock && pricingTierChanged && (
                      <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 600, color: "#B45309", display: "flex", alignItems: "center", gap: 4 }}>
                        <Users size={11} />
                        {paxSize} pax now prices as {paxSize > 6 ? "GIT (was FIT)" : "FIT (was GIT)"} — Cost Breakdown below is updated
                      </div>
                    )}
                  </div>
                  {showRefNumber && (
                    <div style={{ flex: 1 }}>
                      <label style={fieldLabelStyle}>Booking Ref Number</label>
                      <div style={{
                        display: "flex", alignItems: "center", height: 40, borderRadius: 10,
                        border: "1px solid #E2E8F0", padding: "0 12px", background: "#F8FAFC",
                        fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}>
                        {booking.bookingNumber}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div style={cardStyle}>
              <StepLabel icon={CalendarRange} title="Travel Dates" subtitle="Click to set departure, click again to set return" />
              <DateRangeCalendar
                departureDate={departureDate}
                returnDate={returnDate}
                onChange={(d, r) => commit((p) => (p.departureDate === d && p.returnDate === r ? p : { ...p, departureDate: d, returnDate: r }), { coalesceKey: "dates" })}
              />
              {(!departureDate || !returnDate) && (
                <div style={{ marginTop: 10, fontSize: 11, fontWeight: 600, color: "#B45309" }}>
                  Pick both a departure and a return date — date changes are saved once both are set.
                </div>
              )}
            </div>

            {isBlock && (
              <div style={cardStyle}>
                <StepLabel icon={BedDouble} title="Number of Rooms" subtitle="How many rooms are blocked for this booking" />
                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={fieldLabelStyle}>Single Rooms</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={blockSingleInput}
                      onChange={(e) => setBlockSingleInput(e.target.value)}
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
                      value={blockDoubleInput}
                      onChange={(e) => setBlockDoubleInput(e.target.value)}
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
                      value={blockTourLeaderInput}
                      onChange={(e) => setBlockTourLeaderInput(e.target.value)}
                      placeholder="0"
                      style={{ ...plainInputStyle, fontWeight: 700 }}
                    />
                  </div>
                </div>
                {(() => {
                  const total = Math.max(0, Math.floor(Number(blockSingleInput) || 0)) + Math.max(0, Math.floor(Number(blockDoubleInput) || 0)) + Math.max(0, Math.floor(Number(blockTourLeaderInput) || 0));
                  return (
                    <div style={{ marginTop: 12, fontSize: 11.5, fontWeight: 600, color: total >= 1 ? "#334155" : "#B45309" }}>
                      {total >= 1 ? `Total rooms: ${total}` : "Enter at least one single, double/twin or tour leader room."}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Right column: pax details, rooms, itineraries, days */}
          <div
            className="booking-right-col"
            style={{
              display: "flex", flexDirection: "column", gap: 16, minWidth: 0,
              height: COLUMN_HEIGHT, overflowY: "auto", paddingRight: 4,
            }}
          >

            {showPaxAndRooms ? (
              <>
                <div style={cardStyle}>
                  <StepLabel
                    icon={Users}
                    title="Pax Details"
                    subtitle={`${paxSize} form${paxSize === 1 ? "" : "s"} · adjust Pax Size above to add or remove travellers`}
                  />
                  <PaxDetailsForm paxList={paxList} onChange={setPaxList} roomLabelForPax={roomLabelForPax} itineraryFlights={itineraryFlights} />
                  {pendingPaxSize !== null && pendingPaxSize < paxList.length && (
                    <PaxRemovalDialog
                      paxList={paxList}
                      targetSize={pendingPaxSize}
                      roomLabelForPax={roomLabelForPax}
                      onConfirm={confirmPaxRemoval}
                      onCancel={() => setPendingPaxSize(null)}
                    />
                  )}
                </div>

                <div style={cardStyle}>
                  <StepLabel
                    icon={BedDouble}
                    title="Room Sharing"
                    subtitle="Connect pax to share a room — most room types (Twin, Double, Triple…) are meant to hold more than one pax"
                  />
                  <RoomAssignmentSection paxList={paxList} roomTypes={roomTypes} rooms={rooms} onChange={setRooms} />
                </div>
              </>
            ) : (
              // Block booking before QT Generate: no pax / room-sharing cards. The "who goes" dialog is still
              // available in case travellers were already added through an amendment.
              pendingPaxSize !== null && pendingPaxSize < paxList.length && (
                <PaxRemovalDialog
                  paxList={paxList}
                  targetSize={pendingPaxSize}
                  roomLabelForPax={roomLabelForPax}
                  onConfirm={confirmPaxRemoval}
                  onCancel={() => setPendingPaxSize(null)}
                />
              )
            )}

            {hadItineraries && (
              <div style={cardStyle}>
                <StepLabel
                  icon={Layers}
                  title="Itineraries in This Booking"
                  subtitle="Add, re-order or remove itineraries — any of them, including the last one"
                />
                <BookingPackageMergePanel
                  packages={mergePanelPackages}
                  totalDays={days.length}
                  busy={mergeBusy}
                  onMove={handleMovePackage}
                  onRemove={handleRemovePackage}
                  onAdd={handleAddPackage}
                />
                {mergeError && (
                  <div style={{ marginTop: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>{mergeError}</div>
                )}
              </div>
            )}

            <div style={cardStyle}>
              <StepLabel
                icon={ClipboardList}
                title="Itinerary Days"
                subtitle={
                  departureDate
                    ? "Day 1 = departure date · drag a day by its handle to re-order · open a day to add or remove its items"
                    : "Select a departure date to see day-by-day dates"
                }
              />

              {/* One toolbar — everything else lives on the days themselves. */}
              <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <span style={{ fontSize: 11.5, color: "#64748B" }}>
                  {selectMode
                    ? `${selectedCount} selected — tick the days to merge into one`
                    : `${days.length} day${days.length === 1 ? "" : "s"} · ${totalItems} item${totalItems === 1 ? "" : "s"}`}
                </span>
                <div style={{ flex: 1 }} />
                {selectMode ? (
                  <>
                    <button type="button" onClick={handleMergeSelected} disabled={selectedCount < 2} style={toolbarBtn("primary", selectedCount < 2)}>
                      <GitMerge size={12} /> Merge {selectedCount >= 2 ? `${selectedCount} days` : "days"}
                    </button>
                    <button type="button" onClick={exitSelectMode} style={toolbarBtn("plain")}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setSelectMode(true)} disabled={days.length < 2} style={toolbarBtn("soft", days.length < 2)}>
                      <GitMerge size={12} /> Merge days
                    </button>
                    <select
                      aria-label="Add a day"
                      value=""
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (v) handleAddDay(v);
                      }}
                      style={{ ...toolbarBtn("soft"), appearance: "auto", paddingRight: 8, outline: "none" }}
                    >
                      <option value="" disabled>+ Add day…</option>
                      {addDayOptions.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              {notice && (
                <div
                  className="no-print"
                  style={{
                    display: "flex", alignItems: "center", gap: 10, marginBottom: 10,
                    background: "#0F172A", color: "#fff", borderRadius: 10, padding: "8px 12px", fontSize: 12,
                  }}
                >
                  <span style={{ flex: 1 }}>{notice.text}</span>
                  {canUndo && (
                    <button
                      type="button"
                      onClick={() => { undo(); setNotice(null); }}
                      style={{ background: "none", border: "none", color: "#93C5FD", fontWeight: 800, fontSize: 12, cursor: "pointer", padding: 0 }}
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    aria-label="Dismiss"
                    style={{ background: "none", border: "none", color: "#94A3B8", fontSize: 14, lineHeight: 1, cursor: "pointer", padding: 0 }}
                  >
                    ×
                  </button>
                </div>
              )}

              {packageGap && !packageGapDismissed && (
                <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10, background: "#EEF2FF", border: "1px solid #C7D2FE", color: "#3730A3", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>
                  <span style={{ flex: 1 }}>
                    {packageGap.names.length ? packageGap.names.join(", ") : "A hotel package"} covers more days than this booking has
                    ({packageGap.added} more day{packageGap.added === 1 ? "" : "s"} needed).
                  </span>
                  <button type="button" onClick={handleAddPackageDays} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, fontSize: 12, cursor: "pointer", padding: 0 }}>
                    Add package days
                  </button>
                  <button type="button" onClick={() => setPackageGapDismissed(true)} style={{ background: "none", border: "none", color: "#64748B", fontWeight: 700, fontSize: 12, cursor: "pointer", padding: 0 }}>
                    Dismiss
                  </button>
                </div>
              )}

              {datesMismatch && (
                <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>
                  <span style={{ flex: 1 }}>
                    Your travel dates cover {dateSpan} day{dateSpan === 1 ? "" : "s"} but the plan has {days.length}.
                  </span>
                  <button type="button" onClick={handleMatchDatesToDays} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, fontSize: 12, cursor: "pointer", padding: 0 }}>
                    Match dates to days
                  </button>
                </div>
              )}

              {!inventoryReady ? (
                <div style={{ padding: "20px 0", textAlign: "center", color: "#94A3B8", fontSize: 12 }}>Loading vendor inventory…</div>
              ) : days.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", color: "#94A3B8", fontSize: 12, border: "1px dashed #E2E8F0", borderRadius: 12 }}>
                  This booking has no days. Add a day with “+ Add day…”{hadItineraries ? ", or add an itinerary above" : ""}.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {days.map((day, idx) => {
                    const uid = uidOf(day);
                    const dt = dateFor(day.dayNumber);
                    const owner = dayPackageId(day);
                    const startsNewPackage = showPackageHeaders && owner !== dayPackageId(days[idx - 1]);
                    const mixed = daySourceTitles(day);
                    const isFirst = idx === 0;
                    const isLast = idx === days.length - 1;
                    const canDeleteThis =
                      canDeleteItineraryDay ||
                      (!!(day as any)._manualDay && countDayItems(day) === 0) ||
                      // A pre / post night the office added themselves can be taken off again.
                      !!(day as any)._nightExtension;
                    return (
                      <React.Fragment key={uid}>
                        {startsNewPackage && (
                          <div style={{
                            display: "flex", alignItems: "center", gap: 6, marginTop: idx === 0 ? 0 : 6,
                            fontSize: 10.5, fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em",
                          }}>
                            <Layers size={12} color="#94A3B8" />
                            {dayPackageTitle(day) || "Added by hand"}
                          </div>
                        )}
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                          {selectMode && (
                            <input
                              type="checkbox"
                              aria-label={`Select Day ${day.dayNumber}`}
                              checked={selected.has(uid)}
                              onChange={() => toggleSelect(uid)}
                              style={{ marginTop: 26, width: 16, height: 16, cursor: "pointer", flexShrink: 0 }}
                            />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, color: "#64748B", margin: "0 2px 4px" }}>
                              <span style={{ fontWeight: 600 }}>{dt ? fmtDayDate(dt) : `Day ${day.dayNumber}`}</span>
                              {dt && isFirst && <span style={{ fontSize: 9, fontWeight: 700, background: "#DCFCE7", color: "#15803D", padding: "1px 6px", borderRadius: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>Departure</span>}
                              {dt && isLast && !isFirst && <span style={{ fontSize: 9, fontWeight: 700, background: "#FEE2E2", color: "#B91C1C", padding: "1px 6px", borderRadius: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>Return</span>}
                              {((day as any)._packageDays ?? []).map((pd: PackageDayInfo, pi: number) => (
                                <span key={`${pd.packageId}-${pi}`} style={{ fontSize: 9.5, fontWeight: 700, background: "#EEF2FF", color: "#4338CA", padding: "1px 6px", borderRadius: 6 }}>
                                  Package day {pd.dayIndex}/{pd.totalDays}
                                </span>
                              ))}
                              {mixed.length > 1 && (
                                <span style={{ fontSize: 9.5, fontWeight: 700, background: "#EEF2FF", color: "#4338CA", padding: "1px 6px", borderRadius: 6 }}>
                                  Mixed: {mixed.join(" + ")}
                                </span>
                              )}
                              {(isFirst || isLast) && (
                                <span className="no-print" style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  {isFirst && (
                                    <ExtendStayControl kind="pre" hotelNames={hotelNamesOf(day)} onConfirm={(n) => handleExtendStay("pre", n)} />
                                  )}
                                  {isLast && (
                                    <ExtendStayControl kind="post" hotelNames={hotelNamesOf(findStaySourceDay(days, "post"))} onConfirm={(n) => handleExtendStay("post", n)} />
                                  )}
                                </span>
                              )}
                            </div>
                            <DayAccordion
                              day={day}
                              itinerary={syntheticItinerary}
                              isOpen={!!openUids[uid]}
                              isActive={activeUid === uid}
                              onToggle={() => setOpenUids((prev) => ({ ...prev, [uid]: !prev[uid] }))}
                              onActivate={() => setActiveUid(uid)}
                              onUpdateDay={handleUpdateDay}
                              onReorderDay={handleReorderDay}
                              bookingFlightFields
                              vehicleTypes={vehicleTypes}
                              guideRoles={guideRoles}
                              gitFitType={gitFitType}
                              inventoryRoomTypes={inventoryRoomTypes}
                              dragDayRef={dragDayRef}
                              dayWrapRef={dayWrapRefs}
                              nprPerUsd={nprPerUsd}
                              selectedAgentNames={agentNames}
                              canDelete={canDeleteThis}
                              onDeleteDay={handleDeleteDay}
                              deleteConfirmMessage={`Delete Day ${day.dayNumber} from this booking? Its items go with it and the days after it move up. You can undo this.`}
                              onAddPackage={(d) => {
                                setPackageDayError(null);
                                setPackageDayUid(uidOf(d));
                              }}
                            />
                            {/* The hotel-package day's own title + activities are shown inside DayAccordion itself. */}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              {canDeleteItineraryDay && days.length > 0 && !selectMode && (
                <div className="no-print" style={{ marginTop: 12, textAlign: "right" }}>
                  <button
                    type="button"
                    onClick={handleClearAllDays}
                    style={{ background: "none", border: "none", color: "#B91C1C", fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                  >
                    Remove all days
                  </button>
                </div>
              )}

              {showPdfNote && (
                <div className="no-print" style={{ marginTop: 12, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>
                  This booking&apos;s itinerary PDF was edited by hand, so it won&apos;t follow these day changes on its own. Open “Edit PDF” and regenerate it from the itinerary when you&apos;re done.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Original vs Updated — only shown once there's actually something
            to compare (items added or removed, or the costing has otherwise
            moved since creation). */}
        {!isBlock && showComparison && (
          <div style={{ marginTop: 20 }}>
            <BookingComparisonPanel original={originalSide} updated={updatedSide} addedServices={addedServices} />
          </div>
        )}

        {/* Costing sheets: the Original (locked, exactly as first booked)
            side by side with the Updated sheet (the working day list). Both
            are always visible, so the original quote can always be pulled
            back up. */}
        {!isBlock && (
        <div style={{ marginTop: 20 }}>
          <StepLabel
            icon={ReceiptText}
            title="Costing Sheets"
            subtitle="Original booking (locked) next to the current costing, so any change is easy to see"
          />
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ ...cardStyle, flex: "1 1 480px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                <Lock size={13} color="#64748B" />
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#334155", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Original Pricing Sheet — Locked
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                {originalItineraryForSheet && originalItineraryForSheet.days.length > 0 ? (
                  <PricingSheet
                    itinerary={originalItineraryForSheet}
                    nprPerUsd={nprPerUsd}
                    agentNames={agentNames}
                    readOnly
                    forcePax={originalPaxSize}
                  />
                ) : (
                  <div style={{ padding: 20, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>No original itinerary to price.</div>
                )}
              </div>
            </div>
            <div style={{ ...cardStyle, flex: "1 1 480px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                <ReceiptText size={13} color="#1D4ED8" />
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#1D4ED8", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Updated Pricing Sheet
                  {pricingTierChanged
                    ? ` — Repriced as ${paxSize > 6 ? "GIT" : "FIT"}`
                    : addedServices.length > 0
                    ? ` — ${addedServices.length} Item${addedServices.length === 1 ? "" : "s"} Added`
                    : ""}
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                {hasDays && effectiveItinerary ? (
                  <PricingSheet itinerary={effectiveItinerary} nprPerUsd={nprPerUsd} agentNames={agentNames} readOnly forcePax={paxSize} />
                ) : (
                  <div style={{ padding: 20, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                    There are no days on this booking, so there is nothing to price yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      <div style={{ height: 24 }} />

      {packageDayUid && (
        <AddPackageDialog
          dayNumber={days.find((d) => uidOf(d) === packageDayUid)?.dayNumber ?? 1}
          excludeIds={orderedPackageIds(days)}
          busy={mergeBusy}
          error={packageDayError}
          onClose={() => setPackageDayUid(null)}
          onPick={handleAddPackageAtDay}
        />
      )}
    </div>
    </Can>
  );
}

/**
 * Entry point. A URL like ?amend=itinerary&days=1,3 (from the Amend button on a
 * locked booking) opens the amendment editor; anything else opens the normal
 * Edit page exactly as before.
 */
export default function EditBookingPageEntry() {
  const searchParams = useSearchParams();
  const amend = parseAmendQuery(searchParams);
  if (amend) return <AmendBookingEditor selection={amend} />;
  return <EditBookingPage />;
}