"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer, Loader2 } from "lucide-react";

const LABEL_W = 280;
const CELL_W  = 70;
const ROW_H   = 21;

function hotelCostForPax(hotel: any, pax: number, gitFitType: string): number {
  const assigned: any[] = hotel._assignedRoomTypes ?? hotel._assignedRooms ?? [];
  const isGit = gitFitType?.toLowerCase() === "git";
  const isFit = gitFitType?.toLowerCase() === "fit";

  console.log(assigned);

  // Find the active season room types
  const inventory: any[] = hotel.hotelInventory ?? [];
  const selectedInv = inventory.find((s: any) => s.name === hotel.selectedInventoryName) ?? inventory[0];
  const seasons: any[] = selectedInv?.seasons ?? [];
  // Use first season (or find by _selectedSeason if we add that later)
  const seasonRoomTypes: any[] = seasons[0]?.roomTypes ?? [];

  let totalRoomCost = 0;

  if (assigned.length > 0) {
    for (const ar of assigned) {
      const qty = ar._quantity ?? 1;
      // Find matching room type in season data (has the price Records)
      const srt = seasonRoomTypes.find((r: any) => r.roomTypeName === ar.roomTypeName);

      if (srt) {
        // nettPayable/fit/git are Records: { "Single": 45, "Double": 75, ... }
        // The key that matches this tier is the roomTypeName itself
        const tierKey = ar.roomTypeName;
        const nett = Number(srt.nettPayable?.[tierKey] ?? 0);
        const fit  = Number(srt.fit?.[tierKey] ?? 0);
        const git  = Number(srt.git?.[tierKey] ?? 0);

        let price = nett;
        if (isGit && git > 0) price = git;
        else if (isFit && fit > 0) price = fit;
        else if (nett === 0) {
          // Try first value in the record
          const firstNett = Object.values(srt.nettPayable ?? {})[0];
          const firstFit  = Object.values(srt.fit ?? {})[0];
          const firstGit  = Object.values(srt.git ?? {})[0];
          if (isGit && Number(firstGit) > 0) price = Number(firstGit);
          else if (isFit && Number(firstFit) > 0) price = Number(firstFit);
          else price = Number(firstNett ?? 0);
        }
        totalRoomCost += price * qty;
      } else {
        // Fallback: check flat rooms array (legacy, usually 0 but try)
        const flatRoom = (hotel.rooms ?? []).find((r: any) => r.roomTypeName === ar.roomTypeName);
        if (flatRoom) {
          const price = (isGit && flatRoom.gitPrice > 0) ? flatRoom.gitPrice
            : (isFit && flatRoom.fitPrice > 0) ? flatRoom.fitPrice
            : (flatRoom.nettPayable ?? 0);
          totalRoomCost += price * qty;
        }
      }
    }
  } else {
    // No assignment — try flat rooms
    for (const room of hotel.rooms ?? []) {
      const price = (isGit && room.gitPrice > 0) ? room.gitPrice
        : (isFit && room.fitPrice > 0) ? room.fitPrice
        : (room.nettPayable ?? 0);
      totalRoomCost += price;
    }
  }

  // Total room cost per night; divide among PAX
  return pax > 0 ? totalRoomCost / pax : 0;
}

function transportCostForPax(transport: any, pax: number): number {
  const rates: any[] = transport.allVehicleRates ?? [];
  const selectedId   = transport.vehicleTypeId ?? null;
  const qty          = transport._vehicleQty ?? 1;
  const isReserved   = transport.isReserved ?? false;

  let rate = selectedId
    ? rates.find((r: any) => r.vehicleTypeId === selectedId)
    : rates[0];

  if (!rate && rates.length > 0) rate = rates[0];
  if (!rate) return 0;

  // perPersonTotalUsd = already per-person rate
  if (!isReserved && rate.perPersonTotalUsd != null && rate.perPersonTotalUsd > 0) {
    return rate.perPersonTotalUsd;
  }

  // reservationTotalUsd = fixed cost for whole vehicle
  const vehicleCost = rate.reservationTotalUsd ?? rate.totalUsd ?? 0;
  const vehicleCap  = rate._inventoryCap ?? null;

  if (vehicleCap && vehicleCap > 0) {
    // Multiple vehicles, total cost = qty * vehicleCost, divide by pax
    return (vehicleCost * qty) / Math.max(pax, 1);
  }

  // No cap info: divide total by pax
  return pax > 0 ? (vehicleCost * qty) / pax : vehicleCost;
}

function guideCostForPax(guide: any, pax: number): number {
  const qty = guide._guideQty ?? 1;
  const serviceRates: any[] = guide._serviceRates ?? guide.guideStaffRates ?? [];
  const rate = serviceRates[0];

  if (rate) {
    const totalUsd = rate.totalUsd ?? rate.baseRateWithMarkup ?? rate.paymentPerDay ?? 0;
    return pax > 0 ? (totalUsd * qty) / pax : totalUsd * qty;
  }

  // Fallback to stored totalPrice
  const totalPrice = guide.totalPrice ?? guide.paymentPerDay ?? 0;
  return pax > 0 ? (totalPrice * qty) / pax : totalPrice * qty;
}

