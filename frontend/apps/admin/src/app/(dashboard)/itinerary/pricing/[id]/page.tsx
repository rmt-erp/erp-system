"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer, Loader2 } from "lucide-react";
import { costPerPax, buildHotelPricing, computeSingleSupplement, computeTourLeaderHotelCosting, computeTourLeaderItemsCosting, GitFitType, SelectionPricing, TourLeaderHotelLine, TourLeaderItemLine } from "../../components/ResolvePricing";
import { apiClient } from "@/lib/api/client";
import { inventoryApi } from "@/lib/api/vendorApi";
import { itineraryApi } from "@/lib/api/itineraryApi";

const LABEL_W = 280;
const CELL_W  = 70;
const ROW_H   = 21;

interface LineItem {
  label: string;
  costs: number[];
  // tracks which guide selection in which day this item came from
  _dayIndex?: number;
  _selIndex?: number;
  // for merged guide rows: all contributing day/sel pairs
  _sources?: Array<{ _dayIndex: number; _selIndex: number }>;
}

interface PricingData {
  transport:  LineItem[];
  hotels:     LineItem[];
  guides:     LineItem[];
  permits:    LineItem[];
  airlines:   LineItem[];
  activities: LineItem[];
  activitySuppliers: LineItem[];
  paxList:    number[];
}

function consolidateItems(items: LineItem[]): LineItem[] {
  const map = new Map<string, { costs: number[]; count: number; _dayIndex?: number; _selIndex?: number }>();
  for (const item of items) {
    const existing = map.get(item.label);
    if (existing) {
      existing.count += 1;
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
    } else {
      map.set(item.label, { costs: [...item.costs], count: 1, _dayIndex: item._dayIndex, _selIndex: item._selIndex });
    }
  }
  return Array.from(map.entries()).map(([label, { costs, count, _dayIndex, _selIndex }]) => ({
    label: count > 1 ? `${label} × ${count}` : label,
    costs,
    _dayIndex,
    _selIndex,
  }));
}

// Consolidates guide rows by name: same guide across multiple days is merged
// into a single row with summed costs and a "× N (N Days)" suffix.
// All source day/sel pairs are preserved in _sources so zero-overrides
// can be applied to each underlying day entry individually.
function consolidateGuides(items: LineItem[]): LineItem[] {
  const map = new Map<
    string,
    { costs: number[]; sources: Array<{ _dayIndex: number; _selIndex: number }> }
  >();

  for (const item of items) {
    const existing = map.get(item.label);
    if (existing) {
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
      if (item._dayIndex !== undefined && item._selIndex !== undefined) {
        existing.sources.push({ _dayIndex: item._dayIndex, _selIndex: item._selIndex });
      }
    } else {
      map.set(item.label, {
        costs: [...item.costs],
        sources:
          item._dayIndex !== undefined && item._selIndex !== undefined
            ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
            : [],
      });
    }
  }

  return Array.from(map.entries()).map(([label, { costs, sources }]) => {
    const count = sources.length;
    const mergedLabel =
      count > 1 ? `${label} × ${count} (${count} Days)` : label;
    return {
      label: mergedLabel,
      costs,
      // keep first source for single-day backward compat
      _dayIndex: sources[0]?._dayIndex,
      _selIndex: sources[0]?._selIndex,
      // only set _sources when there are multiple entries to merge
      _sources: count > 1 ? sources : undefined,
    };
  });
}

