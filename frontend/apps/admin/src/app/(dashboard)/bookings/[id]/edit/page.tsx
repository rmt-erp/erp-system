"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Loader2, Printer,
  CalendarRange, ClipboardList, ReceiptText, CheckCircle2,
  Building2, FileText, Users, BedDouble, PackagePlus, Lock, Layers,
} from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
import { combineItinerariesForBooking, resolveOverlapFlags } from "@/lib/booking-package-combine";
import { inventoryApi, InventoryAgentItem, InventoryRoomTypeItem } from "@/lib/api/vendorApi";
import { bookingApi, Booking, BookingPaxDetail, BookingRoomAssignment } from "@/lib/api/bookingApi";
import { apiClient } from "@/lib/api/client";
import { PricingSheet, buildCostingLinesFromPricing, scaleCostingLinesToGroupTotal } from "../../../itinerary/components/PricingSheet";
import { DateRangeCalendar } from "../../new/[itineraryId]/components/DateRangeCalendar";
import { BookingDayAccordion, getDayItems } from "../../new/[itineraryId]/components/BookingDayAccordion";
import { PaxDetailsForm, buildEmptyPaxList, resizePaxList } from "../../new/[itineraryId]/components/PaxDetailsForm";
import { RoomAssignmentSection, buildRoomLabelLookup, pruneRoomAssignments } from "../../new/[itineraryId]/components/RoomAssignmentSection";
import { BookingAddedServicesAccordion, countAddedItems, emptyAddedDay } from "./components/BookingAddedServicesAccordion";
import type { InsertDayRequest } from "./components/BookingAddedServicesAccordion";
import { BookingPackageMergePanel } from "./components/BookingPackageMergePanel";
import type { MergePanelPackage } from "./components/BookingPackageMergePanel";
import { BookingComparisonPanel, ComparisonSide, AddedServiceEntry } from "./components/BookingComparisonPanel";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

// ─────────────────────────────────────────────────────────────────────────────
// /bookings/[id]/edit — same layout, sections and behavior as the New Booking
// page (bookings/new/[itineraryId]/page.tsx), but pre-filled from an existing
// booking and saving via bookingApi.update() instead of createFromItinerary.
// The booking's ref number is already assigned and never changes here.
// ─────────────────────────────────────────────────────────────────────────────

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