function permitCostPerPerson(permit: any): number {
  // Try raw rate data stored during add
  const rates: any[] = permit._permitRates ?? permit.permitRates ?? [];
  const rate = rates[0];
  if (rate) {
    return rate.totalUsd ?? 0;
  }
  // Stored totalUsd on the selection (per person already)
  return permit.totalUsd ?? 0;
}

function airlineCostPerPerson(airline: any): number {
  // Try raw sector data
  const sectors: any[] = airline._sectors ?? [];
  const sector = sectors.find((s: any) => s.inventorySectorId === airline.sectorId || s.id === airline.sectorId) ?? sectors[0];
  if (sector) {
    return sector.economySellingUSD ?? sector.commissionSellingUSD ?? sector.economySellingNPR ?? 0;
  }
  return airline.sellingPrice ?? 0;
}

interface LineItem {
  label: string;
  costs: number[];
}

interface PricingData {
  transport: LineItem[];
  hotels:    LineItem[];
  guides:    LineItem[];
  permits:   LineItem[];
  airlines:  LineItem[];
  activities:LineItem[];
  paxList:   number[]; // [1, 2, 3, ... groupSize]
}

function buildPricing(itinerary: any): PricingData {
  const groupSize  = itinerary.groupSize ?? 1;
  const gitFitType = itinerary.gitFitType ?? "nett";
  const days: any[] = itinerary.days ?? [];
  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);

  const transport: LineItem[] = [];
  const hotels:    LineItem[] = [];
  const guides:    LineItem[] = [];
  const permits:   LineItem[] = [];
  const airlines:  LineItem[] = [];
  const activities:LineItem[] = [];

  for (const day of days) {
    // ── Transport ────────────────────────────────────────────────────────────
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      transport.push({
        label: t.vendorName + (t.vehicleTypeName ? ` (${t.vehicleTypeName})` : ""),
        costs: paxList.map(pax => transportCostForPax(t, pax)),
      });
    }

    // ── Airlines ─────────────────────────────────────────────────────────────
    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId) continue;
      const perPerson = airlineCostPerPerson(a);
      airlines.push({
        label: `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ""}`,
        costs: paxList.map(() => perPerson), // airline = fixed per person
      });
    }

    // ── Hotels ───────────────────────────────────────────────────────────────
    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      hotels.push({
        label: h.vendorName,
        costs: paxList.map(pax => hotelCostForPax(h, pax, gitFitType)),
      });
    }

    // ── Guides ───────────────────────────────────────────────────────────────
    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId) continue;
      guides.push({
        label: `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ""}`,
        costs: paxList.map(pax => guideCostForPax(g, pax)),
      });
    }

    // ── Permits ──────────────────────────────────────────────────────────────
    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      const perPerson = permitCostPerPerson(p);
      permits.push({
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName,
        costs: paxList.map(() => perPerson),
      });
    }

    // ── Activities ───────────────────────────────────────────────────────────
    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId) continue;
      const price = ac.sellingPrice ?? 0;
      activities.push({
        label: ac.activityName,
        costs: paxList.map(() => price),
      });
    }
  }

  return { transport, hotels, guides, permits, airlines, activities, paxList };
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

function fmtUSD(val: number): string {
  if (!val || isNaN(val)) return "$0.00";
  return `$${val.toFixed(2)}`;
}