function buildPricing(itinerary: any, nprPerUsd: number, agentNames: string[]): PricingData {
  const groupSize       = itinerary.groupSize ?? 1;
  const gitFitType      = (groupSize > 6 ? "git" : "fit") as GitFitType;
  const selectedAgentIds: string[] = itinerary.selectedAgentIds ?? [];
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : selectedAgentIds;
  // Tour leader(s) always travel with the group — bump the pax considered when
  // auto-selecting which vehicle fits everyone (does NOT change per-pax division
  // or add extra columns to the sheet — see transportCostPerPax for details).
  const tourLeaderCount: number = itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0;

  const days: any[] = itinerary.days ?? [];
  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);

  const transport:  LineItem[] = [];
  const hotels:     LineItem[] = [];
  const guides:     LineItem[] = [];
  const permits:    LineItem[] = [];
  const airlines:   LineItem[] = [];
  const activities: LineItem[] = [];
  const activitySuppliers: LineItem[] = [];

  days.forEach((day, dayIndex) => {
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId || !t._pricing) continue;
      const pricing = t._pricing as SelectionPricing;
      transport.push({
        label: t.vendorName,
        costs: paxList.map(pax => costPerPax(pricing, t, pax, gitFitType, resolvedAgentNames, tourLeaderCount)),
      });
    }

    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId || !a._pricing) continue;
      const pricing = a._pricing as SelectionPricing;
      airlines.push({
        label: `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ""}`,
        costs: paxList.map(pax => costPerPax(pricing, a, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const pricing: SelectionPricing = buildHotelPricing(
        { ...h, _nprPerUsd: nprPerUsd },
        nprPerUsd,
      );
      let label = h.vendorName;
      if (h._usePackagePricing && Array.isArray(h._assignedPackages) && h._assignedPackages.length > 0) {
        const pkgNames = (h._assignedPackages as Array<{ packageName: string }>)
          .map(p => p.packageName)
          .join(", ");
        label = `${h.vendorName} – ${pkgNames}`;
      }
      hotels.push({
        label,
        costs: paxList.map(pax => costPerPax(pricing, h, pax, gitFitType, resolvedAgentNames)),
      });
    }

    // Collect raw per-day guide entries; consolidateGuides() below will merge
    // same-name guides across days into a single row with summed costs.
    (day.guideSelections ?? []).forEach((g: any, selIndex: number) => {
      if (!g.serviceId || !g._pricing) return;
      const pricing = g._pricing as SelectionPricing;
      const overrides: (number | null)[] = g._pricingOverrides ?? [];
      guides.push({
        label: `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ""}`,
        costs: paxList.map((pax, paxIdx) =>
          overrides[paxIdx] !== undefined && overrides[paxIdx] !== null
            ? (overrides[paxIdx] as number)
            : costPerPax(pricing, g, pax, gitFitType, resolvedAgentNames)
        ),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
      });
    });

    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId || !p._pricing) continue;
      const pricing = p._pricing as SelectionPricing;
      permits.push({
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName,
        costs: paxList.map(pax => costPerPax(pricing, p, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId || !ac._pricing) continue;
      const pricing = ac._pricing as SelectionPricing;
      activities.push({
        label: ac.activityName,
        costs: paxList.map(pax => costPerPax(pricing, ac, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const sup of day.activitySupplierSelections ?? []) {
      if (!sup.vendorId || !sup._pricing) continue;
      const pricing = sup._pricing as SelectionPricing;
      activitySuppliers.push({
        label: sup.activityName ? `${sup.vendorName} – ${sup.activityName}` : sup.vendorName,
        costs: paxList.map(pax => costPerPax(pricing, sup, pax, gitFitType, resolvedAgentNames)),
      });
    }
  });

  return {
    transport:         consolidateItems(transport),
    hotels:            consolidateItems(hotels),
    guides:            consolidateGuides(guides),
    permits:           consolidateItems(permits),
    airlines:          consolidateItems(airlines),
    activities:        consolidateItems(activities),
    activitySuppliers: consolidateItems(activitySuppliers),
    paxList,
  };
}

function sectionTotal(items: LineItem[], paxIdx: number): number {
  return items.reduce((s, item) => s + (item.costs[paxIdx] ?? 0), 0);
}

const STYLE = {
  white:   { bg: "#FFFFFF", text: "#000000", border: "#D0D0D0" },
  alt:     { bg: "#F5F5F5", text: "#000000", border: "#D0D0D0" },
  cyan:    { bg: "#B8E8E8", text: "#003333", border: "#5FB0B0" },
  green:   { bg: "#92D050", text: "#1A3300", border: "#5BA03A" },
  section: { bg: "#D6E4F0", text: "#1F4E79", border: "#9DC3E6" },
  header:  { bg: "#1F4E79", text: "#FFFFFF", border: "#17375E" },
  paxRow:  { bg: "#4472C4", text: "#FFFFFF", border: "#2F5496" },
};

function fmtUSD(val: number): string {
  if (!val || isNaN(val)) return "$0.00";
  return `$${val.toFixed(2)}`;
}

function XCell({
  children, w = CELL_W, h = ROW_H, bg, color, border = "#D0D0D0",
  align = "right", bold = false, fontSize = 11, indent = 0, colSpan,
}: {
  children?: React.ReactNode;
  w?: number; h?: number;
  bg: string; color: string; border?: string;
  align?: "left" | "right" | "center";
  bold?: boolean; fontSize?: number; indent?: number;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      style={{
        width: colSpan ? undefined : w,
        minWidth: colSpan ? undefined : w,
        height: h, minHeight: h,
        padding: `0 5px 0 ${5 + indent}px`,
        border: `1px solid ${border}`,
        background: bg, color,
        fontSize, fontFamily: "Calibri, Arial, sans-serif",
        fontWeight: bold ? 700 : 400,
        textAlign: align,
        whiteSpace: "nowrap", overflow: "hidden",
        verticalAlign: "middle", boxSizing: "border-box",
      }}
    >
      {children}
    </td>
  );
}

function DataRow({
  label, costs, paxList, alt, indent,
  onDeleteCell, hoveredCellIdx, onHoverCell,
}: {
  label: string;
  costs: number[];
  paxList: number[];
  alt?: boolean;
  indent?: boolean;
  onDeleteCell?: (paxIdx: number) => void;
  hoveredCellIdx?: number | null;
  onHoverCell?: (paxIdx: number | null) => void;
}) {
  const s = alt ? STYLE.alt : STYLE.white;

  return (
    <tr>
      <XCell w={LABEL_W} bg={s.bg} color={s.text} border={s.border} align="left" indent={indent ? 16 : 4}>
        {label}
      </XCell>
      {paxList.map((_, i) => (
        <td
          key={i}
          onMouseEnter={() => onHoverCell?.(i)}
          onMouseLeave={() => onHoverCell?.(null)}
          style={{
            width: CELL_W,
            minWidth: CELL_W,
            height: ROW_H,
            minHeight: ROW_H,
            padding: "0 5px",
            border: `1px solid ${s.border}`,
            background: hoveredCellIdx === i && onDeleteCell ? "#FFF0F0" : s.bg,
            color: s.text,
            fontSize: 11,
            fontFamily: "Calibri, Arial, sans-serif",
            textAlign: "right" as const,
            whiteSpace: "nowrap" as const,
            verticalAlign: "middle" as const,
            boxSizing: "border-box" as const,
            position: "relative" as const,
            cursor: onDeleteCell ? "pointer" : "default",
            transition: "background 0.1s",
          }}
        >
          {hoveredCellIdx === i && onDeleteCell ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
              <span style={{ fontSize: 11, color: "#999" }}>{fmtUSD(costs[i] ?? 0)}</span>
              <button
                onClick={() => {
                  onDeleteCell(i);
                  onHoverCell?.(null);
                }}
                title="Set to $0"
                style={{
                  background: "#EF4444",
                  border: "none",
                  borderRadius: 3,
                  color: "#fff",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 16,
                  height: 16,
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                  <path d="M1 1l6 6M7 1L1 7" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </button>
            </div>
          ) : (
            fmtUSD(costs[i] ?? 0)
          )}
        </td>
      ))}
    </tr>
  );
}

function TotalRow({ label, items, paxList }: { label: string; items: LineItem[]; paxList: number[] }) {
  const s = STYLE.cyan;
  return (
    <tr>
      <XCell w={LABEL_W} bg={s.bg} color={s.text} border={s.border} align="left" bold indent={4}>
        {label}
      </XCell>
      {paxList.map((_, i) => (
        <XCell key={i} bg={s.bg} color={s.text} border={s.border} bold>
          {fmtUSD(sectionTotal(items, i))}
        </XCell>
      ))}
    </tr>
  );
}

function SectionHeader({ label, colCount }: { label: string; colCount: number }) {
  return (
    <tr>
      <td
        colSpan={colCount + 1}
        style={{
          height: ROW_H + 2, padding: "0 8px",
          background: STYLE.section.bg, color: STYLE.section.text,
          fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700,
          border: `1px solid ${STYLE.section.border}`,
          verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em",
        }}
      >
        {label}
      </td>
    </tr>
  );
}

export default function PricingPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary]   = useState<any | null>(null);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd]   = useState<number>(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  const [saving, setSaving]         = useState(false);

  // Hover state: [guideItemIndex, paxIdx] or null — lifted here to avoid hook-count issues
  const [hoveredGuideCell, setHoveredGuideCell] = useState<[number, number] | null>(null);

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

  const pricing    = buildPricing(itinerary, nprPerUsd, agentNames);
  const groupSize  = itinerary.groupSize ?? 1;
  const { paxList } = pricing;
  const colCount   = paxList.length;
  const year       = new Date().getFullYear();

  const grandTotals = paxList.map((_, i) =>
    sectionTotal(pricing.transport,         i) +
    sectionTotal(pricing.airlines,          i) +
    sectionTotal(pricing.hotels,            i) +
    sectionTotal(pricing.guides,            i) +
    sectionTotal(pricing.permits,           i) +
    sectionTotal(pricing.activities,        i) +
    sectionTotal(pricing.activitySuppliers, i)
  );

  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : (itinerary.groupSize > 6 ? "git" : "fit");
  const singleSup = computeSingleSupplement(itinerary.days ?? [], nprPerUsd, gitFitType, agentNames);

  // ── Tour Leader hotel costing ───────────────────────────────────────────────
  // Flat cost (not divided per pax) — same hotel the group books each day,
  // priced against the configured tour-leader room capacity tier(s).
  const hasTourLeader: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines: TourLeaderHotelLine[] = hasTourLeader
    ? computeTourLeaderHotelCosting(itinerary.days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames)
    : [];
  const tourLeaderHotelTotal = tourLeaderHotelLines.reduce((sum, l) => sum + l.totalUsd, 0);

  // Tour leader costing for selected Permits / Airline / Activity Suppliers —
  // unit price × number of tour leaders (e.g. permit $100 × 3 leaders = $300).
  const hasTourLeaderCount: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderCount ?? 0) > 0;
  const tourLeaderItemLines: TourLeaderItemLine[] = hasTourLeaderCount
    ? computeTourLeaderItemsCosting(itinerary.days ?? [], itinerary.tourLeaderCount ?? 0, agentNames)
    : [];
  const tourLeaderItemsTotal = tourLeaderItemLines.reduce((sum, l) => sum + l.totalUsd, 0);
  const tourLeaderTotalCost = tourLeaderHotelTotal + tourLeaderItemsTotal;

  const hasTransport         = pricing.transport.length  > 0;
  const hasAirlines          = pricing.airlines.length   > 0;
  const hasHotels            = pricing.hotels.length     > 0;
  const hasGuides            = pricing.guides.length     > 0;
  const hasPermits           = pricing.permits.length    > 0;
  const hasActivities        = pricing.activities.length > 0;
  const hasActivitySuppliers = pricing.activitySuppliers.length > 0;
  const hasAny = hasTransport || hasAirlines || hasHotels || hasGuides || hasPermits || hasActivities || hasActivitySuppliers;

  return (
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
            <button
              onClick={() => window.print()}
              style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", borderRadius: 6, padding: "6px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
            >
              <Printer size={14} /> Print / PDF
            </button>
          </div>
        </div>

        {/* ── SHEET ────────────────────────────────────────────────────── */}
        <div style={{ overflowX: "auto" }}>
          <div style={{ background: "#fff", boxShadow: "0 2px 12px rgba(0,0,0,0.18)", minWidth: "fit-content" }}>

            {/* Title bar */}
            <div style={{ background: STYLE.header.bg, color: STYLE.header.text, padding: "8px 14px", fontSize: 13, fontWeight: 700, letterSpacing: "0.04em" }}>
              {itinerary.title.toUpperCase()} — PRICING QUOTE {year}
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
                <colgroup>
                  <col style={{ width: LABEL_W }} />
                  {paxList.map(p => <col key={p} style={{ width: CELL_W }} />)}
                </colgroup>

                <thead>
                  <tr>
                    <th style={{ width: LABEL_W, height: ROW_H + 4, background: STYLE.header.bg, color: STYLE.header.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.header.border}`, textAlign: "left", padding: "0 8px", verticalAlign: "middle" }}>
                      Description
                    </th>
                    {paxList.map(pax => (
                      <th key={pax} style={{ width: CELL_W, height: ROW_H + 4, background: STYLE.paxRow.bg, color: STYLE.paxRow.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.paxRow.border}`, textAlign: "center", verticalAlign: "middle" }}>
                        {pax}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    <td style={{ height: ROW_H - 2, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, fontWeight: 600, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle" }}>
                      No of Pax
                    </td>
                    {paxList.map(pax => (
                      <td key={pax} style={{ height: ROW_H - 2, background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, fontWeight: 600, border: `1px solid ${STYLE.section.border}`, textAlign: "center", verticalAlign: "middle" }}>
                        {pax}
                      </td>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {!hasAny && (
                    <tr>
                      <td colSpan={colCount + 1} style={{ padding: "24px 16px", textAlign: "center", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 12 }}>
                        No items with pricing data found. Make sure items were added after the pricing fix was deployed.
                      </td>
                    </tr>
                  )}

                  {hasTransport && (
                    <>
                      <SectionHeader label="Transportation" colCount={colCount} />
                      {pricing.transport.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Transportation Charge – Per Person" items={pricing.transport} paxList={paxList} />
                    </>
                  )}

                  {hasAirlines && (
                    <>
                      <SectionHeader label="Flights" colCount={colCount} />
                      {pricing.airlines.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Flight Charge – Per Person" items={pricing.airlines} paxList={paxList} />
                    </>
                  )}

                  {hasHotels && (
                    <>
                      <SectionHeader label="Accommodation" colCount={colCount} />
                      {pricing.hotels.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Accommodation Charge – Per Person" items={pricing.hotels} paxList={paxList} />
                    </>
                  )}

                  {hasGuides && (
                    <>
                      <SectionHeader label="Guide &amp; Staff" colCount={colCount} />
                      {pricing.guides.map((item, i) => (
                        <DataRow
                          key={i}
                          label={item.label}
                          costs={item.costs}
                          paxList={paxList}
                          alt={i % 2 === 1}
                          indent
                          hoveredCellIdx={hoveredGuideCell?.[0] === i ? hoveredGuideCell[1] : null}
                          onHoverCell={(paxIdx) => setHoveredGuideCell(paxIdx === null ? null : [i, paxIdx])}
                          onDeleteCell={(paxIdx) => handleDeleteGuideCell(item, paxIdx)}
                        />
                      ))}
                      <TotalRow label="Total Staff Charge – Per Person" items={pricing.guides} paxList={paxList} />
                    </>
                  )}

                  {hasPermits && (
                    <>
                      <SectionHeader label="Permits &amp; Fees" colCount={colCount} />
                      {pricing.permits.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Permits – Per Person" items={pricing.permits} paxList={paxList} />
                    </>
                  )}

                  {hasActivitySuppliers && (
                    <>
                      <SectionHeader label="Activity Suppliers" colCount={colCount} />
                      {pricing.activitySuppliers.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Activity Suppliers – Per Person" items={pricing.activitySuppliers} paxList={paxList} />
                    </>
                  )}

                  {hasAny && (
                    <tr style={{ height: 5 }}>
                      <td colSpan={colCount + 1} style={{ background: "#EBEBEB", border: "none" }} />
                    </tr>
                  )}

                  {hasAny && (
                    <tr>
                      <td style={{ height: ROW_H, padding: "0 8px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                        Sub Total
                      </td>
                      {paxList.map((_, i) => (
                        <td key={i} style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                          {fmtUSD(grandTotals[i])}
                        </td>
                      ))}
                    </tr>
                  )}

                  {/* ── TOUR LEADER COSTING (Hotel + Permit / Airline / Activity Supplier) ── */}
                  {(hasTourLeader || hasTourLeaderCount) && (tourLeaderHotelLines.length > 0 || tourLeaderItemLines.length > 0) && (
                    <>
                      <tr>
                        <td colSpan={colCount + 1} style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          Tour Leader Costing — {itinerary.tourLeaderCount ?? 0} Leader{(itinerary.tourLeaderCount ?? 0) !== 1 ? "s" : ""} (Flat Cost)
                        </td>
                      </tr>
                      {tourLeaderHotelLines.map((line, i) => (
                        <tr key={`tl-hotel-${i}`}>
                          <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: i % 2 === 1 ? STYLE.alt.bg : STYLE.white.bg, color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                            Day {line.dayNumber} — {line.vendorName}
                          </td>
                          <td style={{ height: ROW_H, padding: "0 5px", background: i % 2 === 1 ? STYLE.alt.bg : STYLE.white.bg, color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                            {fmtUSD(line.totalUsd)}
                          </td>
                          <td colSpan={Math.max(colCount - 1, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", border: "1px solid #D0D0D0", verticalAlign: "middle" }} />
                        </tr>
                      ))}
                      {tourLeaderItemLines.map((line, i) => (
                        <tr key={`tl-item-${i}`}>
                          <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: (tourLeaderHotelLines.length + i) % 2 === 1 ? STYLE.alt.bg : STYLE.white.bg, color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                            Day {line.dayNumber} — [{line.category}] {line.label} ({fmtUSD(line.unitPrice)} × {itinerary.tourLeaderCount ?? 0})
                          </td>
                          <td style={{ height: ROW_H, padding: "0 5px", background: (tourLeaderHotelLines.length + i) % 2 === 1 ? STYLE.alt.bg : STYLE.white.bg, color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                            {fmtUSD(line.totalUsd)}
                          </td>
                          <td colSpan={Math.max(colCount - 1, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", border: "1px solid #D0D0D0", verticalAlign: "middle" }} />
                        </tr>
                      ))}
                      <tr>
                        <td style={{ height: ROW_H, padding: "0 8px", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.cyan.border}`, verticalAlign: "middle" }}>
                          Total Tour Leader Cost
                        </td>
                        <td style={{ height: ROW_H, padding: "0 5px", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.cyan.border}`, textAlign: "right", verticalAlign: "middle" }}>
                          {fmtUSD(tourLeaderTotalCost)}
                        </td>
                        <td colSpan={Math.max(colCount - 1, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", border: `1px solid ${STYLE.cyan.border}`, verticalAlign: "middle" }} />
                      </tr>
                    </>
                  )}

                  {hasAny && (
                    <tr>
                      <td style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.green.bg, color: STYLE.green.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.green.border}`, verticalAlign: "middle" }}>
                        QUOTE {year}
                      </td>
                      {paxList.map((_, i) => (
                        <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: STYLE.green.bg, color: STYLE.green.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.green.border}`, textAlign: "right", verticalAlign: "middle" }}>
                          ${Math.round(grandTotals[i])}
                        </td>
                      ))}
                    </tr>
                  )}

                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                      Single Supplement
                    </td>
                    <td style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                      ${singleSup.toFixed(2)}
                    </td>
                    <td colSpan={Math.max(colCount - 1, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ── INFO PANEL ─────────────────────────────────────────────── */}
            <div style={{ padding: "14px 16px 18px", background: "#F5F5F5", borderTop: "2px solid #D0D0D0", display: "flex", gap: 28, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#1F4E79", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Legend</div>
                <table style={{ borderCollapse: "collapse", fontSize: 11, fontFamily: "Calibri, Arial, sans-serif" }}>
                  <tbody>
                    <tr>
                      <td style={{ padding: "2px 10px 2px 6px", border: "1px solid #D0D0D0", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontWeight: 700 }}>Cyan rows</td>
                      <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>Section subtotals (per person)</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "2px 10px 2px 6px", border: "1px solid #D0D0D0", background: STYLE.green.bg, color: STYLE.green.text, fontWeight: 700 }}>Green row</td>
                      <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>Final quote per person</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#1F4E79", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Pricing Info</div>
                <table style={{ borderCollapse: "collapse", fontSize: 11, fontFamily: "Calibri, Arial, sans-serif" }}>
                  <tbody>
                    {[
                      ["Pricing Type",     groupSize > 6 ? "GIT" : "FIT"],
                      ["Group Size",        `${itinerary.groupSize} PAX`],
                      ["Duration",          `${itinerary.numberOfDays} day${itinerary.numberOfDays !== 1 ? "s" : ""}`],
                      ["Single Supplement", `$${singleSup.toFixed(2)}`],
                      ...(hasTourLeader || hasTourLeaderCount
                        ? [
                            ["Tour Leaders", `${itinerary.tourLeaderCount ?? 0}`],
                            ["Tour Leader Hotel Cost", `$${tourLeaderHotelTotal.toFixed(2)}`],
                            ["Tour Leader Permit/Airline/Activity Supplier Cost", `$${tourLeaderItemsTotal.toFixed(2)}`],
                            ["Total Tour Leader Cost", `$${tourLeaderTotalCost.toFixed(2)}`],
                          ]
                        : []),
                    ].map(([k, v]) => (
                      <tr key={k}>
                        <td style={{ padding: "2px 12px 2px 6px", border: "1px solid #D0D0D0", background: "#F0F0F0", fontWeight: 600 }}>{k}</td>
                        <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        </div>
      </div>
    </>
  );
}