/** yyyy-MM-dd shifted by `delta` calendar days (local time, no timezone drift). */
function shiftIsoDate(iso: string, delta: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Stable signature of a package arrangement (order + which packages share a handover day). */
function arrangementSig(ids: string[], overlaps: boolean[]): string {
  return ids.map((id, i) => `${id}:${i > 0 && overlaps[i] ? 1 : 0}`).join("|");
}

type PackageDraft = { ids: string[]; manual: Record<string, boolean | undefined> };
type AppliedArrangement = { ids: string[]; overlaps: boolean[] };

/**
 * Reserved key inside Booking.addedItems that remembers which day numbers are
 * blank days inserted in the middle of the itinerary. Every other key in
 * addedItems is a day number, so this can never collide with one.
 */
const INSERTED_DAYS_KEY = "_insertedDayNumbers";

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

export default function EditBookingPage() {
  const { id: bookingId } = useParams<{ id: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [itinerary, setItinerary] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  // VAT rate from Financial Policy settings — used so the "Direct Cost" line
  // items built at save-time (buildCostingLinesFromPricing) match the same
  // VAT-inclusive Guide/Staff totals shown in the PricingSheet above, which
  // self-fetches this same rate. Falls back to 13 if the policy isn't set yet,
  // mirroring PricingSheet's own fallback.
  const [vatRate, setVatRate] = useState<number>(13);

  // Agent + booking file
  const [agents, setAgents] = useState<InventoryAgentItem[]>([]);
  const [agentId, setAgentId] = useState<string>("");
  const [bookingFileName, setBookingFileName] = useState("");

  // Pax size + pax details. Room booking is handled separately in `rooms`
  // (see RoomAssignmentSection) since a room is normally shared across
  // several pax rather than owned by a single pax.
  const [paxSize, setPaxSize] = useState<number>(1);
  const [paxList, setPaxList] = useState<BookingPaxDetail[]>([]);
  const [roomTypes, setRoomTypes] = useState<InventoryRoomTypeItem[]>([]);
  const [rooms, setRooms] = useState<BookingRoomAssignment[]>([]);

  // Dates
  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Items added to this booking AFTER it was created (this session or a
  // previous edit), keyed by day number — see BookingAddedServicesAccordion.
  // Kept separate from `itinerary.days` (the original, frozen items) so the
  // Original vs Updated comparison below can always tell them apart.
  const [addedDays, setAddedDays] = useState<Record<number, ItineraryDay>>({});

  // Day numbers (from the frozen itinerarySnapshot, before any deletion)
  // the office has removed from this booking's "Itinerary Days" — see
  // handleDeleteItineraryDay below. Persisted on the booking itself
  // (Booking.deletedDayNumbers) so a deleted day stays gone across
  // reloads, same as `addedItems` above. itinerary.days/itinerarySnapshot
  // are never mutated — see displayItineraryDays, which applies this list
  // on top of them for every place that needs the CURRENT day sequence.
  const [deletedDayNumbers, setDeletedDayNumbers] = useState<number[]>([]);
  // Day numbers (current numbering) of blank days the office inserted in the
  // MIDDLE of the original itinerary via "Add Day". The original days after
  // such a day are pushed one day later — see displayItineraryDays. Persisted
  // inside `addedItems` under INSERTED_DAYS_KEY.
  const [insertedDayNumbers, setInsertedDayNumbers] = useState<number[]>([]);
  // Deleting a day here is Super Admin / Admin / Administrator only, same
  // rule as the New Booking page's per-day delete and the itinerary plan
  // page's own delete-day control.
  const canDeleteItineraryDay = usePermission("itinerary.deleteDay");

  // ── Add / merge / reorder itinerary packages ────────────────────────────
  // `draft` is what the office is arranging in the merge card; `applied` is
  // the arrangement currently reflected in the days/costing on this page;
  // the SAVED arrangement is whatever the booking already has (booking.packages).
  // Nothing reaches the server until "Save Changes".
  const sourceCache = useRef<Record<string, any>>({});
  const preApplyRef = useRef<any | null>(null);
  const [draft, setDraft] = useState<PackageDraft>({ ids: [], manual: {} });
  const [applied, setApplied] = useState<AppliedArrangement>({ ids: [], overlaps: [] });
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const bk = await bookingApi.getOne(bookingId);

        // A booking can come from ONE OR MORE selected itinerary costing
        // packages (see BookingsService#createFromItineraryPackages) —
        // itineraryIds carries every one of them, in the order they were
        // picked, with itineraryId kept only as the first/primary one for
        // backward compatibility. Re-fetching just bk.itineraryId (as this
        // page used to) silently dropped every package after the first on
        // a combined booking's Edit page — the day accordion, pax-size
        // defaults and pricing flags (GIT/FIT, tour leader, agent pricing)
        // would all reflect only a slice of what was actually booked.
        const sourceIds = bk.itineraryIds?.length ? bk.itineraryIds : bk.itineraryId ? [bk.itineraryId] : [];
        const [rawSources, usdRate, allAgents, allRoomTypes, financialPolicy] = await Promise.all([
          Promise.all(sourceIds.map((id) => itineraryApi.get(id))),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
          inventoryApi.listRoomTypes().catch(() => []),
          apiClient.get('/settings/financial-policy').then(r => r.data).catch(() => null),
        ]);

        // combineItinerariesForBooking rebuilds the same merged pricing
        // flags/metadata (hasGitFitPricing, hasTourLeader, groupSize,
        // selectedAgentIds, currency, destination…) this booking was
        // created with. Its own day-combination pass is only a fallback,
        // though — overwritten right after with the booking's actual
        // itinerarySnapshot below, which is the authoritative, already
        // overlap-corrected day sequence frozen at creation time (see
        // BookingsService#createFromItineraryPackages /
        // combineBookingItineraryDays) and never drifts even if a master
        // itinerary is edited later.
        const { itinerary: combined } = rawSources.length
          ? combineItinerariesForBooking(rawSources)
          : { itinerary: null as any };
        const rawFrozenDays = bk.itinerarySnapshot?.length ? bk.itinerarySnapshot : combined?.days ?? [];
        // The backend tags each snapshot day with packageItineraryId/packageTitle;
        // BookingDayAccordion reads the underscore-prefixed names (the ones the
        // frontend combine util writes), so mirror them for the package headers.
        const frozenDays = rawFrozenDays.map((d: any) => ({
          ...d,
          _packageItineraryId: d._packageItineraryId ?? d.packageItineraryId,
          _packageTitle: d._packageTitle ?? d.packageTitle,
        }));
        const itData = combined
          ? { ...combined, days: frozenDays, numberOfDays: frozenDays.length, totalDays: frozenDays.length, totalNights: Math.max(0, frozenDays.length - 1) }
          : { days: frozenDays, numberOfDays: frozenDays.length, destination: bk.destination ?? null, title: bk.itineraryTitle };

        sourceCache.current = Object.fromEntries((rawSources as any[]).map((s) => [s.id, s]));
        const savedOverlaps = sourceIds.map((_, i) => i > 0 && !!bk.packages?.[i]?.overlapsWithPrevious);
        const savedManual: Record<string, boolean | undefined> = {};
        sourceIds.forEach((sid, i) => { if (i > 0) savedManual[sid] = savedOverlaps[i]; });
        setDraft({ ids: sourceIds, manual: savedManual });
        setApplied({ ids: sourceIds, overlaps: savedOverlaps });

        setBooking(bk);
        setItinerary(itData);
        setNprPerUsd(usdRate ?? 135);
        if (financialPolicy?.vatRate) setVatRate(Number(financialPolicy.vatRate));
        setAgents(allAgents ?? []);
        setRoomTypes((allRoomTypes ?? []).filter((rt: InventoryRoomTypeItem) => rt.isActive !== false));

        const selectedIds: string[] = (itData as any)?.selectedAgentIds ?? [];
        const names = (allAgents as any[])
          .filter((a: any) => selectedIds.includes(a.id))
          .map((a: any) => a.name);
        setAgentNames(names);

        // Pre-fill everything from the existing booking, not the itinerary —
        // this is what makes it an edit rather than a fresh create.
        setAgentId(bk.agentId ?? "");
        setBookingFileName(bk.bookingFileName ?? "");

        const size = bk.paxSize ?? bk.adultsCount ?? 1;
        setPaxSize(size);
        setPaxList(bk.paxDetails?.length ? bk.paxDetails : buildEmptyPaxList(size));
        setRooms(bk.roomAssignments ?? []);

        setDepartureDate(bk.departureDate ?? null);
        setReturnDate(bk.returnDate ?? null);

        // Restore any items added in a previous edit session.
        const rawAdded = (bk as any).addedItems ?? {};
        const parsedAdded: Record<number, ItineraryDay> = {};
        for (const [k, v] of Object.entries(rawAdded)) {
          if (k === INSERTED_DAYS_KEY) continue;
          const n = Number(k);
          if (!Number.isNaN(n) && v) parsedAdded[n] = v as ItineraryDay;
        }
        setAddedDays(parsedAdded);
        const rawInserted = (rawAdded as any)[INSERTED_DAYS_KEY];
        setInsertedDayNumbers(
          Array.isArray(rawInserted)
            ? Array.from(new Set<number>(rawInserted.map(Number).filter((n: number) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
            : [],
        );
        setDeletedDayNumbers(bk.deletedDayNumbers ?? []);
      } catch (e: any) {
        setError(e?.response?.data?.message ?? e?.message ?? "Failed to load booking");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [bookingId]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === agentId) ?? null,
    [agents, agentId],
  );

  // Pax size can be adjusted here just like on the New Booking page — either
  // down (fewer travellers than originally booked) or up past the
  // itinerary's original group size. Resizing preserves already-entered pax
  // details for anyone still within the new size.
  function handlePaxSizeChange(raw: number) {
    if (!itinerary) return;
    const next = Math.max(1, Math.round(raw) || 1);
    setPaxSize(next);
    setPaxList((prev) => {
      const resized = resizePaxList(prev, next);
      // Drop any pax ids that no longer exist from room assignments too,
      // so a shrunk pax list can't leave a stale "connected" pax behind.
      setRooms((prevRooms) => pruneRoomAssignments(prevRooms, resized));
      return resized;
    });
  }

  // ── Package arrangement (merge / add / reorder) ─────────────────────────
  const savedArrangement = useMemo<AppliedArrangement>(() => {
    const ids: string[] = booking?.itineraryIds?.length ? booking.itineraryIds : booking?.itineraryId ? [booking.itineraryId] : [];
    return { ids, overlaps: ids.map((_, i) => i > 0 && !!booking?.packages?.[i]?.overlapsWithPrevious) };
  }, [booking]);

  const savedDraft = useMemo<PackageDraft>(() => {
    const manual: Record<string, boolean | undefined> = {};
    savedArrangement.ids.forEach((sid, i) => { if (i > 0) manual[sid] = savedArrangement.overlaps[i]; });
    return { ids: savedArrangement.ids, manual };
  }, [savedArrangement]);

  const draftFlags = useMemo(() => {
    const srcs = draft.ids.map((id) => sourceCache.current[id]).filter(Boolean);
    if (srcs.length !== draft.ids.length) return draft.ids.map(() => false);
    return resolveOverlapFlags(srcs, draft.manual).map((v, i) => i > 0 && v);
  }, [draft]);

  const draftDirty = arrangementSig(draft.ids, draftFlags) !== arrangementSig(applied.ids, applied.overlaps);
  const arrangementChanged = arrangementSig(applied.ids, applied.overlaps) !== arrangementSig(savedArrangement.ids, savedArrangement.overlaps);
  const canMergePackages = savedArrangement.ids.length > 0;

  const mergePanelPackages: MergePanelPackage[] = draft.ids.map((id, i) => {
    const src = sourceCache.current[id];
    return {
      id,
      title: src?.title ?? "Itinerary",
      destination: src?.destination ?? null,
      numberOfDays: src?.days?.length ?? src?.numberOfDays ?? 0,
      overlap: i > 0 && !!draftFlags[i],
      isNew: !savedArrangement.ids.includes(id),
    };
  });

  function handleMovePackage(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const j = index + direction;
      if (j < 0 || j >= prev.ids.length) return prev;
      const ids = prev.ids.slice();
      [ids[index], ids[j]] = [ids[j], ids[index]];
      return { ...prev, ids };
    });
  }

  function handleRemovePackage(id: string) {
    setDraft((prev) => {
      if (prev.ids.length <= 1) return prev;
      const manual = { ...prev.manual };
      delete manual[id];
      return { ids: prev.ids.filter((x) => x !== id), manual };
    });
  }

  function handleToggleOverlap(id: string, value: boolean) {
    setDraft((prev) => ({ ...prev, manual: { ...prev.manual, [id]: value } }));
  }

  async function handleAddPackage(id: string, position: "start" | "end") {
    if (draft.ids.includes(id)) return;
    setMergeBusy(true);
    setMergeError(null);
    try {
      if (!sourceCache.current[id]) sourceCache.current[id] = await itineraryApi.get(id);
      const src = sourceCache.current[id];
      if (!src?.days?.length) throw new Error(`"${src?.title ?? "That itinerary"}" has no days to add`);
      setDraft((prev) =>
        prev.ids.includes(id) ? prev : { ...prev, ids: position === "start" ? [id, ...prev.ids] : [...prev.ids, id] },
      );
    } catch (e: any) {
      setMergeError(e?.response?.data?.message ?? e?.message ?? "Failed to load that itinerary");
    } finally {
      setMergeBusy(false);
    }
  }

  function handleRevertArrangement() {
    const pre = preApplyRef.current;
    if (pre) {
      setItinerary(pre.itinerary);
      setAgentNames(pre.agentNames);
      setAddedDays(pre.addedDays);
      setInsertedDayNumbers(pre.insertedDayNumbers);
      setDeletedDayNumbers(pre.deletedDayNumbers);
      setManualExtraDays(pre.manualExtraDays);
      setDepartureDate(pre.departureDate);
      setReturnDate(pre.returnDate);
      preApplyRef.current = null;
    }
    setApplied(savedArrangement);
    setDraft(savedDraft);
    setMergeError(null);
  }

  function handleApplyArrangement() {
    const ids = draft.ids;
    const sources = ids.map((id) => sourceCache.current[id]);
    if (!ids.length || sources.some((s) => !s)) return;
    const flags = draftFlags;

    // Landing back on the saved arrangement = undo, restoring the saved edits.
    if (arrangementSig(ids, flags) === arrangementSig(savedArrangement.ids, savedArrangement.overlaps)) {
      handleRevertArrangement();
      return;
    }

    const hasEdits = deletedDayNumbers.length > 0 || insertedDayNumbers.length > 0 || totalAddedCount > 0 || manualExtraDays > 0;
    if (hasEdits) {
      const ok = window.confirm(
        "Apply this package arrangement?\n\n" +
        "Days are renumbered when packages are added or reordered, so the days you deleted, the blank days you inserted and the services added since this booking was created (all tied to the old day numbers) will be cleared.\n\n" +
        "Nothing is saved until you click Save Changes, and you can use \"Revert to saved\" to undo.",
      );
      if (!ok) return;
    }

    if (!preApplyRef.current) {
      preApplyRef.current = { itinerary, agentNames, addedDays, insertedDayNumbers, deletedDayNumbers, manualExtraDays, departureDate, returnDate };
    }

    const { itinerary: combined } = combineItinerariesForBooking(sources, flags);
    const newDays = ((combined as any).days ?? []) as ItineraryDay[];
    const itData = {
      ...combined,
      days: newDays,
      numberOfDays: newDays.length,
      totalDays: newDays.length,
      totalNights: Math.max(0, newDays.length - 1),
    };

    const oldBase = originalMaxDay;
    const newBase = newDays.length;

    setItinerary(itData);
    const selectedIds: string[] = (itData as any).selectedAgentIds ?? [];
    setAgentNames(agents.filter((a) => selectedIds.includes(a.id)).map((a) => a.name));
    setAddedDays({});
    setInsertedDayNumbers([]);
    setDeletedDayNumbers([]);
    setManualExtraDays(0);
    if (returnDate && newBase !== oldBase) {
      let nextReturn = shiftIsoDate(returnDate, newBase - oldBase);
      if (departureDate && nextReturn < departureDate) nextReturn = departureDate;
      setReturnDate(nextReturn);
    }
    setApplied({ ids, overlaps: flags });
    setMergeError(null);
  }

  // Read-only "Room" label shown on each pax's card in PaxDetailsForm,
  // derived live from the Room Sharing section below.
  const roomLabelForPax = useMemo(() => buildRoomLabelLookup(paxList, rooms), [paxList, rooms]);

  // ── Effective itinerary for pricing ─────────────────────────────────────
  // Same logic as the New Booking page: the Cost Breakdown is always priced
  // for this booking's actual Pax Size — PricingSheet's `forcePax` prop
  // renders a single tiered GIT/FIT column for exactly `paxSize` pax —
  // instead of the itinerary's own original multi-column quote sheet.
  const pricingTierChanged =
    !!itinerary && (paxSize > 6) !== ((itinerary.groupSize ?? 1) > 6);

  const canSubmit = useMemo(() => {
    return !!departureDate && !!returnDate;
  }, [departureDate, returnDate]);

  // ── Added services (post-creation additions) ────────────────────────────
  // `itinerary.days` never changes here — it's the booking's frozen,
  // originally-booked itinerary. Anything the office adds via
  // BookingAddedServicesAccordion goes into `addedDays` instead, and the
  // two are only ever merged together (in `effectiveItinerary` below) for
  // pricing/display purposes, never persisted back onto the itinerary.
  // `itinerary.days` filtered down by whatever's been deleted (see
  // deletedDayNumbers above) and renumbered 1..N — this, not the raw
  // `itinerary.days`, is what the "Itinerary Days" accordion actually shows
  // and what everything below (added-day numbering, pricing, submit) is
  // keyed off, same renumbering rule ItineraryService#deleteDay applies on
  // the backend. Each day keeps its pre-deletion number on
  // `_originalDayNumber` so handleDeleteItineraryDay can always report the
  // right number back to `deletedDayNumbers`, however many deletions have
  // already happened. `itinerary.days` itself is never mutated — it stays
  // exactly what was loaded from the frozen itinerarySnapshot.
  const displayItineraryDays = useMemo(() => {
    const days = (itinerary?.days ?? []) as ItineraryDay[];
    let base: any[];
    if (!deletedDayNumbers.length) {
      base = days
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((d) => ({ ...d, _originalDayNumber: d.dayNumber }));
    } else {
      const dropped = new Set(deletedDayNumbers);
      base = days
        .filter((d) => !dropped.has(d.dayNumber))
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((d, i) => ({ ...d, _originalDayNumber: d.dayNumber, dayNumber: i + 1 }));
    }
    if (!insertedDayNumbers.length) return base;

    // Blank days the office inserted in the middle: the surviving original
    // days fill every other slot in order, so anything after an inserted day
    // is pushed one day later. `_originalDayNumber` is untouched, so deleting
    // a shifted day still records the right snapshot day.
    const inserted = new Set(insertedDayNumbers);
    const total = base.length + inserted.size;
    const out: any[] = [];
    let next = 0;
    for (let n = 1; n <= total && next < base.length; n++) {
      if (inserted.has(n)) continue;
      out.push({ ...base[next++], dayNumber: n });
    }
    return out;
  }, [itinerary, deletedDayNumbers, insertedDayNumbers]);

  // Last day number held by the original itinerary — counting any blank days
  // inserted among them, which sit in the same "original" stretch of the trip.
  // (Original days are always numbered densely 1..N, so this is just N + inserted.)
  const originalMaxDay = displayItineraryDays.length + insertedDayNumbers.length;

  // If the office pushes the return date out past the itinerary's original
  // length, the trip itself is now longer — so the extra calendar days
  // should show up as addable days automatically, not just extra items on
  // the last existing day.
  const dateSpanDays = useMemo(() => {
    if (!departureDate || !returnDate) return originalMaxDay;
    const dep = new Date(departureDate + "T00:00:00");
    const ret = new Date(returnDate + "T00:00:00");
    const diff = Math.round((ret.getTime() - dep.getTime()) / 86400000) + 1;
    return diff > 0 ? diff : originalMaxDay;
  }, [departureDate, returnDate, originalMaxDay]);

  // On top of whatever the dates already imply, the office can also add (or
  // remove) whole extra days explicitly with the "+ Add Day" control below —
  // e.g. to plan a new day before the dates are finalised.
  const [manualExtraDays, setManualExtraDays] = useState(0);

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

  // The "Itinerary Days" recap pins its last shown day to the return date. If
  // blank days were inserted after the last original day, that day is no
  // longer the trip's last one, so hand the recap a return date that lines up
  // with it. Unchanged (plain returnDate) whenever nothing has been inserted.
  const lastRecapDay = displayItineraryDays.length ? displayItineraryDays[displayItineraryDays.length - 1].dayNumber : 0;
  const recapTrailingDays = insertedDayNumbers.length > 0 ? Math.max(0, maxDayNumber - lastRecapDay) : 0;
  const recapReturnDate = recapTrailingDays > 0 && returnDate ? shiftIsoDate(returnDate, -recapTrailingDays) : returnDate;
  // Only a day that's purely a manual addition (beyond both the original
  // itinerary and what the current dates already imply) can be removed —
  // removing a date-implied day here would just leave it to silently
  // reappear as soon as `dayNumbers` recomputes.
  const canRemoveLastDay = manualExtraDays > 0 && maxDayNumber > Math.max(originalMaxDay, dateSpanDays);

  function handleAddDay() {
    setManualExtraDays((n) => n + 1);
  }

  /**
   * "Add Day" dialog result: put a brand-new (empty) day at `position`, push
   * every day from there onwards one day later, and move the travel dates to
   * match. Items already added to days at/after `position` move with them.
   */
  function handleInsertDay({ position, dateMode }: InsertDayRequest) {
    const p = position;

    // Only a slot inside the original stretch of the trip displaces an
    // original day, so only those need remembering. A day added after it is
    // just another "new day" past the end, exactly like before.
    if (p <= originalMaxDay) {
      setInsertedDayNumbers((prev) => [...prev.map((n) => (n >= p ? n + 1 : n)), p].sort((a, b) => a - b));
    }

    setAddedDays((prev) => {
      const next: Record<number, ItineraryDay> = {};
      for (const [key, value] of Object.entries(prev)) {
        const n = Number(key);
        const shifted = n >= p ? n + 1 : n;
        next[shifted] = shifted === n ? value : { ...value, dayNumber: shifted };
      }
      return next;
    });

    if (dateMode === "before-start" && departureDate) {
      setDepartureDate(shiftIsoDate(departureDate, -1));
    } else if (dateMode === "shift" && returnDate) {
      setReturnDate(shiftIsoDate(returnDate, 1));
    }
  }

  function handleRemoveLastDay() {
    if (!canRemoveLastDay) return;
    const removedDay = maxDayNumber;
    setManualExtraDays((n) => Math.max(0, n - 1));
    setAddedDays((prev) => {
      if (!(removedDay in prev)) return prev;
      const next = { ...prev };
      delete next[removedDay];
      return next;
    });
  }

  function handleAddedDayChange(dayNumber: number, updated: ItineraryDay) {
    setAddedDays((prev) => ({ ...prev, [dayNumber]: updated }));
  }

  /**
   * Deletes one day out of the "Itinerary Days" recap shown on this Edit
   * page (see BookingDayAccordion's onDeleteDay) — e.g. dropping Day 3 out
   * of a 4-day booking. Every day after it shifts up to fill the gap (day
   * numbers stay a dense 1..N — see displayItineraryDays), any items
   * already added to that day in this or a previous edit are discarded
   * along with it, later addedDays entries are renumbered to follow, and
   * the return date is pulled back a day to keep the trip length in sync —
   * same "startDate + (numberOfDays - 1) days" rule the backend's own
   * deleteDay uses. Mirrors the New Booking page's
   * handleDeleteItineraryDay, except the deletion is recorded on
   * `deletedDayNumbers` and saved to the booking itself (via
   * bookingApi.update below) rather than sent once at creation time.
   *
   * `day` is one of `displayItineraryDays` — its `_originalDayNumber` (not
   * the currently-displayed `dayNumber`, which shifts with every deletion)
   * is what actually gets recorded, since that's the stable identity that
   * still points at the right day in the frozen itinerarySnapshot no
   * matter how many other days have been deleted before it.
   */
  function handleDeleteItineraryDay(day: ItineraryDay & { _originalDayNumber?: number }) {
    if (!canDeleteItineraryDay) return;
    deleteOriginalItineraryDay(day);
  }

  // Permission-free core of the above — also used by the "Add Services to
  // This Booking" list's per-day trash icon (handleDeleteAddedServicesDay).
  function deleteOriginalItineraryDay(day: ItineraryDay & { _originalDayNumber?: number }) {
    if (displayItineraryDays.length <= 1) return;
    const original = (day as any)._originalDayNumber ?? day.dayNumber;
    const removedDisplayNumber = day.dayNumber;

    setDeletedDayNumbers((prev) => (prev.includes(original) ? prev : [...prev, original]));
    setInsertedDayNumbers((prev) => prev.map((n) => (n > removedDisplayNumber ? n - 1 : n)));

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

    // Pull the return date back a day to match the now-shorter trip — only
    // when there's actually a day to give back (never below departure).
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

  /**
   * Deletes any one day from the "Add Services to This Booking" list (the
   * trash icon on its accordion header) and keeps the Travel Dates calendar
   * in sync:
   *  - a day that exists on the booking's original itinerary is removed
   *    through handleDeleteItineraryDay (same as deleting it from the
   *    "Itinerary Days" recap above) — its additions go with it, later days
   *    shift up and the return date is pulled back a day;
   *  - a brand-new day (past the original itinerary) has its additions
   *    discarded, later added days shift up, and either the return date is
   *    pulled back a day (when the calendar range covers that day) or the
   *    manual "+ Add Day" count is reduced (when it doesn't).
   * Either way the day's accordion disappears, because `dayNumbers` is
   * derived from the same state.
   */
  function handleDeleteAddedServicesDay(dayNumber: number) {
    if (dayNumbers.length <= 1) return;

    if (dayNumber <= originalMaxDay) {
      const target = displayItineraryDays.find((d: ItineraryDay) => d.dayNumber === dayNumber);
      if (target) {
        deleteOriginalItineraryDay(target);
        return;
      }
      // Not an original day → it's a blank day inserted in the middle.
      if (insertedDayNumbers.includes(dayNumber)) deleteInsertedDay(dayNumber);
      return;
    }

    setAddedDays((prev) => {
      const next: Record<number, ItineraryDay> = {};
      for (const [key, value] of Object.entries(prev)) {
        const n = Number(key);
        if (n === dayNumber) continue;
        const shifted = n > dayNumber ? n - 1 : n;
        next[shifted] = { ...value, dayNumber: shifted };
      }
      return next;
    });

    if (dayNumber <= dateSpanDays && departureDate && returnDate) {
      // Day is covered by the calendar range — shrink the range by one day.
      const ret = new Date(returnDate + "T00:00:00");
      const dep = new Date(departureDate + "T00:00:00");
      if (ret > dep) {
        ret.setDate(ret.getDate() - 1);
        const y = ret.getFullYear();
        const m = String(ret.getMonth() + 1).padStart(2, "0");
        const d = String(ret.getDate()).padStart(2, "0");
        setReturnDate(`${y}-${m}-${d}`);
      }
    } else {
      setManualExtraDays((n) => Math.max(0, n - 1));
    }
  }

  // Removes a blank day that was inserted in the middle: later days move back
  // up, its additions are discarded and the travel dates give the day back.
  function deleteInsertedDay(dayNumber: number) {
    setInsertedDayNumbers((prev) => prev.filter((n) => n !== dayNumber).map((n) => (n > dayNumber ? n - 1 : n)));
    setAddedDays((prev) => {
      const next: Record<number, ItineraryDay> = {};
      for (const [key, value] of Object.entries(prev)) {
        const n = Number(key);
        if (n === dayNumber) continue;
        const shifted = n > dayNumber ? n - 1 : n;
        next[shifted] = shifted === n ? value : { ...value, dayNumber: shifted };
      }
      return next;
    });
    if (dayNumber <= dateSpanDays && departureDate && returnDate) {
      const ret = new Date(returnDate + "T00:00:00");
      const dep = new Date(departureDate + "T00:00:00");
      if (ret > dep) setReturnDate(shiftIsoDate(returnDate, -1));
    } else {
      setManualExtraDays((n) => Math.max(0, n - 1));
    }
  }

  const totalAddedCount = useMemo(
    () => Object.values(addedDays).reduce((sum, d) => sum + countAddedItems(d), 0),
    [addedDays],
  );

  // Itinerary used for the Cost Breakdown + save payload — original days
  // with each day's added-items selections concatenated on top (for days
  // that already existed), plus any brand-new days added past the
  // original itinerary's length, so pricing reflects everything the
  // office has added in this (or a previous) edit — including whole
  // extra days of travel.
  const effectiveItinerary = useMemo(() => {
    if (!itinerary) return itinerary;
    const originalByNumber = new Map<number, ItineraryDay>(
      displayItineraryDays.map((d: ItineraryDay) => [d.dayNumber, d]),
    );
    const days = dayNumbers.map((dayNumber) => {
      const original = originalByNumber.get(dayNumber);
      const added = addedDays[dayNumber];
      if (!original) {
        // Entirely new day beyond the original itinerary — use whatever's
        // been added as the day itself (or an empty placeholder day if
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
  }, [itinerary, displayItineraryDays, addedDays, dayNumbers]);

  // ── Original (locked) itinerary for the "Original Pricing Sheet" ────────
  // Uses the booking's frozen itinerarySnapshot (exactly the day/selection
  // data as it stood the moment this booking was created) instead of the
  // live itinerary's `days` — so this sheet always matches what the
  // customer was originally quoted, even if the master itinerary or its
  // vendor rates have changed since. Everything else (group size flags,
  // tour leader setup, markup, agent selection, currency) still comes from
  // the live itinerary record, since those aren't tracked in the snapshot.
  const originalItineraryForSheet = useMemo(() => {
    if (!itinerary) return null;
    return {
      ...itinerary,
      days: booking?.itinerarySnapshot ?? itinerary.days ?? [],
    };
  }, [itinerary, booking]);

  // Pax size the booking was ORIGINALLY made for — falls back through
  // originalCosting's stamped group size, then the booking's current pax
  // size, so the Original sheet's column count never depends on whatever
  // the office has typed into the Pax Size field on this Edit session.
  const originalPaxSize = booking?.originalCosting?.groupSize ?? booking?.paxSize ?? paxSize;

  // ── Original vs Updated comparison ───────────────────────────────────────
  const originalItemCount = useMemo(
    () => ((booking?.itinerarySnapshot ?? itinerary?.days ?? []) as ItineraryDay[]).reduce((sum: number, d: ItineraryDay) => sum + getDayItems(d).length, 0),
    [itinerary, booking],
  );

  // Item count for the CURRENT (post-deletion, post-addition) state — not
  // simply `originalItemCount + totalAddedCount`, which would still count
  // items that belonged to a day the office has since deleted.
  const updatedItemCount = useMemo(
    () => (effectiveItinerary?.days ?? []).reduce((sum: number, d: ItineraryDay) => sum + getDayItems(d).length, 0),
    [effectiveItinerary],
  );

  const updatedCostingLines = useMemo(() => {
    if (!effectiveItinerary) return [];
    // buildCostingLinesFromPricing returns each category's per-person,
    // pre-markup rate for this pax-size column (quantity 1) — scale it the
    // same way the New Booking page and handleSubmit below do, so this
    // on-screen preview always matches what actually gets saved (and what
    // the invoice ends up showing), instead of showing a lower, un-scaled
    // "solo rate" figure than the booking is really being charged.
    const perPersonLines = buildCostingLinesFromPricing(effectiveItinerary, nprPerUsd, agentNames, 0, effectiveItinerary.currency ?? "USD", vatRate, paxSize);
    return scaleCostingLinesToGroupTotal(perPersonLines, effectiveItinerary, paxSize);
  }, [effectiveItinerary, nprPerUsd, agentNames, vatRate, paxSize]);

  const updatedTotalsByCurrency = useMemo(
    () => updatedCostingLines.reduce<Record<string, number>>((acc, l) => { acc[l.currency] = (acc[l.currency] ?? 0) + l.total; return acc; }, {}),
    [updatedCostingLines],
  );

  const addedServices: AddedServiceEntry[] = useMemo(() => {
    const entries: AddedServiceEntry[] = [];
    for (const dayNumber of dayNumbers) {
      const items = getDayItems(addedDays[dayNumber]);
      for (const it of items) entries.push({ dayNumber, type: it.type, name: it.name, detail: it.detail });
    }
    return entries;
  }, [dayNumbers, addedDays]);

  const originalSide: ComparisonSide = {
    totalsByCurrency: booking?.originalCosting?.totalsByCurrency ?? {},
    paxSize: booking?.originalCosting?.groupSize ?? booking?.paxSize ?? paxSize,
    departureDate: booking?.departureDate ?? departureDate,
    returnDate: booking?.returnDate ?? returnDate,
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
  const showComparison = !!booking?.originalCosting && (totalAddedCount > 0 || originalTotalsFlat !== updatedTotalsFlat);

  async function handleSubmit() {
    if (!canSubmit || !itinerary || !booking) return;
    if (draftDirty) {
      setSubmitError("You have a package arrangement that hasn't been applied — press “Apply arrangement” (or “Revert to saved”) in the Itineraries card first.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Same costing rebuild as the New Booking page — the exact numbers the
      // office just reviewed on the quote sheet above, for the (possibly
      // changed) Pax Size — but priced off `effectiveItinerary` so any
      // services added on this Edit page are included in what's saved.
      const perPersonLines = buildCostingLinesFromPricing(effectiveItinerary, nprPerUsd, agentNames, 0, effectiveItinerary.currency ?? "USD", vatRate, paxSize);
      // Same scaling the New Booking page applies before saving — without
      // this, the Edit page was re-saving costing lines at a single
      // traveller's pre-markup rate (quantity 1), which is what caused a
      // saved/re-saved booking to still show the lower, wrong total on the
      // invoice (e.g. $515) instead of the quote sheet's actual Trip Total
      // (e.g. $606), even after the New Booking page itself was fixed.
      const costingLines = scaleCostingLinesToGroupTotal(perPersonLines, effectiveItinerary, paxSize);
      const costingCurrency = effectiveItinerary.currency ?? "USD";
      const totalsByCurrency = costingLines.reduce<Record<string, number>>((acc, l) => {
        acc[l.currency] = (acc[l.currency] ?? 0) + l.total;
        return acc;
      }, {});
      // Send totalAmount/balanceAmount explicitly too (belt-and-suspenders
      // alongside the backend recomputing it from `costing` on update) so
      // the booking's stored total never drifts from what these costing
      // lines actually foot to.
      const recomputedTotal = totalsByCurrency[costingCurrency] ?? Object.values(totalsByCurrency)[0] ?? 0;
      const paidSoFar = booking.paidAmount ?? 0;

      // Stamp each pax's roomTypeId/roomTypeName from whichever room they're
      // connected to in `rooms`, same as at creation time.
      const paxDetailsWithRooms = paxList.map((pax) => {
        const room = rooms.find((r) => r.paxIds.includes(pax.id));
        return {
          ...pax,
          roomTypeId: room?.roomTypeId ?? null,
          roomTypeName: room?.roomTypeName ?? null,
        };
      });

      await bookingApi.update(booking.id, {
        // Only sent when packages were added / removed / reordered — the
        // backend then rebuilds the booking's itinerary snapshot from them.
        ...(arrangementChanged ? { itineraryIds: applied.ids, overlapWithPrevious: applied.overlaps } : {}),
        agentId: agentId || undefined,
        agentName: selectedAgent?.name,
        bookingFileName: bookingFileName.trim() || undefined,
        departureDate: departureDate as string,
        returnDate: returnDate as string,
        adultsCount: paxSize,
        paxSize,
        paxDetails: paxDetailsWithRooms,
        roomAssignments: rooms,
        currency: costingCurrency,
        costing: {
          lines: costingLines.map((l) => ({ ...l, dayNumber: null })),
          totalsByCurrency,
          groupSize: paxSize,
          generatedAt: new Date().toISOString(),
        },
        totalAmount: recomputedTotal,
        balanceAmount: Math.max(0, recomputedTotal - paidSoFar),
        // Everything added on this Edit page, keyed by day number — kept
        // separate from the frozen itinerary so Original vs Updated always
        // has something to diff against. The backend only stamps
        // `originalCosting` the first time a booking is edited, so it never
        // moves after that no matter how many more items get added later.
        // Blank days inserted mid-itinerary ride along under a reserved key so
        // the shifted original days come back in the same order on reload.
        addedItems: (insertedDayNumbers.length
          ? { ...addedDays, [INSERTED_DAYS_KEY]: insertedDayNumbers }
          : addedDays) as any,
        // Days deleted out of "Itinerary Days" on this (or a previous) Edit
        // visit — the ORIGINAL itinerarySnapshot day numbers, see
        // handleDeleteItineraryDay. Always the full current list: this is a
        // replace, not a merge, same as addedItems above.
        deletedDayNumbers,
      });
      setSaved(true);
    } catch (e: any) {
      setSubmitError(e?.response?.data?.message ?? e?.message ?? "Failed to save booking");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={28} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading booking…</p>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error || !itinerary || !booking) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#EF4444", fontSize: 14, marginBottom: 8 }}>{error ?? "Booking not found."}</p>
        <button onClick={() => router.back()} style={{ color: "#1D4ED8", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  return (
    <Can
      permission="bookings.edit"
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
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 40,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            onClick={() => router.push(`/bookings/${booking.id}`)}
            style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>Edit Booking — {itinerary.title}</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>
              {dayNumbers.length} days · {paxSize} PAX · {itinerary.destination ?? "—"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, background: "#F0FDF4", color: "#15803D", border: "1px solid #DCFCE7", padding: "6px 12px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
            <span style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 9, opacity: 0.75 }}>Booking Ref Number</span>
            {booking.bookingNumber}
          </div>
          <button
            onClick={() => window.print()}
            style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <Printer size={14} /> Print / PDF
          </button>
          {saved ? (
            <button
              onClick={() => router.push(`/bookings/${booking.id}`)}
              style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
            >
              <CheckCircle2 size={14} /> View Booking
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              style={{ background: canSubmit ? "#16A34A" : "#CBD5E1", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: canSubmit ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
            >
              {submitting ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <CheckCircle2 size={14} />}
              {submitting ? "Saving…" : "Save Changes"}
            </button>
          )}
        </div>
      </div>

      {submitError && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
          {submitError}
        </div>
      )}

      {saved && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#F0FDF4", border: "1px solid #DCFCE7", color: "#15803D", borderRadius: 10, padding: "10px 14px", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <CheckCircle2 size={14} />
          Booking {booking.bookingNumber} updated — open the booking above to view it.
        </div>
      )}

      {/* ── BODY ─────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: "auto", margin: "0 auto", padding: "20px 24px 0" }}>

        {/* Top row: Booking Details + Travel Dates (left) and Itinerary Days +
            Pax Details (right). Both columns share the same fixed height and
            scroll their own content internally, same as the New Booking page. */}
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
                    <div style={{ position: "relative" }}>
                      <Users size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                      <input
                        type="number"
                        min={1}
                        value={paxSize}
                        onChange={(e) => handlePaxSizeChange(Number(e.target.value))}
                        style={{ ...inputStyle, fontWeight: 700 }}
                      />
                    </div>
                    {pricingTierChanged && (
                      <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 600, color: "#B45309", display: "flex", alignItems: "center", gap: 4 }}>
                        <Users size={11} />
                        {paxSize} pax now prices as {paxSize > 6 ? "GIT (was FIT)" : "FIT (was GIT)"} — Cost Breakdown below is updated
                      </div>
                    )}
                  </div>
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
                </div>
              </div>
            </div>

            <div style={cardStyle}>
              <StepLabel icon={CalendarRange} title="Travel Dates" subtitle="Click to set departure, click again to set return" />
              <DateRangeCalendar
                departureDate={departureDate}
                returnDate={returnDate}
                onChange={(d, r) => { setDepartureDate(d); setReturnDate(r); }}
              />
            </div>
          </div>

          {/* Right column: pax details + itinerary days */}
          <div
            className="booking-right-col"
            style={{
              display: "flex", flexDirection: "column", gap: 16, minWidth: 0,
              height: COLUMN_HEIGHT, overflowY: "auto", paddingRight: 4,
            }}
          >

            <div style={cardStyle}>
              <StepLabel
                icon={Users}
                title="Pax Details"
                subtitle={`${paxSize} form${paxSize === 1 ? "" : "s"} · adjust Pax Size above to add or remove travellers`}
              />
              <PaxDetailsForm paxList={paxList} onChange={setPaxList} roomLabelForPax={roomLabelForPax} />
            </div>

            <div style={cardStyle}>
              <StepLabel
                icon={BedDouble}
                title="Room Sharing"
                subtitle="Connect pax to share a room — most room types (Twin, Double, Triple…) are meant to hold more than one pax"
              />
              <RoomAssignmentSection paxList={paxList} roomTypes={roomTypes} rooms={rooms} onChange={setRooms} />
            </div>

            {canMergePackages && (
              <div style={cardStyle}>
                <StepLabel
                  icon={Layers}
                  title="Itineraries in This Booking"
                  subtitle="Add or merge itineraries and choose which goes first, in the middle and last"
                />
                <BookingPackageMergePanel
                  packages={mergePanelPackages}
                  draftDirty={draftDirty}
                  appliedDiffersFromSaved={arrangementChanged}
                  busy={mergeBusy}
                  onMove={handleMovePackage}
                  onRemove={handleRemovePackage}
                  onToggleOverlap={handleToggleOverlap}
                  onAdd={handleAddPackage}
                  onApply={handleApplyArrangement}
                  onRevert={handleRevertArrangement}
                />
                {mergeError && (
                  <div style={{ marginTop: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>{mergeError}</div>
                )}
                {arrangementChanged && booking.pdfBodyHtml && (
                  <div style={{ marginTop: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", borderRadius: 10, padding: "8px 12px", fontSize: 12 }}>
                    This booking&apos;s itinerary PDF was edited by hand. Saving rebuilds it from the new package order, so re-check it in “Edit PDF” afterwards.
                  </div>
                )}
              </div>
            )}

            <div style={cardStyle}>
              <StepLabel
                icon={ClipboardList}
                title="Itinerary Days"
                subtitle={
                  departureDate
                    ? canDeleteItineraryDay
                      ? "Day 1 = departure date · last day = return date · use the trash icon to remove a day"
                      : "Day 1 = departure date · last day = return date"
                    : "Select a departure date to see day-by-day dates"
                }
              />
              <BookingDayAccordion
                days={displayItineraryDays}
                departureDate={departureDate}
                returnDate={recapReturnDate}
                onDeleteDay={canDeleteItineraryDay ? handleDeleteItineraryDay : undefined}
              />
            </div>

            <div style={cardStyle}>
              <StepLabel
                icon={PackagePlus}
                title="Add Services to This Booking"
                subtitle={
                  totalAddedCount > 0
                    ? `${totalAddedCount} item${totalAddedCount === 1 ? "" : "s"} added since this booking was created`
                    : "Customer asked for something extra? Add hotel, transport, guide, permit or activity items per day — or add a whole new day below"
                }
              />
              <BookingAddedServicesAccordion
                bookingId={booking.id}
                dayNumbers={dayNumbers}
                originalMaxDay={originalMaxDay}
                departureDate={departureDate}
                returnDate={returnDate}
                addedDays={addedDays}
                onChange={handleAddedDayChange}
                onAddDay={handleAddDay}
                onInsertDay={handleInsertDay}
                insertedDayNumbers={insertedDayNumbers}
                onRemoveLastDay={handleRemoveLastDay}
                onDeleteDay={handleDeleteAddedServicesDay}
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
          </div>
        </div>

        {/* Original vs Updated — only shown once there's actually something
            to compare (items added this session, a previous edit's added
            items, or the costing has otherwise moved since creation). */}
        {showComparison && (
          <div style={{ marginTop: 20 }}>
            <BookingComparisonPanel original={originalSide} updated={updatedSide} addedServices={addedServices} />
          </div>
        )}

        {/* Costing sheets: the Original (locked, exactly as first booked —
            priced off the frozen itinerarySnapshot) side by side with the
            Updated sheet (effectiveItinerary, including anything added on
            this page). Both are always visible, not just when there's a
            diff, so the original quote can always be pulled back up. */}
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
                {originalItineraryForSheet && (
                  <PricingSheet
                    itinerary={originalItineraryForSheet}
                    nprPerUsd={nprPerUsd}
                    agentNames={agentNames}
                    readOnly
                    forcePax={originalPaxSize}
                  />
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
                    : totalAddedCount > 0
                    ? ` — ${totalAddedCount} Item${totalAddedCount === 1 ? "" : "s"} Added`
                    : ""}
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <PricingSheet itinerary={effectiveItinerary} nprPerUsd={nprPerUsd} agentNames={agentNames} readOnly forcePax={paxSize} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ height: 24 }} />
    </div>
    </Can>
  );
}