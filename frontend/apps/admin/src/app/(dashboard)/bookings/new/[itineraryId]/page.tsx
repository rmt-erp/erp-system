"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Loader2, Printer,
  CalendarRange, ClipboardList, ReceiptText, CheckCircle2, Pencil,
  Building2, FileText, Users, BedDouble, Lock,
} from "lucide-react";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";
import { inventoryApi, InventoryAgentItem, InventoryRoomTypeItem } from "@/lib/api/vendorApi";
import { bookingApi, BookingPaxDetail, BookingRoomAssignment } from "@/lib/api/bookingApi";
import { apiClient } from "@/lib/api/client";
import { PricingSheet, buildCostingLinesFromPricing, scaleCostingLinesToGroupTotal } from "../../../itinerary/components/PricingSheet";
import { combineItinerariesForBooking, CombinedPackageInfo } from "@/lib/booking-package-combine";
import { DateRangeCalendar } from "./components/DateRangeCalendar";
import { BookingDayAccordion } from "./components/BookingDayAccordion";
import { PaxDetailsForm, buildEmptyPaxList, resizePaxList } from "./components/PaxDetailsForm";
import { collectItineraryFlights, pruneAssignedFlights } from "@/lib/booking-pax-flights";
import { RoomAssignmentSection, buildRoomLabelLookup, pruneRoomAssignments } from "./components/RoomAssignmentSection";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

// ─────────────────────────────────────────────────────────────────────────────
// Booking ref number preview
// The real, authoritative booking ref number (e.g. "026QT0001") is assigned by
// the backend on create, based on the *travel (departure) year* — not the
// year the booking is created in. We fetch that same value up front (via a
// read-only preview endpoint) so it's shown accurately before the office even
// hits Create; this placeholder is only used for the instant before that
// request resolves, or if it fails. It's re-fetched whenever the selected
// departure date crosses into a different year (see the effect below).
// ─────────────────────────────────────────────────────────────────────────────
function generateBookingNumberPreview(): string {
  const yearPrefix = String(new Date().getFullYear() % 1000).padStart(3, "0");
  return `${yearPrefix}QT`;
}

