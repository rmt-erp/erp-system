"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { dayDateOffset } from "@/lib/booking-nights";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertCircle, ArrowLeft, ChevronDown, ChevronRight, FilePenLine, Loader2, Lock } from "lucide-react";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { inventoryApi, InventoryAgentItem } from "@/lib/api/vendorApi";
import { apiClient } from "@/lib/api/client";
import { bookingApi, Booking, CreateBookingRevisionPayload, RevisionScope } from "@/lib/api/bookingApi";
import { combineItinerariesForBooking } from "@/lib/booking-package-combine";
import { overlapPackageIds, withBookingMarkup } from "@/lib/booking-markup";
import { isBookingLocked } from "@/lib/booking-lock";
import type { AmendSelection } from "@/lib/booking-amend";
import {
  buildDayUpdates,
  dayContentChanged,
  diffCostingByCategory,
  pickTotal,
  rateDrift,
  totalsOf,
  withDayDefaults,
} from "@/lib/booking-amend-days";
import { toast } from "@/hooks/use-toast";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { buildDayChangeGroups, buildPriceChangeGroup } from "@/lib/booking-ammend-day-changes";
import type { AmendChangeGroup } from "@/lib/booking-amend-changes";
import { AmendTaskForm, amendTaskDescription, amendTaskTitle } from "../../../components/AmendTaskModal";
import { buildCostingLinesFromPricing, scaleCostingLinesToGroupTotal } from "../../../../itinerary/components/PricingSheet";
import { DayAccordion } from "../../../../itinerary/plan/[id]/components/DayAccordion";
import {
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
  fetchInventoryRoomTypes,
} from "../../../../itinerary/plan/[id]/components/planHelpers";
import { countDayItems, shiftIsoDate } from "./booking-days";

// ─────────────────────────────────────────────────────────────────────────────
// Amend editor — /bookings/[id]/edit?amend=<scope>&days=1,3
//
// Opened from the Amend button on a LOCKED booking. It does not use the normal
// Edit page's auto-save (the server refuses that for locked bookings). Instead:
//   • the days come straight from booking.itinerarySnapshot — the same list the
//     Amend modal showed and the server validates against;
//   • only the days picked in the modal can be edited; every other day is shown
//     read-only;
//   • nothing is saved until "Save amendment": one request creates a new
//     revision (see POST /bookings/:id/revisions).
// ─────────────────────────────────────────────────────────────────────────────

const SCOPE_LABEL: Record<RevisionScope, string> = {
  itinerary: "Itinerary",
  invoice: "Invoice",
  both: "Itinerary and invoice",
};

const CATEGORY_LABEL: Record<string, string> = {
  hotel: "Hotels",
  transport: "Transport",
  airline: "Flights",
  guide: "Guides",
  permit: "Permits",
  activity: "Activities",
  custom: "Other",
};

const money = (n: number) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
const errMsg = (e: any, fallback: string) => e?.response?.data?.message
  ? (Array.isArray(e.response.data.message) ? e.response.data.message.join(", ") : String(e.response.data.message))
  : e?.message || fallback;

type Priced = { lines: any[]; totals: Record<string, number> };