function DataRow({
  label, costs, paxList, alt, indent,
}: { label: string; costs: number[]; paxList: number[]; alt?: boolean; indent?: boolean }) {
  const s = alt ? STYLE.alt : STYLE.white;
  return (
    <tr>
      <XCell w={LABEL_W} bg={s.bg} color={s.text} border={s.border} align="left" indent={indent ? 16 : 4}>
        {label}
      </XCell>
      {paxList.map((_, i) => (
        <XCell key={i} bg={s.bg} color={s.text} border={s.border}>
          {fmtUSD(costs[i] ?? 0)}
        </XCell>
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
          height: ROW_H + 2,
          padding: "0 8px",
          background: STYLE.section.bg, color: STYLE.section.text,
          fontFamily: "Calibri, Arial, sans-serif",
          fontSize: 11, fontWeight: 700,
          border: `1px solid ${STYLE.section.border}`,
          verticalAlign: "middle",
          textTransform: "uppercase", letterSpacing: "0.04em",
        }}
      >
        {label}
      </td>
    </tr>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function PricingPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary] = useState<any | null>(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string | null>(null);
  const [singleSup, setSingleSup] = useState(0);

  useEffect(() => {
    async function load() {
      try {
        const { apiClient } = await import("@/lib/api/client");
        const res = await apiClient.get<any>(`/itineraries/${id}`);
        setItinerary(res.data);
        setSingleSup(res.data?.singleSupplement ?? 0);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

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

  const pricing   = buildPricing(itinerary);
  const { paxList } = pricing;
  const colCount  = paxList.length;
  const year      = new Date().getFullYear();

  // Grand totals per pax index
  const grandTotals = paxList.map((_, i) =>
    sectionTotal(pricing.transport, i) +
    sectionTotal(pricing.airlines,  i) +
    sectionTotal(pricing.hotels,    i) +
    sectionTotal(pricing.guides,    i) +
    sectionTotal(pricing.permits,   i) +
    sectionTotal(pricing.activities,i)
  );

  const hasTransport  = pricing.transport.length  > 0;
  const hasAirlines   = pricing.airlines.length   > 0;
  const hasHotels     = pricing.hotels.length     > 0;
  const hasGuides     = pricing.guides.length     > 0;
  const hasPermits    = pricing.permits.length     > 0;
  const hasActivities = pricing.activities.length  > 0;
  const hasAny = hasTransport || hasAirlines || hasHotels || hasGuides || hasPermits || hasActivities;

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

        {/* ── TOP BAR ─────────────────────────────────────────────────────── */}
        <div className="no-print" style={{
          background: "#1F4E79", color: "#fff",
          padding: "10px 20px",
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
                {itinerary.numberOfDays} days · {itinerary.groupSize} PAX · {itinerary.gitFitType?.toUpperCase() || "NETT"} · Per-Person Pricing
              </div>
            </div>
          </div>
          <button
            onClick={() => window.print()}
            style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", borderRadius: 6, padding: "6px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <Printer size={14} /> Print / PDF
          </button>
        </div>

        {/* ── SHEET ───────────────────────────────────────────────────────── */}
        <div style={{ }}>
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
                  {/* Pax number header */}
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
                  {/* "No of Pax" label row */}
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
                        No items added to this itinerary yet. Go back and add hotels, transport, guides, or permits.
                      </td>
                    </tr>
                  )}

                  {/* ── TRANSPORT ────────────────────────────────────────── */}
                  {hasTransport && (
                    <>
                      <SectionHeader label="Transportation" colCount={colCount} />
                      {pricing.transport.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Transportation Charge – Per Person" items={pricing.transport} paxList={paxList} />
                    </>
                  )}

                  {/* ── AIRLINES ─────────────────────────────────────────── */}
                  {hasAirlines && (
                    <>
                      <SectionHeader label="Flights" colCount={colCount} />
                      {pricing.airlines.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Flight Charge – Per Person" items={pricing.airlines} paxList={paxList} />
                    </>
                  )}

                  {/* ── HOTELS ───────────────────────────────────────────── */}
                  {hasHotels && (
                    <>
                      <SectionHeader label="Accommodation" colCount={colCount} />
                      {pricing.hotels.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Accommodation Charge – Per Person" items={pricing.hotels} paxList={paxList} />
                    </>
                  )}

                  {/* ── GUIDES ───────────────────────────────────────────── */}
                  {hasGuides && (
                    <>
                      <SectionHeader label="Guide &amp; Staff" colCount={colCount} />
                      {pricing.guides.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Staff Charge – Per Person" items={pricing.guides} paxList={paxList} />
                    </>
                  )}

                  {/* ── PERMITS ──────────────────────────────────────────── */}
                  {hasPermits && (
                    <>
                      <SectionHeader label="Permits &amp; Fees" colCount={colCount} />
                      {pricing.permits.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                      <TotalRow label="Total Permits – Per Person" items={pricing.permits} paxList={paxList} />
                    </>
                  )}

                  {/* ── ACTIVITIES ───────────────────────────────────────── */}
                  {hasActivities && (
                    <>
                      <SectionHeader label="Activities &amp; Extras" colCount={colCount} />
                      {pricing.activities.map((item, i) => (
                        <DataRow key={i} label={item.label} costs={item.costs} paxList={paxList} alt={i % 2 === 1} indent />
                      ))}
                    </>
                  )}

                  {/* ── SPACER ───────────────────────────────────────────── */}
                  {hasAny && (
                    <tr style={{ height: 5 }}>
                      <td colSpan={colCount + 1} style={{ background: "#EBEBEB", border: "none" }} />
                    </tr>
                  )}

                  {/* ── SUB TOTAL ────────────────────────────────────────── */}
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

                  {/* ── QUOTE ────────────────────────────────────────────── */}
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

                  {/* ── SINGLE SUPPLEMENT ────────────────────────────────── */}
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                      Single Supplement
                    </td>
                    <td style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                      ${singleSup.toFixed(2)}
                    </td>
                    <td colSpan={Math.max(colCount - 1, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                      * Per person — subject to change at time of issuing flight ticket
                    </td>
                  </tr>

                </tbody>
              </table>
            </div>

            {/* ── INFO PANEL ──────────────────────────────────────────────── */}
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
                      ["Pricing Type", itinerary.gitFitType?.toUpperCase() || "NETT"],
                      ["Group Size",   `${itinerary.groupSize} PAX`],
                      ["Duration",     `${itinerary.numberOfDays} day${itinerary.numberOfDays !== 1 ? "s" : ""}`],
                      ["Single Supplement", `$${singleSup.toFixed(2)}`],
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