// Calls the real backend wrapper (bookingApi), which now accepts an optional
// travelDate — see the fix in lib/api/bookingApi.ts. This goes through the
// shared axios `apiClient`, which is configured with the correct
// NEXT_PUBLIC_API_URL base (e.g. http://localhost:3001/api/v1) — a plain
// relative fetch('/api/...') does NOT work here since this Next.js app has
// no server-side rewrite for /api and talks to the backend directly.
async function fetchNextBookingNumber(travelDate?: string | null): Promise<string | null> {
  try {
    return await bookingApi.previewNextNumber(travelDate ?? undefined);
  } catch (err) {
    console.error("next-number fetch error", err);
    return null;
  }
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
// (Pax Details + Itinerary Days) columns. Each column scrolls its own content
// internally; overscrollBehavior is left at its default ("auto") on purpose so
// that once a column hits the bottom of its own scroll, further scrolling
// chains up to the page instead of getting trapped — that's what carries the
// user down to the Cost Breakdown section below.
const COLUMN_HEIGHT = "620px";

export default function NewBookingFromItineraryPage() {
  const { itineraryId: itineraryIdParam } = useParams<{ itineraryId: string }>();
  const router = useRouter();

  // One or more itinerary costing packages, comma-joined in the route by the
  // picker page (see bookings/new/page.tsx) when Sales combines more than
  // one — e.g. "International Arrival Package" + "Cooking Course" +
  // "Annapurna Poonhill Trek" into one complete booking. A single id here
  // behaves exactly as before.
  const sourceIds = useMemo(
    () => decodeURIComponent(itineraryIdParam ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    [itineraryIdParam],
  );
  const isCombined = sourceIds.length > 1;

  // `itinerary` is either the single fetched itinerary (1 package) or a
  // synthetic combined itinerary-shaped object built by
  // combineItinerariesForBooking (2+ packages) — every existing component
  // below (PricingSheet, BookingDayAccordion, buildCostingLinesFromPricing)
  // only ever reads itinerary.days/groupSize/pricing flags, so neither cares
  // which one it got.
  const [itinerary, setItinerary] = useState<any | null>(null);
  // The real, unmodified source itineraries as fetched — used for the
  // locked-check gate and for the actual create-booking request (which
  // always sends the real ids, never the synthetic combined one).
  const [sourceItineraries, setSourceItineraries] = useState<Itinerary[]>([]);
  const [packages, setPackages] = useState<CombinedPackageInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  // VAT rate from Financial Policy settings — used so the "Direct Cost" line
  // items built at submit-time (buildCostingLinesFromPricing) match the same
  // VAT-inclusive Guide/Staff totals shown in the PricingSheet above, which
  // self-fetches this same rate. Falls back to 13 if the policy isn't set yet,
  // mirroring PricingSheet's own fallback.
  const [vatRate, setVatRate] = useState<number>(13);

  const [bookingNumberPreview, setBookingNumberPreview] = useState<string>(() => generateBookingNumberPreview());
  // True while the exact sequence number is being fetched/refetched (initial
  // load, or right after the travel date crosses into a new year). The ref
  // number box shows a small spinner during this window instead of a fake
  // placeholder string, so nothing ever gets truncated with "…" unless the
  // real value is genuinely too wide for the box.
  const [bookingNumberLoading, setBookingNumberLoading] = useState(true);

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
  const [createdBooking, setCreatedBooking] = useState<{ id: string; bookingNumber: string } | null>(null);

  // Aligned index-for-index with sourceIds/sourceItineraries. This route (no
  // manual toggle UI, unlike bookings/new/page.tsx) auto-detects a handover
  // day: a package overlaps with the previous one when its own startDate is
  // the same calendar day as the previous package's endDate — e.g. a 2N/3D
  // package's arrival night landing on the day the prior package already
  // ended on — instead of always assuming plain day-by-day concatenation.
  // Recomputed whenever the source itineraries load (see the effect below).
  const [overlapWithPrevious, setOverlapWithPrevious] = useState<boolean[]>([]);

  useEffect(() => {
    async function load() {
      if (!sourceIds.length) {
        setError("No itinerary costing package selected.");
        setLoading(false);
        setBookingNumberLoading(false);
        return;
      }
      try {
        const [rawSources, usdRate, allAgents, allRoomTypes, nextNumber, financialPolicy] = await Promise.all([
          Promise.all(sourceIds.map((id) => itineraryApi.get(id))),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
          inventoryApi.listRoomTypes().catch(() => []),
          fetchNextBookingNumber(departureDate),
          apiClient.get('/settings/financial-policy').then(r => r.data).catch(() => null),
        ]);

        setSourceItineraries(rawSources);

        // Auto-detect handover days: package idx overlaps with idx-1 when
        // its startDate is the same calendar day idx-1's endDate lands on.
        // idx 0 never overlaps (no previous package). See the state comment
        // above — this route has no manual toggle UI to ask the office.
        const autoOverlaps = rawSources.map((src, idx) => {
          if (idx === 0) return false;
          const prevEnd = rawSources[idx - 1]?.endDate;
          const thisStart = src.startDate;
          return !!prevEnd && !!thisStart && prevEnd === thisStart;
        });
        setOverlapWithPrevious(autoOverlaps);

        // 1 package: use it as-is (byte-for-byte the same object the page
        // has always worked with). 2+: combine into one itinerary-shaped
        // object (concatenated, renumbered days, folding any auto-detected
        // handover day into the previous day; pricing flags OR'd; biggest
        // group size wins — see combineItinerariesForBooking's doc comment)
        // so the pricing sheet, day accordion and costing builder below need
        // no changes at all to handle either case.
        const { itinerary: combined, packages: combinedPackages } = combineItinerariesForBooking(rawSources, autoOverlaps);
        setItinerary(combined);
        setPackages(combinedPackages);

        setNprPerUsd(usdRate ?? 135);
        if (financialPolicy?.vatRate) setVatRate(Number(financialPolicy.vatRate));
        setAgents(allAgents ?? []);
        setRoomTypes((allRoomTypes ?? []).filter((rt: InventoryRoomTypeItem) => rt.isActive !== false));
        if (nextNumber) setBookingNumberPreview(nextNumber);

        const selectedIds: string[] = (combined as any)?.selectedAgentIds ?? [];
        const names = (allAgents as any[])
          .filter((a: any) => selectedIds.includes(a.id))
          .map((a: any) => a.name);
        setAgentNames(names);

        // Default the agent selector to the (single) itinerary's chosen
        // agent, if it has one — a combined booking has no single
        // agentOverride (each source may disagree), so it falls straight to
        // the first selected agent id across every package.
        const defaultAgentId: string =
          (combined as any)?.agentOverride?.agentId ?? selectedIds[0] ?? "";
        setAgentId(defaultAgentId);

        // Pax size is auto-derived from the (combined) group size; the pax
        // details form is generated to match this count.
        const size: number = (combined as any)?.groupSize ?? 1;
        setPaxSize(size);
        setPaxList(buildEmptyPaxList(size));
      } catch (e: any) {
        setError(e?.message ?? "Failed to load itinerary");
      } finally {
        setLoading(false);
        setBookingNumberLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itineraryIdParam]);

  // When departure is chosen and there's no return date yet, suggest one based
  // on the itinerary's day count — the user can still override it on the calendar.
  useEffect(() => {
    if (departureDate && !returnDate && itinerary?.numberOfDays) {
      const dep = new Date(departureDate + "T00:00:00");
      const suggested = new Date(dep);
      suggested.setDate(suggested.getDate() + Math.max(0, itinerary.numberOfDays - 1));
      const y = suggested.getFullYear();
      const m = String(suggested.getMonth() + 1).padStart(2, "0");
      const d = String(suggested.getDate()).padStart(2, "0");
      setReturnDate(`${y}-${m}-${d}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureDate]);

  // Re-preview the booking ref number whenever the selected travel (departure)
  // date lands in a different year than the one currently shown — e.g. picking
  // a 2027 departure date updates "026QT----" to "027QT0003" (or whatever the
  // next free number for 2027 is). The year-prefix part updates instantly on
  // the client so the office sees the change the moment they click the date;
  // the exact sequence number is filled in once the backend responds.
  useEffect(() => {
    if (!departureDate) return;
    const selectedYearPrefix = String(new Date(departureDate + "T00:00:00").getFullYear() % 1000).padStart(3, "0");
    const currentYearPrefix = bookingNumberPreview.slice(0, 3);
    if (selectedYearPrefix === currentYearPrefix) return;

    setBookingNumberLoading(true);
    let cancelled = false;

    async function run() {
      // One retry on transient failure (e.g. a dropped request) before giving
      // up — we never want to fall back to a bare "027QT" with no sequence
      // digits, since that's not a real, usable booking number.
      let nextNumber = await fetchNextBookingNumber(departureDate);
      if (!nextNumber || !nextNumber.startsWith(selectedYearPrefix)) {
        nextNumber = await fetchNextBookingNumber(departureDate);
      }
      if (cancelled) return;
      if (nextNumber && nextNumber.startsWith(selectedYearPrefix)) {
        setBookingNumberPreview(nextNumber);
        setBookingNumberLoading(false);
      } else {
        // Still couldn't get a real number for the new year — keep the
        // spinner showing (better than displaying an incomplete/wrong
        // value) rather than resolving to a broken placeholder.
        console.error("Could not resolve booking number for", departureDate);
      }
    }
    run();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureDate]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === agentId) ?? null,
    [agents, agentId],
  );

  // Pax size auto-fills from the itinerary's group size on load (see the
  // load() effect above), but the office can adjust it here — either down
  // (e.g. fewer travellers actually confirmed than the itinerary was
  // originally quoted for) or UP past the itinerary's original group size
  // (e.g. more travellers joined after the itinerary was quoted). Resizing
  // preserves already-entered pax details for anyone still within the new
  // size, per resizePaxList's own contract.
  //
  // Whatever direction it moves, the Cost Breakdown below always reprices
  // for this exact headcount — PricingSheet's `forcePax` prop rebuilds a
  // single tiered GIT/FIT column for `paxSize` pax, re-deriving the FIT/GIT
  // tier from that new size, instead of showing the itinerary's original
  // multi-column quote sheet.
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

  // Read-only "Room" label shown on each pax's card in PaxDetailsForm,
  // derived live from the Room Sharing section below.
  const roomLabelForPax = useMemo(() => buildRoomLabelLookup(paxList, rooms), [paxList, rooms]);

  // The itinerary's airline items — each pax card lists them so the office can tick which flights that pax is on.
  const itineraryFlights = useMemo(() => collectItineraryFlights(itinerary?.days), [itinerary]);

  // ── Effective itinerary for pricing ─────────────────────────────────────
  // Costing is now always computed for the booking's actual Pax Size, not
  // the itinerary's original design capacity — PricingSheet's `forcePax`
  // prop (and buildCostingLinesFromPricing's matching `forcePax` argument)
  // renders a single tiered GIT/FIT column for exactly `paxSize` pax,
  // instead of the itinerary's full 1..groupSize quote-sheet grid. This
  // replaces the old "only bump groupSize up, never down" hack below, which
  // left the Cost Breakdown showing the wrong per-pax tier (and the wrong
  // number of columns) whenever Pax Size was lower than — or simply
  // different from — the itinerary's original group size.
  const pricingTierChanged =
    !!itinerary && (paxSize > 6) !== ((itinerary.groupSize ?? 1) > 6);

  const canSubmit = useMemo(() => {
    return !!departureDate && !!returnDate;
  }, [departureDate, returnDate]);

  async function handleSubmit() {
    if (!canSubmit || !itinerary) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Build the costing breakdown from the exact same numbers the office
      // just reviewed on the quote sheet above (same buildPricing() call),
      // for the actual headcount this booking is being created for —
      // whatever the office set Pax Size to above, not necessarily the
      // itinerary's original group size.
      const perPersonLines = buildCostingLinesFromPricing(itinerary, nprPerUsd, agentNames, 0, itinerary.currency ?? "USD", vatRate, paxSize);
      // buildCostingLinesFromPricing returns each category's per-person,
      // pre-markup rate for this pax-size column (quantity 1) — the same
      // number the sheet's "Total" row shows. That is NOT what the group is
      // actually being charged: the sheet's own "Trip Total (All Pax)" row
      // applies markup on top and multiplies by the group's pax count.
      // Scale here so the booking's stored costing/totalAmount matches that
      // figure instead of silently under-billing every multi-pax or
      // marked-up booking (previously: line items would foot to a lone
      // traveller's bare rate, e.g. showing $515 on the invoice when the
      // quote sheet's actual Trip Total was $606).
      const costingLines = scaleCostingLinesToGroupTotal(perPersonLines, itinerary, paxSize);
      const costingCurrency = itinerary.currency ?? "USD";
      const totalsByCurrency = costingLines.reduce<Record<string, number>>((acc, l) => {
        acc[l.currency] = (acc[l.currency] ?? 0) + l.total;
        return acc;
      }, {});

      // Stamp each pax's roomTypeId/roomTypeName from whichever room they're
      // connected to in `rooms` (a pax can only be in one room at a time —
      // see the "taken elsewhere" chip state in RoomAssignmentSection).
      // This keeps older views that read the room straight off a pax record
      // (e.g. the booking detail page) showing the right shared room.
      const paxDetailsWithRooms = pruneAssignedFlights(paxList, itineraryFlights).map((pax) => {
        const room = rooms.find((r) => r.paxIds.includes(pax.id));
        return {
          ...pax,
          roomTypeId: room?.roomTypeId ?? null,
          roomTypeName: room?.roomTypeName ?? null,
        };
      });

      const booking = await bookingApi.createFromItinerary({
        // Always send the real source package ids — never `itinerary.id`,
        // which for a combined (2+ package) booking is a synthetic id on a
        // client-only object built by combineItinerariesForBooking and
        // doesn't exist as a row on the backend. A single-package booking
        // still works the same as before since sourceIds is just [id].
        itineraryIds: sourceIds,
        // Auto-detected handover-day flags (see the state comment above) —
        // sent through so the saved itinerarySnapshot matches the combined
        // preview shown on this page instead of reverting to plain day
        // concatenation.
        overlapWithPrevious,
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

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={28} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading itinerary…</p>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error || !itinerary) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#EF4444", fontSize: 14, marginBottom: 8 }}>{error ?? "Itinerary not found."}</p>
        <button onClick={() => router.back()} style={{ color: "#1D4ED8", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  // A booking can only be created from an itinerary that's been reviewed
  // and "Verified & Locked" by an HOD. The itinerary picker (bookings/new
  // page) already filters these out, but this itinerary could still be
  // opened directly by URL (bookmarked, shared, an older link, etc.), so
  // block it here too — the backend also rejects the actual create call
  // (see BookingsService#createFromItinerary) as the authoritative guard.
  if (!itinerary.isLocked) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 420 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: "#FFFBEB", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <Lock size={20} color="#B45309" />
        </div>
        <p style={{ color: "#0F172A", fontSize: 15, fontWeight: 700, marginBottom: 6 }}>Itinerary not yet verified &amp; locked</p>
        <p style={{ color: "#64748B", fontSize: 13, marginBottom: 16 }}>
          "{itinerary.title}" still needs to be reviewed and Verified &amp; Locked by an admin, sales manager or super admin before a booking can be created from it.
        </p>
        {/* itinerary.id is a comma-joined synthetic id for a combined (2+
            package) booking — not a real itinerary to link to — so this
            always points at the actual package that still needs locking
            (the first one found unlocked among the real source itineraries). */}
        <Link
          href={`/itinerary/plan/${(sourceItineraries.find((s) => !s.isLocked) ?? sourceItineraries[0])?.id ?? sourceIds[0]}`}
          style={{ color: "#1D4ED8", fontWeight: 600, fontSize: 13, textDecoration: "none" }}
        >
          ← Back to itinerary
        </Link>
      </div>
    </div>
  );

  return (
    <Can
      permission="bookings.create"
      fallback={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
          <AccessDeniedFallback mode="inline" action="create a booking" />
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
            onClick={() => router.back()}
            style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>New Booking — {itinerary.title}</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>
              {itinerary.numberOfDays} days · {paxSize} PAX · {itinerary.destination ?? "—"}
              {isCombined && (
                <span style={{ marginLeft: 8, fontWeight: 700, color: "#1D4ED8" }}>
                  · Combined from {packages.length} packages
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, background: "#F0FDF4", color: "#15803D", border: "1px solid #DCFCE7", padding: "6px 12px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
            <span style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 9, opacity: 0.75 }}>Booking Ref Number</span>
            {bookingNumberLoading ? <Loader2 size={12} className="animate-spin" /> : bookingNumberPreview}
          </div>
          <button
            onClick={() => window.print()}
            style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <Printer size={14} /> Print / PDF
          </button>
          {createdBooking ? (
            <>
              <Link href={`/bookings/new/${createdBooking.id}/edit-pdf`}>
                <button
                  style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
                >
                  <Pencil size={14} /> Edit PDF
                </button>
              </Link>
              <button
                onClick={() => router.push(`/bookings/${createdBooking.id}`)}
                style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
              >
                <CheckCircle2 size={14} /> View Booking
              </button>
            </>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              style={{ background: canSubmit ? "#16A34A" : "#CBD5E1", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: canSubmit ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
            >
              {submitting ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <CheckCircle2 size={14} />}
              {submitting ? "Creating…" : "Create Booking"}
            </button>
          )}
        </div>
      </div>

      {submitError && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
          {submitError}
        </div>
      )}

      {createdBooking && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#F0FDF4", border: "1px solid #DCFCE7", color: "#15803D", borderRadius: 10, padding: "10px 14px", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <CheckCircle2 size={14} />
          Booking {createdBooking.bookingNumber} created — edit its PDF or open the booking above.
        </div>
      )}

      {/* ── BODY ─────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: "auto", margin: "0 auto", padding: "20px 24px 0" }}>

        {/* Top row: Booking Details + Travel Dates (left) and Itinerary Days +
            Pax Details (right). Both columns share the same fixed height and
            scroll their own content internally. Neither sets
            overscrollBehavior: "contain", so once the user scrolls to the
            bottom of a column's inner content, the scroll gesture naturally
            chains to the page and carries them down into Cost Breakdown. */}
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
                        title="Auto-filled from the itinerary's group size — editable, including above the original size"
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
                      {bookingNumberLoading ? <Loader2 size={13} className="animate-spin" color="#94A3B8" /> : bookingNumberPreview}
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
                subtitle={`${paxSize} form${paxSize === 1 ? "" : "s"} · auto-filled from the itinerary's pax size, adjustable above`}
              />
              <PaxDetailsForm paxList={paxList} onChange={setPaxList} roomLabelForPax={roomLabelForPax} itineraryFlights={itineraryFlights} />
            </div>

            <div style={cardStyle}>
              <StepLabel
                icon={BedDouble}
                title="Room Sharing"
                subtitle="Connect pax to share a room — most room types (Twin, Double, Triple…) are meant to hold more than one pax"
              />
              <RoomAssignmentSection paxList={paxList} roomTypes={roomTypes} rooms={rooms} onChange={setRooms} />
            </div>

            <div style={cardStyle}>
              <StepLabel
                icon={ClipboardList}
                title="Itinerary Days"
                subtitle={departureDate ? "Day 1 = departure date · last day = return date" : "Select a departure date to see day-by-day dates"}
              />
              <BookingDayAccordion days={itinerary.days ?? []} departureDate={departureDate} returnDate={returnDate} />
            </div>
          </div>
        </div>

        {/* Cost Breakdown: full width, below both columns. The sheet inside is
            wider than the card on itineraries with many pax columns, so this
            card scrolls its own content horizontally instead of letting the
            table push the page layout sideways. */}
        <div style={{ ...cardStyle, minWidth: 0, overflowX: "auto", marginTop: 20 }}>
          <StepLabel
            icon={ReceiptText}
            title="Cost Breakdown"
            subtitle={
              pricingTierChanged
                ? `Repriced as ${paxSize > 6 ? "GIT" : "FIT"} for ${paxSize} pax`
                : `Priced for ${paxSize} pax (this booking's size)`
            }
          />
          <PricingSheet itinerary={itinerary} nprPerUsd={nprPerUsd} agentNames={agentNames} readOnly forcePax={paxSize} />
        </div>
      </div>

      <div style={{ height: 24 }} />
    </div>
    </Can>
  );
}