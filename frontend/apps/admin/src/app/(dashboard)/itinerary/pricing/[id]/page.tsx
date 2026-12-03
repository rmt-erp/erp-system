"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer, Loader2, ClipboardCheck, Lock } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import { inventoryApi } from "@/lib/api/vendorApi";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { PricingSheet, LineItem } from "../../components/PricingSheet";
import { TourLeaderHotelLine, TourLeaderItemLine, materializeDaysPricing } from "../../components/ResolvePricing";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

export default function PricingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [itinerary, setItinerary] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  // Live "guide transport" flag per guide service (Services → Guide / Staff).
  // Read from the service itself rather than the rate snapshot stored on each
  // guide selection, so a guide added BEFORE the toggle was switched on is
  // still editable here.
  const [guideTransportById, setGuideTransportById] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const canEdit = usePermission("itinerary.edit");
  // Same "HOD" permission that gates verifying & unlocking on the plan page
  // (see itinerary/plan/[id]/page.tsx) — once verified & locked, only these
  // roles may still edit costing here; everyone else (Sales/Travel
  // Consultant included) gets the read-only sheet.
  const canUnlock = usePermission("itinerary.unlock");

  useEffect(() => {
    async function load() {
      try {
        const [res, usdRate, allAgents] = await Promise.all([
          apiClient.get<any>(`/itineraries/${id}`),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
        ]);
        const itData = res.data;
        setItinerary(itData);
        setNprPerUsd(usdRate ?? 135);
        const selectedIds: string[] = itData?.selectedAgentIds ?? [];
        const names = (allAgents as any[])
          .filter((a: any) => selectedIds.includes(a.id))
          .map((a: any) => a.name);
        setAgentNames(names);

        // Best-effort: any failure just leaves that guide on its stored snapshot.
        const guideServiceIds = Array.from(new Set<string>(
          (itData?.days ?? [])
            .flatMap((d: any) => d?.guideSelections ?? [])
            .map((g: any) => g?.serviceId)
            .filter(Boolean),
        ));
        if (guideServiceIds.length > 0) {
          const entries = await Promise.all(
            guideServiceIds.map(async (sid): Promise<[string, boolean] | null> => {
              try {
                const r = await apiClient.get<any>(`/services/${sid}`);
                const rates: any[] = r.data?.guideStaffRates ?? [];
                return [sid, rates.some((x) => !!x?.isGuideTransport)];
              } catch {
                return null;
              }
            }),
          );
          const map: Record<string, boolean> = {};
          for (const e of entries) if (e) map[e[0]] = e[1];
          setGuideTransportById(map);
        }
      } catch (e: any) {
        setError(e?.message ?? "Failed to load");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  // Persist a zero override for a specific guide cell.
  // For merged rows (_sources set), applies the override to ALL underlying
  // day entries so the zeroed column stays consistent across the merged row.
  const handleDeleteGuideCell = useCallback(async (item: LineItem, paxIdx: number) => {
    if (!itinerary) return;

    // Collect all day/sel pairs to zero out
    const targets: Array<{ _dayIndex: number; _selIndex: number }> =
      item._sources ??
      (item._dayIndex !== undefined && item._selIndex !== undefined
        ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
        : []);

    if (targets.length === 0) return;

    // Deep-clone days to avoid mutating state directly
    const newDays = JSON.parse(JSON.stringify(itinerary.days));

    for (const { _dayIndex, _selIndex } of targets) {
      const guide = newDays[_dayIndex]?.guideSelections?.[_selIndex];
      if (!guide) continue;
      // _pricingOverrides is parallel to paxList: index = paxIdx, value = override (0 = zero out)
      if (!Array.isArray(guide._pricingOverrides)) {
        guide._pricingOverrides = [];
      }
      guide._pricingOverrides[paxIdx] = 0;
    }

    // Materialize before persisting — same reasoning as the plan editor's
    // saveNow (see ResolvePricing#materializeDaysPricing): this page can
    // save `days` on its own, bypassing that step, which would otherwise
    // leave totalPrice/sellingPrice/etc. at whatever was last written
    // (often 0) instead of reflecting the override just applied here.
    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save pricing override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Guide TRANSPORT rows only (flagged in Services → Guide / Staff): set — or,
  // with `null`, clear — the manual price of one pax column. Same
  // `_pricingOverrides` mechanism as handleDeleteGuideCell (which writes 0),
  // so the sheet, the land-package PDF and the backend all already honour it.
  // For a row merged across several days the typed value is the row's TOTAL,
  // so it's split across the underlying day entries (last one takes the
  // rounding remainder) and the merged row still shows exactly what was typed.
  const handleSetGuideCellPrice = useCallback(async (item: LineItem, paxIdx: number, value: number | null) => {
    if (!itinerary) return;

    const targets: Array<{ _dayIndex: number; _selIndex: number }> =
      item._sources ??
      (item._dayIndex !== undefined && item._selIndex !== undefined
        ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
        : []);
    if (targets.length === 0) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));

    let allocated = 0;
    targets.forEach(({ _dayIndex, _selIndex }, ti) => {
      const guide = newDays[_dayIndex]?.guideSelections?.[_selIndex];
      if (!guide) return;
      if (!Array.isArray(guide._pricingOverrides)) guide._pricingOverrides = [];
      if (value === null) {
        guide._pricingOverrides[paxIdx] = null;
        return;
      }
      const isLast = ti === targets.length - 1;
      const share = isLast
        ? Math.round((value - allocated) * 100) / 100
        : Math.round((value / targets.length) * 100) / 100;
      allocated += share;
      guide._pricingOverrides[paxIdx] = share;
    });

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save guide transport price", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Local Transport group rows (Transportation section): set — or, with
  // `null`, clear — the manual price of one pax column. Exactly the same
  // `_pricingOverrides` mechanism as handleSetGuideCellPrice, but stored on the
  // transport selection. For a row merged across several days the typed value
  // is the row's TOTAL, split across the underlying day entries (last one takes
  // the rounding remainder) so the merged row shows exactly what was typed.
  const handleSetTransportCellPrice = useCallback(async (item: LineItem, paxIdx: number, value: number | null) => {
    if (!itinerary) return;

    const targets: Array<{ _dayIndex: number; _selIndex: number }> =
      item._sources ??
      (item._dayIndex !== undefined && item._selIndex !== undefined
        ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
        : []);
    if (targets.length === 0) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));

    let allocated = 0;
    targets.forEach(({ _dayIndex, _selIndex }, ti) => {
      const transport = newDays[_dayIndex]?.transportSelections?.[_selIndex];
      if (!transport) return;
      if (!Array.isArray(transport._pricingOverrides)) transport._pricingOverrides = [];
      if (value === null) {
        transport._pricingOverrides[paxIdx] = null;
        return;
      }
      const isLast = ti === targets.length - 1;
      const share = isLast
        ? Math.round((value - allocated) * 100) / 100
        : Math.round((value / targets.length) * 100) / 100;
      allocated += share;
      transport._pricingOverrides[paxIdx] = share;
    });

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save local transport price", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Partner Inbound rows: set — or, with `null`, clear — the final per-person
  // price of one pax column. Stored as `_pricingOverrides` (parallel to the pax
  // columns) on the Partner Inbound selection in `activitySupplierSelections`;
  // the shared costPerPax() / buildPartnerInboundPricing() honour it, so the
  // sheet, totals, booking costing and the land-package PDF all agree. Partner
  // Inbound rows are never merged, so each row maps to exactly one selection.
  // The sheet only offers this edit to Super Admin.
  const handleSetPartnerInboundCellPrice = useCallback(async (item: LineItem, paxIdx: number, value: number | null) => {
    if (!itinerary) return;
    if (item._dayIndex === undefined || item._selIndex === undefined) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const sel = newDays[item._dayIndex]?.activitySupplierSelections?.[item._selIndex];
    if (!sel || sel._isPartnerInbound !== true) return;
    if (!Array.isArray(sel._pricingOverrides)) sel._pricingOverrides = [];
    sel._pricingOverrides[paxIdx] = value === null ? null : Math.round(value * 100) / 100;
    // Drop the array entirely once no column is overridden any more.
    if (sel._pricingOverrides.every((o: number | null | undefined) => o === null || o === undefined)) {
      delete sel._pricingOverrides;
    }

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save partner inbound price", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Remove a guide TRANSPORT row from the itinerary (Super Admin only — the
  // sheet only offers the button to them). For a merged multi-day row this
  // removes every underlying day entry. Indexes are spliced highest-first per
  // day so earlier removals don't shift the ones still to do.
  const handleRemoveGuide = useCallback(async (item: LineItem) => {
    if (!itinerary) return;

    const targets: Array<{ _dayIndex: number; _selIndex: number }> =
      item._sources ??
      (item._dayIndex !== undefined && item._selIndex !== undefined
        ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
        : []);
    if (targets.length === 0) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    [...targets]
      .sort((a, b) => b._dayIndex - a._dayIndex || b._selIndex - a._selIndex)
      .forEach(({ _dayIndex, _selIndex }) => {
        const selections = newDays[_dayIndex]?.guideSelections;
        if (Array.isArray(selections) && selections[_selIndex]) selections.splice(_selIndex, 1);
      });

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to remove guide transport", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Persist a zero override for a specific Flights (domestic ticket) cell —
  // same mechanism as handleDeleteGuideCell, stored on the airline selection.
  // Domestic tickets are never merged into one row, so a Flights row maps to
  // exactly one day/selection pair.
  const handleDeleteAirlineCell = useCallback(async (item: LineItem, paxIdx: number) => {
    if (!itinerary) return;
    if (item._dayIndex === undefined || item._selIndex === undefined) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const airline = newDays[item._dayIndex]?.airlineSelections?.[item._selIndex];
    if (!airline) return;
    if (!Array.isArray(airline._pricingOverrides)) airline._pricingOverrides = [];
    airline._pricingOverrides[paxIdx] = 0;

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save flight cost override", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Remove ONE flight ticket from the itinerary (Super Admin / Admin only —
  // the sheet only offers the button to them). Tickets are one row each and
  // never merged, so _dayIndex/_selIndex point at exactly that ticket.
  const handleRemoveAirline = useCallback(async (item: LineItem) => {
    if (!itinerary) return;
    if (item._dayIndex === undefined || item._selIndex === undefined) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const selections = newDays[item._dayIndex]?.airlineSelections;
    if (!Array.isArray(selections) || !selections[item._selIndex]) return;
    selections.splice(item._selIndex, 1);

    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to remove flight", e);
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Zero out or remove a Tour Leader costing row.
  // "zero"   -> sets the underlying selection's `_tourLeaderZeroed` flag so the
  //             row still shows but its value is forced to $0.
  // "remove" -> sets `_tourLeaderExcluded` so the row is dropped from the
  //             Tour Leader breakdown entirely (not recomputed back).
  const handleDeleteTourLeaderLine = useCallback(async (
    kind: "hotel" | "item",
    line: TourLeaderHotelLine | TourLeaderItemLine,
    mode: "zero" | "remove",
  ) => {
    if (!itinerary) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const day = newDays[line._dayIndex];
    if (!day) return;

    let target: any;
    if (kind === "hotel") {
      target = day.hotelSelections?.[(line as TourLeaderHotelLine)._selIndex];
    } else {
      const itemLine = line as TourLeaderItemLine;
      const arrayKey =
        itemLine._selectionType === "permit" ? "permitSelections" :
        itemLine._selectionType === "airline" ? "airlineSelections" :
        "activitySupplierSelections";
      target = day[arrayKey]?.[itemLine._selIndex];
    }
    if (!target) return;

    if (mode === "zero") {
      target._tourLeaderZeroed = true;
    } else {
      target._tourLeaderExcluded = true;
    }

    // Materialize before persisting — see handleDeleteGuideCell above.
    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save tour leader override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Zero out a single pax-column's value for one Tour Leader costing line.
  // Unlike handleDeleteTourLeaderLine's "remove" mode (which drops the row
  // from every column), this only affects the one column the person clicked —
  // every other column keeps computing its share of the line normally.
  const handleDeleteTourLeaderCell = useCallback(async (
    kind: "hotel" | "item",
    line: TourLeaderHotelLine | TourLeaderItemLine,
    paxIdx: number,
  ) => {
    if (!itinerary) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const day = newDays[line._dayIndex];
    if (!day) return;

    let target: any;
    if (kind === "hotel") {
      target = day.hotelSelections?.[(line as TourLeaderHotelLine)._selIndex];
    } else {
      const itemLine = line as TourLeaderItemLine;
      const arrayKey =
        itemLine._selectionType === "permit" ? "permitSelections" :
        itemLine._selectionType === "airline" ? "airlineSelections" :
        "activitySupplierSelections";
      target = day[arrayKey]?.[itemLine._selIndex];
    }
    if (!target) return;

    // _tourLeaderColumnOverrides is parallel to paxList: index = paxIdx, value = override (0 = zero out that column only)
    if (!Array.isArray(target._tourLeaderColumnOverrides)) {
      target._tourLeaderColumnOverrides = [];
    }
    target._tourLeaderColumnOverrides[paxIdx] = 0;

    // Materialize before persisting — see handleDeleteGuideCell above.
    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save tour leader column override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Set (or clear) the manual "Nepalese Tour Leader" room price for one
  // hotel/day — see TourLeaderPriceOverridePopover in PricingSheet.tsx and
  // ResolvePricing.ts's computeTourLeaderHotelCosting. Passing `null` clears
  // the override and reverts that hotel back to the auto room-price
  // calculation.
  const handleSetTourLeaderRoomPrice = useCallback(async (
    line: TourLeaderHotelLine,
    value: number | null,
  ) => {
    if (!itinerary) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const day = newDays[line._dayIndex];
    const target = day?.hotelSelections?.[line._selIndex];
    if (!target) return;

    if (value == null) {
      delete target._tourLeaderManualRoomPrice;
    } else {
      target._tourLeaderManualRoomPrice = value;
    }

    // Materialize before persisting — see handleDeleteGuideCell above.
    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save tour leader room price override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  // Set (or clear) a custom per-tour-leader price for one Tour Leader
  // Permit / Airline / Activity Supplier row — see
  // TourLeaderPriceOverridePopover (variant "item") in PricingSheet.tsx and
  // ResolvePricing.ts's computeTourLeaderItemsCosting. Passing `null` clears
  // the override and reverts the row to its auto-assigned price.
  const handleSetTourLeaderItemPrice = useCallback(async (
    line: TourLeaderItemLine,
    value: number | null,
  ) => {
    if (!itinerary) return;

    const newDays = JSON.parse(JSON.stringify(itinerary.days));
    const day = newDays[line._dayIndex];
    const arrayKey =
      line._selectionType === "permit" ? "permitSelections" :
      line._selectionType === "airline" ? "airlineSelections" :
      "activitySupplierSelections";
    const target = day?.[arrayKey]?.[line._selIndex];
    if (!target) return;

    if (value == null) {
      delete target._tourLeaderManualUnitPrice;
    } else {
      target._tourLeaderManualUnitPrice = value;
      // A custom price replaces a previously "zeroed" row too.
      delete target._tourLeaderZeroed;
    }

    // Materialize before persisting — see handleDeleteGuideCell above.
    const materializedDays = materializeDaysPricing(newDays, itinerary.groupSize, nprPerUsd, agentNames);

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: materializedDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: materializedDays });
    } catch (e) {
      console.error("Failed to save tour leader item price override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary, nprPerUsd, agentNames]);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", background: "#E8E8E8" }}>
      <div style={{ textAlign: "center" }}>
        <Loader2 size={28} color="#1F4E79" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#555", fontSize: 13, marginTop: 10, fontFamily: "Calibri, sans-serif" }}>Loading pricing…</p>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error || !itinerary) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#EF4444", fontSize: 14 }}>{error ?? "Itinerary not found."}</p>
        <button onClick={() => router.back()} style={{ color: "#1F4E79", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer", marginTop: 8 }}>← Back</button>
      </div>
    </div>
  );

  const groupSize = itinerary.groupSize ?? 1;

  return (
    <Can
      permission="itinerary.view"
      fallback={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
          <AccessDeniedFallback mode="inline" action="view this pricing sheet" />
        </div>
      }
    >
    <>
      <style>{`
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @media print{.no-print{display:none!important}body{background:#fff!important}}
        body{margin:0}
        ::-webkit-scrollbar{height:7px;width:7px}
        ::-webkit-scrollbar-track{background:#eee}
        ::-webkit-scrollbar-thumb{background:#aaa;border-radius:4px}
      `}</style>

      <div style={{ minHeight: "100vh", background: "#E0E0E0", fontFamily: "Calibri, Arial, sans-serif" }}>

        {/* ── TOP BAR ──────────────────────────────────────────────────── */}
        <div className="no-print" style={{
          background: "#1F4E79", color: "#fff", padding: "10px 20px",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          position: "sticky", top: 0, zIndex: 50,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <button
              onClick={() => router.back()}
              style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", borderRadius: 6, padding: "5px 11px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
            >
              <ArrowLeft size={14} /> Back
            </button>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                {itinerary.title}
                {itinerary.isLocked && (
                  <span
                    title={itinerary.lockedByName ? `Verified by ${itinerary.lockedByName}` : "Verified & Locked"}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(255,255,255,0.15)", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 700 }}
                  >
                    <Lock size={10} /> Verified &amp; Locked
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, opacity: 0.75 }}>
                {itinerary.numberOfDays} days · {itinerary.groupSize} PAX · {(groupSize > 6 ? "GIT" : "FIT")} · Per-Person Pricing
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {saving && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, opacity: 0.8 }}>
                <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
                Saving…
              </div>
            )}
            {/* Same "Verified & Locked" gate as the plan page — a booking
                must never be started from an itinerary that hasn't been
                signed off by an HOD yet. Disabled (not hidden) with a
                tooltip so it's clear why; BookingsService#createFromItinerary
                also rejects the create call server-side. */}
            <Can permission="bookings.create">
              <button
                onClick={() => itinerary.isLocked && router.push(`/bookings/new/${itinerary.id}`)}
                disabled={!itinerary.isLocked}
                title={itinerary.isLocked ? undefined : "Ask an admin, sales manager or super admin to Verify & Lock this itinerary before proceeding to booking"}
                style={{
                  background: itinerary.isLocked ? "#92D050" : "rgba(255,255,255,0.12)",
                  border: itinerary.isLocked ? "1px solid #5BA03A" : "1px solid rgba(255,255,255,0.25)",
                  color: itinerary.isLocked ? "#1A3300" : "rgba(255,255,255,0.55)",
                  borderRadius: 6, padding: "6px 14px",
                  cursor: itinerary.isLocked ? "pointer" : "not-allowed",
                  display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700,
                }}
              >
                {itinerary.isLocked ? <ClipboardCheck size={14} /> : <Lock size={12} />}
                {itinerary.isLocked ? "Proceed to Booking" : "Verify & Lock to Book"}
              </button>
            </Can>
            <button
              onClick={() => window.print()}
              style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", borderRadius: 6, padding: "6px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
            >
              <Printer size={14} /> Print / PDF
            </button>
          </div>
        </div>

        {/* ── SHEET (exact pricing sheet — shared component) ─────────────── */}
        {/* readOnly disables the zero/remove affordances for anyone without
            itinerary.edit, and — once verified & locked — for anyone
            without itinerary.unlock too (Sales/Travel Consultant can view
            and print, but not touch costing on a locked itinerary). */}
        <PricingSheet
          itinerary={itinerary}
          nprPerUsd={nprPerUsd}
          agentNames={agentNames}
          readOnly={!canEdit || (!!itinerary.isLocked && !canUnlock)}
          onDeleteGuideCell={handleDeleteGuideCell}
          onSetGuideCellPrice={handleSetGuideCellPrice}
          onSetTransportCellPrice={handleSetTransportCellPrice}
          onSetPartnerInboundCellPrice={handleSetPartnerInboundCellPrice}
          onRemoveGuide={handleRemoveGuide}
          guideTransportById={guideTransportById}
          onDeleteAirlineCell={handleDeleteAirlineCell}
          onRemoveAirline={handleRemoveAirline}
          onDeleteTourLeaderLine={handleDeleteTourLeaderLine}
          onDeleteTourLeaderCell={handleDeleteTourLeaderCell}
          onSetTourLeaderRoomPrice={handleSetTourLeaderRoomPrice}
          onSetTourLeaderItemPrice={handleSetTourLeaderItemPrice}
        />
      </div>
    </>
    </Can>
  );
}