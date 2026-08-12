"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer, Loader2, ClipboardCheck } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import { inventoryApi } from "@/lib/api/vendorApi";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { PricingSheet, LineItem } from "../../components/PricingSheet";
import { TourLeaderHotelLine, TourLeaderItemLine } from "../../components/ResolvePricing";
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
  const [saving, setSaving] = useState(false);
  const canEdit = usePermission("itinerary.edit");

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

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: newDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: newDays });
    } catch (e) {
      console.error("Failed to save pricing override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary]);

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

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: newDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: newDays });
    } catch (e) {
      console.error("Failed to save tour leader override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary]);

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

    // Optimistic update
    setItinerary((prev: any) => ({ ...prev, days: newDays }));

    // Persist to backend
    setSaving(true);
    try {
      await itineraryApi.savePlan(id, { days: newDays });
    } catch (e) {
      console.error("Failed to save tour leader column override", e);
      // Revert on failure
      setItinerary((prev: any) => ({ ...prev, days: itinerary.days }));
    } finally {
      setSaving(false);
    }
  }, [id, itinerary]);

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
              <div style={{ fontSize: 15, fontWeight: 700 }}>{itinerary.title}</div>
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
            <Can permission="bookings.create">
              <button
                onClick={() => router.push(`/bookings/new/${itinerary.id}`)}
                style={{ background: "#92D050", border: "1px solid #5BA03A", color: "#1A3300", borderRadius: 6, padding: "6px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
              >
                <ClipboardCheck size={14} /> Proceed to Booking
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
            itinerary.edit — they can still view and print the sheet. */}
        <PricingSheet
          itinerary={itinerary}
          nprPerUsd={nprPerUsd}
          agentNames={agentNames}
          readOnly={!canEdit}
          onDeleteGuideCell={handleDeleteGuideCell}
          onDeleteTourLeaderLine={handleDeleteTourLeaderLine}
          onDeleteTourLeaderCell={handleDeleteTourLeaderCell}
        />
      </div>
    </>
    </Can>
  );
}