export function AmendBookingEditor({ selection }: { selection: AmendSelection }) {
  const { id: bookingId } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [meta, setMeta] = useState<any>(null);
  const [agents, setAgents] = useState<InventoryAgentItem[]>([]);
  const [nprPerUsd, setNprPerUsd] = useState(135);
  const [vatRate, setVatRate] = useState(13);
  const [vehicleTypes, setVehicleTypes] = useState<any[]>([]);
  const [guideRoles, setGuideRoles] = useState<any[]>([]);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<any[]>([]);
  const [baseRevision, setBaseRevision] = useState(0);

  // Draft copies of the SELECTED days only, keyed by day number.
  const [edits, setEdits] = useState<Record<number, ItineraryDay>>({});
  const [openDays, setOpenDays] = useState<Record<number, boolean>>({});
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const dragDayRef = useRef<number | null>(null);
  const dayWrapRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [costingChoice, setCostingChoice] = useState<"details" | "costing">("details");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Set once the amendment is saved. The page stays put and the "New task" form is shown in the same dialog;
  // only when that is created / skipped / closed do we refresh and go back to the booking page.
  const [followUp, setFollowUp] = useState<{ versionNumber: number; groups: AmendChangeGroup[] } | null>(null);
  const [taskBusy, setTaskBusy] = useState(false);

  // ── Load ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bk = await bookingApi.getOne(bookingId);
        const ids: string[] = bk.itineraryIds?.length ? bk.itineraryIds : bk.itineraryId ? [bk.itineraryId] : [];

        const loadIds = Array.from(new Set([...ids, ...overlapPackageIds(bk.itinerarySnapshot as any[])]));

        const [sources, usdRate, allAgents, policy, vTypes, gRoles, rTypes, revisions] = await Promise.all([
          Promise.all(loadIds.map((id) => itineraryApi.get(id).catch(() => null))),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
          apiClient.get("/settings/financial-policy").then((r) => r.data).catch(() => null),
          fetchInventoryVehicleTypes().catch(() => []),
          fetchInventoryGuideRoles().catch(() => []),
          fetchInventoryRoomTypes().catch(() => []),
          bookingApi.listRevisions(bookingId).catch(() => []),
        ]);
        if (cancelled) return;

        // Pricing flags (markup, tour leader, agent pricing…) come from the
        // itineraries the booking was made from — exactly as on the Edit page.
        const loaded = (sources as any[]).filter(Boolean);
        const srcs = loaded.filter((s) => ids.includes(s.id));
        const priced = srcs.length
          ? (withBookingMarkup(
              combineItinerariesForBooking(srcs, srcs.map(() => false)).itinerary,
              (id) => loaded.find((s) => s.id === id),
              ids,
              bk.itinerarySnapshot as any[],
            ) as any)
          : null;

        setBooking(bk);
        setMeta(priced);
        setNprPerUsd(usdRate ?? 135);
        setAgents((allAgents as InventoryAgentItem[]) ?? []);
        if ((policy as any)?.vatRate) setVatRate(Number((policy as any).vatRate));
        setVehicleTypes((vTypes as any[]) ?? []);
        setGuideRoles((gRoles as any[]) ?? []);
        setInventoryRoomTypes(((rTypes as any[]) ?? []).filter((rt: any) => rt.isActive !== false));
        setBaseRevision(Math.max(0, ...(revisions as any[]).map((r) => Number(r.revisionNumber) || 0)));

        const snapshot: ItineraryDay[] = Array.isArray(bk.itinerarySnapshot) ? bk.itinerarySnapshot : [];
        const drafts: Record<number, ItineraryDay> = {};
        for (const n of selection.dayNumbers) {
          const src = snapshot.find((d) => Number(d?.dayNumber) === n);
          if (src) drafts[n] = withDayDefaults(src);
        }
        setEdits(drafts);
        const first = selection.dayNumbers.find((n) => drafts[n]);
        setOpenDays(first ? { [first]: true } : {});
      } catch (e: any) {
        if (!cancelled) setLoadError(errMsg(e, "Failed to load booking"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  // ── Derived ────────────────────────────────────────────────────────────────
  const originalDays: ItineraryDay[] = useMemo(
    () => (Array.isArray(booking?.itinerarySnapshot) ? (booking!.itinerarySnapshot as ItineraryDay[]) : []),
    [booking],
  );
  const selectedNumbers = useMemo(
    () => selection.dayNumbers.filter((n) => originalDays.some((d) => Number(d?.dayNumber) === n)),
    [selection, originalDays],
  );
  const missingNumbers = selection.dayNumbers.filter((n) => !selectedNumbers.includes(n));
  const lockedDays = useMemo(
    () => originalDays.filter((d) => !selectedNumbers.includes(Number(d.dayNumber))),
    [originalDays, selectedNumbers],
  );

  const dayUpdates = useMemo(() => buildDayUpdates(originalDays, edits, selectedNumbers), [originalDays, edits, selectedNumbers]);
  const changedNumbers = useMemo(() => Object.keys(dayUpdates).map(Number).sort((a, b) => a - b), [dayUpdates]);
  const hasChanges = changedNumbers.length > 0;

  const paxSize = booking?.paxSize ?? booking?.adultsCount ?? 1;
  const currency: string = meta?.currency ?? booking?.currency ?? "USD";
  const agentNames = useMemo(() => {
    const ids: string[] = meta?.selectedAgentIds ?? [];
    return agents.filter((a) => ids.includes(a.id)).map((a) => a.name);
  }, [agents, meta]);

  /** Prices a whole day list the same way the Edit page and New Booking page do. */
  const priceDays = useCallback(
    (days: any[]): Priced | null => {
      if (!meta || days.length === 0) return null;
      try {
        const itin = { ...meta, days, numberOfDays: days.length, totalDays: days.length, totalNights: Math.max(0, days.length - 1) };
        const perPerson = buildCostingLinesFromPricing(itin, nprPerUsd, agentNames, 0, currency, vatRate, paxSize);
        const lines = scaleCostingLinesToGroupTotal(perPerson, itin, paxSize);
        return { lines, totals: totalsOf(lines as any) };
      } catch {
        return null;
      }
    },
    [meta, nprPerUsd, agentNames, currency, vatRate, paxSize],
  );

  const effectiveDays = useMemo(
    () => originalDays.map((d) => (changedNumbers.includes(Number(d.dayNumber)) ? (edits[Number(d.dayNumber)] ?? d) : d)),
    [originalDays, edits, changedNumbers],
  );
  const newPrice = useMemo(() => (hasChanges ? priceDays(effectiveDays) : null), [hasChanges, priceDays, effectiveDays]);
  const baselinePrice = useMemo(() => priceDays(originalDays), [priceDays, originalDays]);

  const storedTotal = Number(booking?.totalAmount ?? 0);
  const newTotal = newPrice ? pickTotal(newPrice.totals, currency) : null;
  const drift = baselinePrice ? rateDrift(storedTotal, pickTotal(baselinePrice.totals, currency)) : 0;
  const categoryDiffs = useMemo(
    () => (newPrice ? diffCostingByCategory(booking?.costing?.lines as any, newPrice.lines, currency) : []),
    [newPrice, booking, currency],
  );

  const scope = selection.scope;
  const costingAvailable = !!meta;
  // itinerary → never touches the price. invoice → always does. both → asked on save.
  const willUpdateCosting = scope === "invoice" ? true : scope === "both" ? costingChoice === "costing" : false;
  const costingBlocked = willUpdateCosting && (!costingAvailable || !newPrice);

  const syntheticItinerary = useMemo(
    () => ({
      // Not a UUID on purpose: the day editor only loads comment threads for real itinerary ids.
      id: `booking-amend-${bookingId}`,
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

  const dateFor = (n: number): string | null => {
    const dep = (booking?.departureDate ?? "").slice(0, 10);
    const day = ((booking?.itinerarySnapshot ?? []) as any[]).find((d) => Number(d?.dayNumber) === n);
    const chosen = day?._nightExtension === "post" ? String(day._additionalDate ?? "").slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(chosen)) return chosen;
    return /^\d{4}-\d{2}-\d{2}$/.test(dep) ? shiftIsoDate(dep, dayDateOffset(day, n)) : null;
  };

  // Warn before the tab closes with unsaved edits.
  useEffect(() => {
    if (!hasChanges || done) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasChanges, done]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const handleUpdateDay = (updated: ItineraryDay) => {
    setEdits((prev) => ({ ...prev, [Number(updated.dayNumber)]: updated }));
  };

  const handleBack = () => {
    if (hasChanges && !window.confirm("You have unsaved changes to this amendment. Leave without saving?")) return;
    router.push(`/bookings/${bookingId}`);
  };

  const openConfirm = () => {
    setSaveError(null);
    setCostingChoice("details");
    setConfirmOpen(true);
  };

  /** Last step, after the "New task" form: refresh the booking data and go back to the booking page. */
  const finish = () => {
    void queryClient.invalidateQueries({
      predicate: (q) => ["booking", "bookings", "booking-revisions"].includes(String(q.queryKey?.[0])),
    });
    router.push(`/bookings/${bookingId}`);
  };

  const submit = async () => {
    if (!booking || !hasChanges || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      // Someone else may have amended this booking while this page was open.
      const latest = await bookingApi.listRevisions(booking.id);
      const latestNo = Math.max(0, ...latest.map((r) => Number(r.revisionNumber) || 0));
      if (latestNo !== baseRevision) {
        setSaveError(
          "This booking was amended by someone else while you were editing. Reload this page to start from the latest version, so their changes are not overwritten.",
        );
        return;
      }

      const payload: CreateBookingRevisionPayload = {
        scope,
        dayNumbers: selectedNumbers,
        dayUpdates,
        updateCosting: willUpdateCosting,
        reason: reason.trim() || undefined,
      };
      if (willUpdateCosting) {
        if (!newPrice) {
          setSaveError("The costing could not be calculated, so it cannot be updated.");
          return;
        }
        payload.costing = {
          lines: newPrice.lines.map((l: any) => ({ ...l, dayNumber: null })),
          totalsByCurrency: newPrice.totals,
          groupSize: paxSize,
          generatedAt: new Date().toISOString(),
        };
        payload.totalAmount = pickTotal(newPrice.totals, currency);
      }

      const result = await bookingApi.createRevision(booking.id, payload);
      setDone(true);
      toast({
        title: `Amendment saved as version ${result.revision.revisionNumber}`,
        description: result.pdfBodyStale
          ? "This booking has a hand-edited itinerary PDF. It does not follow these changes, so regenerate it from the itinerary."
          : undefined,
      });

      // Everything that was amended, for the task created next.
      let groups: AmendChangeGroup[] = [];
      try {
        groups = buildDayChangeGroups(originalDays, dayUpdates);
        if (willUpdateCosting && newTotal !== null) {
          const price = buildPriceChangeGroup({
            currency,
            oldTotal: storedTotal,
            newTotal,
            categories: categoryDiffs,
            categoryLabel: (c) => CATEGORY_LABEL[c] ?? c,
          });
          if (price) groups.push(price);
        }
      } catch (diffError) {
        // The amendment is already saved — never let a problem listing the changes stop the task window.
        console.error("Could not list the amended details", diffError);
      }
      const info = [
        {
          label: "Amended",
          to: scope === "both" ? (willUpdateCosting ? "Itinerary details and costing" : "Itinerary details only") : SCOPE_LABEL[scope],
        },
        ...(willUpdateCosting ? [] : [{ label: `The price stays at ${booking.currency} ${money(storedTotal)}` }]),
        ...(reason.trim() ? [{ label: `Reason: ${reason.trim()}` }] : []),
        ...(result.pdfBodyStale ? [{ label: "This booking has a hand-edited itinerary PDF — regenerate it from the itinerary" }] : []),
      ];
      groups.push({ title: "Amendment", kind: "info", lines: info });

      // Do NOT leave the page yet: show the "New task" form first (see finish()).
      setFollowUp({ versionNumber: result.revision.revisionNumber, groups });
    } catch (e: any) {
      setSaveError(errMsg(e, "Failed to save the amendment"));
    } finally {
      setSaving(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400 mx-auto" />
          <p className="text-xs text-slate-400">Loading booking…</p>
        </div>
      </div>
    );
  }

  if (loadError || !booking) {
    return <Notice tone="error" title="Could not load this booking" body={loadError ?? "Booking not found."} backHref="/bookings" backLabel="Back to bookings" />;
  }

  if (!isBookingLocked(booking)) {
    return (
      <Notice
        tone="info"
        title="This booking is not locked"
        body="Only a confirmed booking is amended. This one can be edited directly."
        backHref={`/bookings/${booking.id}/edit`}
        backLabel="Open the normal editor"
      />
    );
  }

  if (selectedNumbers.length === 0) {
    return (
      <Notice
        tone="error"
        title="None of the selected days exist on this booking"
        body="The booking may have changed since you picked the days. Go back and choose again."
        backHref={`/bookings/${booking.id}`}
        backLabel="Back to booking"
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="flex items-center gap-1.5 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg px-3 py-1.5 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">Amend {booking.bookingNumber}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {SCOPE_LABEL[scope]}, {selectedNumbers.length === originalDays.length ? "all days" : `day${selectedNumbers.length === 1 ? "" : "s"} ${selectedNumbers.join(", ")}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:block text-xs text-slate-400">
              {hasChanges ? `${changedNumbers.length} day${changedNumbers.length === 1 ? "" : "s"} changed` : "No changes yet"}
            </span>
            <button
              type="button"
              disabled={!hasChanges}
              onClick={openConfirm}
              className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
            >
              <FilePenLine className="w-3.5 h-3.5" />
              Review and save
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">
        {/* What is and is not editable */}
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <Lock className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            <p>
              <span className="font-semibold">{booking.bookingNumber} is confirmed and locked.</span> You can change only the
              days below. Everything else stays as it is.
            </p>
            <p className="text-sky-800/80 text-xs">
              {scope === "itinerary" && `The price stays at ${booking.currency} ${money(storedTotal)}. Only the itinerary details are updated.`}
              {scope === "invoice" && "The costing is recalculated from the items on these days when you save."}
              {scope === "both" && "When you save, you choose whether to update the itinerary details only or the costing as well."}
            </p>
          </div>
        </div>

        {missingNumbers.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            Day{missingNumbers.length === 1 ? "" : "s"} {missingNumbers.join(", ")} no longer exist{missingNumbers.length === 1 ? "s" : ""} on this booking and {missingNumbers.length === 1 ? "was" : "were"} skipped.
          </div>
        )}

        {/* Editable days */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-800">Days you can edit</h2>
          {selectedNumbers.map((n) => {
            const day = edits[n];
            if (!day) return null;
            const dt = dateFor(n);
            const changed = dayContentChanged(originalDays.find((d) => Number(d.dayNumber) === n), day);
            return (
              <div key={n}>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1 px-0.5">
                  <span className="font-semibold">{dt ? format(new Date(dt + "T00:00:00"), "EEE, d MMM yyyy") : `Day ${n}`}</span>
                  {changed && <span className="rounded-md bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-semibold">Edited</span>}
                </div>
                <DayAccordion
                  day={day}
                  itinerary={syntheticItinerary}
                  isOpen={!!openDays[n]}
                  isActive={activeDay === n}
                  onToggle={() => setOpenDays((prev) => ({ ...prev, [n]: !prev[n] }))}
                  onActivate={() => setActiveDay(n)}
                  onUpdateDay={handleUpdateDay}
                  // Amendments never move, add or remove days.
                  onReorderDay={() => {}}
                  bookingFlightFields
                  vehicleTypes={vehicleTypes}
                  guideRoles={guideRoles}
                  gitFitType={gitFitType}
                  inventoryRoomTypes={inventoryRoomTypes}
                  dragDayRef={dragDayRef}
                  dayWrapRef={dayWrapRefs}
                  nprPerUsd={nprPerUsd}
                  selectedAgentNames={agentNames}
                  canDelete={false}
                />
              </div>
            );
          })}
        </section>

        {/* Price preview */}
        {scope !== "itinerary" && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-800">Price</h2>
            </div>
            <div className="px-5 py-4 space-y-3 text-sm">
              {!costingAvailable ? (
                <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs">
                  The itineraries this booking was priced from are no longer available, so the costing cannot be recalculated.
                </p>
              ) : !hasChanges ? (
                <p className="text-slate-500 text-xs">Edit a day to see how the price changes. Current total: {currency} {money(storedTotal)}.</p>
              ) : !newPrice ? (
                <p className="text-rose-700 text-xs">The costing could not be calculated for these changes.</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <Figure label="Current total" value={`${currency} ${money(storedTotal)}`} />
                    <Figure label="After this amendment" value={`${currency} ${money(newTotal ?? 0)}`} />
                    <Figure
                      label="Difference"
                      value={`${(newTotal ?? 0) - storedTotal >= 0 ? "+" : "−"}${currency} ${money(Math.abs((newTotal ?? 0) - storedTotal))}`}
                      tone={(newTotal ?? 0) - storedTotal === 0 ? "plain" : (newTotal ?? 0) > storedTotal ? "up" : "down"}
                    />
                  </div>
                  {categoryDiffs.length > 0 && (
                    <div className="rounded-lg border border-slate-100 divide-y divide-slate-100">
                      {categoryDiffs.map((c) => (
                        <div key={c.category} className="flex items-center justify-between px-3 py-1.5 text-xs">
                          <span className="text-slate-600">{CATEGORY_LABEL[c.category] ?? c.category}</span>
                          <span className="text-slate-500">
                            {money(c.oldTotal)} → <span className="font-semibold text-slate-800">{money(c.newTotal)}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {Math.abs(drift) >= 1 && <DriftNote drift={drift} currency={currency} />}
                </>
              )}
            </div>
          </section>
        )}

        {/* Locked days */}
        {lockedDays.length > 0 && (
          <LockedDays days={lockedDays} dateFor={dateFor} />
        )}
      </div>

      {/* Review and save */}
      <Modal
        isOpen={confirmOpen}
        onClose={(open) => {
          if (saving || taskBusy) return;
          // Closing the "New task" form (X / Esc) counts as skipping it.
          if (followUp) {
            if (!open) finish();
            return;
          }
          setConfirmOpen(open);
        }}
        size="lg"
        title={followUp ? amendTaskTitle : "Save this amendment"}
        description={
          followUp
            ? amendTaskDescription(booking.bookingNumber ?? "", followUp.versionNumber)
            : `This creates version ${Math.max(baseRevision, 1) + 1} of ${booking.bookingNumber}. The earlier versions stay available to view and compare.`
        }
      >
        {followUp ? (
          <AmendTaskForm
            bookingId={booking.id}
            bookingLabel={booking.bookingNumber ?? ""}
            versionNumber={followUp.versionNumber}
            groups={followUp.groups}
            onClose={finish}
            onBusyChange={setTaskBusy}
          />
        ) : (
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-1.5">Days changed</p>
            <p className="text-sm text-slate-800">{changedNumbers.map((n) => `Day ${n}`).join(", ")}</p>
          </div>

          {scope === "itinerary" && (
            <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
              Itinerary details only. The price stays at {booking.currency} {money(storedTotal)} and the pricing sheet is not changed.
            </p>
          )}

          {scope === "both" && (
            <div role="radiogroup" aria-label="What to save" className="grid gap-2">
              <ChoiceCard
                active={costingChoice === "details"}
                onSelect={() => setCostingChoice("details")}
                title="Itinerary details only"
                body={`The price stays at ${booking.currency} ${money(storedTotal)}. Nothing changes in the pricing sheet.`}
              />
              <ChoiceCard
                active={costingChoice === "costing"}
                disabled={!costingAvailable || !newPrice}
                onSelect={() => setCostingChoice("costing")}
                title="Itinerary details and costing"
                body={
                  newPrice && newTotal !== null
                    ? `The total changes from ${currency} ${money(storedTotal)} to ${currency} ${money(newTotal)}.`
                    : "The costing cannot be calculated for this booking."
                }
              />
            </div>
          )}

          {scope === "invoice" && newPrice && newTotal !== null && (
            <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
              The total changes from {currency} {money(storedTotal)} to <span className="font-semibold text-slate-900">{currency} {money(newTotal)}</span>.
            </p>
          )}

          {willUpdateCosting && Math.abs(drift) >= 1 && <DriftNote drift={drift} currency={currency} />}

          <div>
            <label htmlFor="amend-reason" className="text-xs font-semibold text-slate-500">Reason (optional)</label>
            <Textarea
              id="amend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={2000}
              placeholder="Why is this booking being amended? This is shown in the version history."
              className="mt-1.5 min-h-20"
            />
          </div>

          {saveError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              {saveError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmOpen(false)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg px-3.5 py-2 transition-colors"
            >
              Keep editing
            </button>
            <button
              type="button"
              disabled={saving || costingBlocked}
              onClick={submit}
              className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? "Saving…" : "Save amendment"}
            </button>
          </div>
        </div>
        )}
      </Modal>
    </div>
  );
}

// ── Small pieces ─────────────────────────────────────────────────────────────

function Notice({ tone, title, body, backHref, backLabel }: {
  tone: "error" | "info"; title: string; body: string; backHref: string; backLabel: string;
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-8">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-3">
        <AlertCircle className={`w-8 h-8 mx-auto ${tone === "error" ? "text-rose-400" : "text-sky-400"}`} />
        <h1 className="text-base font-semibold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">{body}</p>
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" />
          {backLabel}
        </Link>
      </div>
    </div>
  );
}

function Figure({ label, value, tone = "plain" }: { label: string; value: string; tone?: "plain" | "up" | "down" }) {
  const color = tone === "up" ? "text-rose-600" : tone === "down" ? "text-emerald-600" : "text-slate-900";
  return (
    <div>
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className={`text-sm font-semibold ${color}`}>{value}</p>
    </div>
  );
}

function DriftNote({ drift, currency }: { drift: number; currency: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>
        With today&apos;s rates, even the unchanged days price {currency} {money(Math.abs(drift))} {drift > 0 ? "higher" : "lower"} than
        this booking&apos;s saved total. Part of the difference above comes from rate changes, not only from the days you edited.
      </span>
    </div>
  );
}

function ChoiceCard({ active, disabled, onSelect, title, body }: {
  active: boolean; disabled?: boolean; onSelect: () => void; title: string; body: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onSelect}
      className={`rounded-xl border px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-50 disabled:cursor-not-allowed ${
        active ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <span className="block text-sm font-semibold text-slate-900">{title}</span>
      <span className="block text-xs text-slate-500 mt-0.5">{body}</span>
    </button>
  );
}

/** The days that are NOT part of this amendment: visible for context, never editable. */
function LockedDays({ days, dateFor }: { days: ItineraryDay[]; dateFor: (n: number) => string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors"
      >
        {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        <Lock className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-sm font-semibold text-slate-700">Locked days ({days.length})</span>
        <span className="text-xs text-slate-400">Not part of this amendment</span>
      </button>
      {open && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {days.map((d) => {
            const dt = dateFor(Number(d.dayNumber));
            const n = countDayItems(d);
            return (
              <div key={d.dayNumber} className="flex items-center gap-3 px-5 py-2.5 text-sm text-slate-500">
                <span className="font-semibold text-slate-700 shrink-0">Day {d.dayNumber}</span>
                {dt && <span className="text-[11px] text-slate-400 shrink-0">{format(new Date(dt + "T00:00:00"), "EEE, d MMM")}</span>}
                <span className="truncate">{(d as any).title || ""}</span>
                <span className="ml-auto text-[11px] text-slate-400 shrink-0">{n} item{n === 1 ? "" : "s"}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}