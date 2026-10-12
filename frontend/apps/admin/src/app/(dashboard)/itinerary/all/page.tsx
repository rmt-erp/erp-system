"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useFiscalYear } from "@/hooks/use-fiscal-year";
import { useRouter } from "next/navigation";
import {
  Plus, Search, MapPin, Clock,
  Loader2, ChevronRight, Trash2, Compass,
  Mountain, TreePine, X, Users, Globe,
  DollarSign, ChevronDown, ChevronUp,
  GitMerge, Check, Copy, User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary, ItineraryStatusCounts } from "@/lib/api/itineraryApi";
import { Can } from "@/components/can";
import {
  costPerPax, buildHotelPricing,
  GitFitType, SelectionPricing,
} from "../components/ResolvePricing";

// ─────────────────────────────────────────────────────────────────────────────
// Pricing breakdown — rich data model
// ─────────────────────────────────────────────────────────────────────────────

interface VehicleCombo { name: string; cap: number; price: number; }

interface RichBreakdownItem {
  // shared
  type:    "transport" | "airline" | "hotel" | "guide" | "permit";
  day:     number;
  label:   string;        // vendor / service name

  // per-pax costs for pax = 1..groupSize
  costs:   number[];

  // ── transport ──────────────────────────────────────────────────
  transport?: {
    vehicleTypeName: string;
    vehicleCap:      number | null;
    pricePerVehicle: number;        // effective USD (after agent)
    isReserved:      boolean;
    qty:             number;        // vehicles needed for groupSize pax
    combo?:          VehicleCombo[]; // set when multi-vehicle combination used
    agentMarkup?:    number | null;
    allRates:        Array<{ vehicleTypeName: string; _inventoryCap: number | null; price: number }>; // for per-pax breakdown
  };

  // ── airline ────────────────────────────────────────────────────
  airline?: {
    sector:         string;
    pricePerPerson: number;
  };

  // ── hotel ──────────────────────────────────────────────────────
  hotel?: {
    vendorCurrency:    string;
    nprPerUsd:         number;
    gitFitType:        string;
    agentMarkup?:      number | null;
    singleRoom?:       { name: string; rawPrice: number; usdPrice: number };
    doubleRoom?:       { name: string; rawPrice: number; usdPrice: number; perPax: number };
    pricePerPax1:      number;   // 1-pax = single room
    pricePerPax2plus:  number;   // 2+ pax = double / 2
  };

  // ── guide ──────────────────────────────────────────────────────
  guide?: {
    roleName:      string;
    paxRateTable?: Array<{ pax: number; totalUsd: number }>;
    flatPrice?:    number;
    guidesNeeded:  number;
    totalCost:     number;
  };

  // ── permit ─────────────────────────────────────────────────────
  permit?: {
    permitName:     string;
    pricePerPerson: number;
  };

}

interface RichBreakdownSection {
  title:     string;
  typeKey:   string;
  items:     RichBreakdownItem[];
  subtotal:  number;   // per-pax at groupSize
}

// ─────────────────────────────────────────────────────────────────────────────
// Build rich breakdown
// ─────────────────────────────────────────────────────────────────────────────

function resolveAgentMarkup(
  sel: any,
  selectedAgentNames: string[],
): number | null {
  if (!selectedAgentNames.length) return null;
  const arr: Array<{ agent: string; markup: number }> = sel.agentPricing ?? [];
  return arr.find(ap => selectedAgentNames.includes(ap.agent))?.markup ?? null;
}

function buildRichBreakdown(
  itinerary: any,
  nprPerUsd: number,
  agentNames: string[],
): RichBreakdownSection[] {
  const groupSize = itinerary.groupSize ?? 1;
  // >6 pax = GIT, ≤6 pax = FIT (matches plan page logic)
  const gitFitType = (groupSize > 6 ? "git" : "fit") as GitFitType;
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : [];
  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);
  const days: any[] = itinerary.days ?? [];

  const transportItems:  RichBreakdownItem[] = [];
  const airlineItems:    RichBreakdownItem[] = [];
  const hotelItems:      RichBreakdownItem[] = [];
  const guideItems:      RichBreakdownItem[] = [];
  const permitItems:     RichBreakdownItem[] = [];

  for (const day of days) {

    // ── TRANSPORT ─────────────────────────────────────────────────────────
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId || !t._pricing) continue;
      const p = t._pricing as Extract<SelectionPricing, { type: "transport" }>;
      const costs = paxList.map(px => costPerPax(p, t, px, gitFitType, resolvedAgentNames));

      const agentMarkup = resolveAgentMarkup(t, resolvedAgentNames);
      const rates = (p.allRates ?? []).filter(r => r._inventoryCap != null && r._inventoryCap > 0);
      const sorted = [...rates].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));

      const effectiveVehiclePrice = (r: any): number => {
        const base = r.reservationTotalUsd ?? r.totalUsd ?? 0;
        if (resolvedAgentNames.length && r.agentTotalUsd != null) return Number(r.agentTotalUsd);
        if (agentMarkup != null) return base * (1 + agentMarkup / 100);
        return base;
      };

      let vehicleTypeName = t.vehicleTypeName ?? "";
      let vehicleCap: number | null = p.vehicleCap;
      let pricePerVehicle = p.pricePerVehicle;
      let qty = 1;
      let combo: VehicleCombo[] | undefined;

      if (sorted.length > 0) {
        const fits = sorted.filter(r => (r._inventoryCap ?? 0) >= groupSize);
        if (fits.length > 0) {
          const best = fits[0];
          vehicleTypeName = best.vehicleTypeName;
          vehicleCap = best._inventoryCap;
          pricePerVehicle = effectiveVehiclePrice(best);
          qty = 1;
        } else {
          // Multi-vehicle combination
          const descSorted = [...sorted].reverse();
          let remaining = groupSize;
          const pieces: VehicleCombo[] = [];
          while (remaining > 0) {
            const candidate = descSorted.find(r => (r._inventoryCap ?? 0) <= remaining) ?? descSorted[descSorted.length - 1];
            pieces.push({ name: candidate.vehicleTypeName, cap: candidate._inventoryCap ?? 1, price: effectiveVehiclePrice(candidate) });
            remaining -= candidate._inventoryCap ?? 1;
          }
          combo = pieces;
          pricePerVehicle = pieces.reduce((s, v) => s + v.price, 0);
          vehicleCap = pieces.reduce((s, v) => s + v.cap, 0);
          qty = pieces.length;
          vehicleTypeName = pieces.map(v => v.name).join(" + ");
        }
      } else if (vehicleCap && !p.isReserved) {
        qty = Math.ceil(groupSize / vehicleCap);
      }

      transportItems.push({
        type: "transport", day: day.dayNumber,
        label: t.vendorName,
        costs,
        transport: {
          vehicleTypeName, vehicleCap, pricePerVehicle, isReserved: p.isReserved, qty, combo, agentMarkup,
          allRates: sorted.map(r => ({ vehicleTypeName: r.vehicleTypeName, _inventoryCap: r._inventoryCap ?? null, price: effectiveVehiclePrice(r) })),
        },
      });
    }

    // ── AIRLINES ──────────────────────────────────────────────────────────
    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId || !a._pricing) continue;
      const p = a._pricing as Extract<SelectionPricing, { type: "airline" }>;
      const costs = paxList.map(px => costPerPax(p, a, px, gitFitType, resolvedAgentNames));
      airlineItems.push({
        type: "airline", day: day.dayNumber,
        label: a.vendorName,
        costs,
        airline: { sector: a.sectorName ?? "", pricePerPerson: p.pricePerPerson },
      });
    }

    // ── HOTELS ────────────────────────────────────────────────────────────
    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const p = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd) as Extract<SelectionPricing, { type: "hotel" }>;
      const costs = paxList.map(px => costPerPax(p, h, px, gitFitType, resolvedAgentNames));

      const isGit = gitFitType === "git";
      const isFit = gitFitType === "fit";
      const isNPR = p.vendorCurrency.toUpperCase() !== "USD";
      const rate  = p.nprPerUsd;
      const agentMarkup = resolveAgentMarkup(h, resolvedAgentNames);

      const resolvePrice = (line: any): number => {
        let raw: number;
        if (agentMarkup != null) {
          raw = Math.ceil(line.nett * (1 + agentMarkup / 100));
        } else {
          raw = isGit && line.git > 0 ? line.git : isFit && line.fit > 0 ? line.fit : line.nett;
        }
        return isNPR ? Math.ceil(raw / rate) : raw;
      };

      // Exclude Extra Bed rooms — supplements only, not primary accommodation
      const lines = (Object.values(p.roomPrices) as any[]).filter(
        (r: any) => !r.roomTypeName.toLowerCase().includes("extra")
      );
      // Use _assignedRoomTypes to pick the exact room name (e.g. "Single EP", "Double BB")
      // before falling back to capacity-only search. Without this, hotels with multiple
      // rooms of the same capacity (EP/BB/MAP/AP variants) always pick the first one.
      const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
        h._assignedRoomTypes ?? h._assignedRooms ?? [];
      const assignedSingle = assignedRooms.find((r: any) => r.capacity === 1)?.roomTypeName;
      const assignedDouble = assignedRooms.find((r: any) => r.capacity === 2)?.roomTypeName;
      // Extra Bed rooms excluded upfront — pick by assigned name then capacity
      const singleLine =
        (assignedSingle ? p.roomPrices[assignedSingle] : null) ??
        lines.find(r => r.capacity === 1) ??
        (assignedDouble ? p.roomPrices[assignedDouble] : null) ??
        lines.find(r => r.capacity === 2) ??
        lines[0];
      const doubleLine =
        (assignedDouble ? p.roomPrices[assignedDouble] : null) ??
        lines.find(r => r.capacity === 2) ??
        lines.find(r => r.capacity >= 2) ??
        lines[0];

      const singleUsd = singleLine ? resolvePrice(singleLine) : 0;
      const doubleUsd = doubleLine ? resolvePrice(doubleLine) : 0;

      const tierLabel = isGit ? "GIT" : isFit ? "FIT" : "Nett";
      const tierValue = (line: any) => agentMarkup != null
        ? Math.ceil(line.nett * (1 + agentMarkup / 100))
        : isGit && line.git > 0 ? line.git : isFit && line.fit > 0 ? line.fit : line.nett;

      hotelItems.push({
        type: "hotel", day: day.dayNumber,
        label: h.vendorName,
        costs,
        hotel: {
          vendorCurrency: p.vendorCurrency,
          nprPerUsd: rate,
          gitFitType: tierLabel,
          agentMarkup,
          singleRoom: singleLine ? {
            name: singleLine.roomTypeName,
            rawPrice: tierValue(singleLine),
            usdPrice: singleUsd,
          } : undefined,
          doubleRoom: doubleLine ? {
            name: doubleLine.roomTypeName,
            rawPrice: tierValue(doubleLine),
            usdPrice: doubleUsd,
            perPax: doubleUsd / 2,
          } : undefined,
          pricePerPax1:     costs[0] ?? 0,
          pricePerPax2plus: costs[Math.min(1, groupSize - 1)] ?? 0,
        },
      });
    }

    // ── GUIDES ────────────────────────────────────────────────────────────
    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId || !g._pricing) continue;
      const p = g._pricing as Extract<SelectionPricing, { type: "guide" }>;
      const costs = paxList.map(px => costPerPax(p, g, px, gitFitType, resolvedAgentNames));

      const paxRates = p.paxRates ?? [];
      let guidesNeeded = 1;
      let totalCost = costs[groupSize - 1] * groupSize;

      if (paxRates.length > 0) {
        const sorted = [...paxRates].sort((a, b) => a.pax - b.pax);
        const exact = sorted.find(r => r.pax === groupSize);
        if (exact) { totalCost = exact.totalUsd; guidesNeeded = 1; }
        else {
          const covering = sorted.find(r => r.pax >= groupSize);
          if (covering) { totalCost = covering.totalUsd; guidesNeeded = 1; }
          else {
            const maxRow = sorted[sorted.length - 1];
            guidesNeeded = Math.ceil(groupSize / maxRow.pax);
            totalCost = maxRow.totalUsd * guidesNeeded;
          }
        }
      }

      guideItems.push({
        type: "guide", day: day.dayNumber,
        label: g.serviceName,
        costs,
        guide: {
          roleName: g.roleName ?? "",
          paxRateTable: paxRates.length > 0 ? paxRates : undefined,
          flatPrice: paxRates.length === 0 ? p.pricePerGuide : undefined,
          guidesNeeded,
          totalCost,
        },
      });
    }

    // ── PERMITS ───────────────────────────────────────────────────────────
    for (const pm of day.permitSelections ?? []) {
      if (!pm.serviceId || !pm._pricing) continue;
      const p = pm._pricing as Extract<SelectionPricing, { type: "permit" }>;
      const costs = paxList.map(px => costPerPax(p, pm, px, gitFitType, resolvedAgentNames));
      permitItems.push({
        type: "permit", day: day.dayNumber,
        label: pm.serviceName,
        costs,
        permit: { permitName: pm.permitName ?? "", pricePerPerson: p.pricePerPerson },
      });
    }
  }

  return [
    { title: "Transportation", typeKey: "transport", items: transportItems, subtotal: transportItems.reduce((s, i) => s + (i.costs[groupSize - 1] ?? 0), 0) },
    { title: "Flights",        typeKey: "airline",   items: airlineItems,   subtotal: airlineItems.reduce((s, i) => s + (i.costs[groupSize - 1] ?? 0), 0) },
    { title: "Accommodation",  typeKey: "hotel",     items: hotelItems,     subtotal: hotelItems.reduce((s, i) => s + (i.costs[groupSize - 1] ?? 0), 0) },
    { title: "Guides & Staff", typeKey: "guide",     items: guideItems,     subtotal: guideItems.reduce((s, i) => s + (i.costs[groupSize - 1] ?? 0), 0) },
    { title: "Permits & Fees", typeKey: "permit",    items: permitItems,    subtotal: permitItems.reduce((s, i) => s + (i.costs[groupSize - 1] ?? 0), 0) },
  ].filter(s => s.items.length > 0);
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function fmtUSD(v: number) { return `$${(v || 0).toFixed(2)}`; }
function fmtRaw(v: number, cur: string) {
  return cur.toUpperCase() === "USD" ? `$${v.toFixed(2)}` : `${Math.round(v).toLocaleString()} ${cur}`;
}

const SECTION_COLORS: Record<string, { accent: string; light: string; badge: string; badgeText: string }> = {
  transport: { accent: "#EA580C", light: "#FFF7ED", badge: "#FED7AA", badgeText: "#9A3412" },
  airline:   { accent: "#0891B2", light: "#F0F9FF", badge: "#BAE6FD", badgeText: "#0C4A6E" },
  hotel:     { accent: "#4F46E5", light: "#EEF2FF", badge: "#C7D2FE", badgeText: "#312E81" },
  guide:     { accent: "#16A34A", light: "#F0FDF4", badge: "#BBF7D0", badgeText: "#14532D" },
  permit:    { accent: "#E11D48", light: "#FFF1F2", badge: "#FECDD3", badgeText: "#881337" },
};

// ─────────────────────────────────────────────────────────────────────────────
// Per-item detail cards
// ─────────────────────────────────────────────────────────────────────────────

function CalcRow({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-3 py-1.5 ${highlight ? "font-semibold" : ""}`}>
      <span className="text-[11px] text-slate-500 leading-snug">{label}</span>
      <div className="text-right shrink-0">
        <span className={`text-[11px] leading-snug ${highlight ? "text-slate-900 font-bold" : "text-slate-700"}`}>{value}</span>
        {sub && <div className="text-[10px] text-slate-400">{sub}</div>}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="border-t border-dashed border-slate-200 my-1.5" />;
}

/** Compute vehicle breakdown for a given pax count from allRates */
function vehicleBreakdownForPax(
  allRates: Array<{ vehicleTypeName: string; _inventoryCap: number | null; price: number }>,
  pax: number,
  isReserved: boolean,
  fallbackVehicleTypeName: string,
  fallbackPrice: number,
  fallbackCap: number | null,
): { vehicles: Array<{ name: string; cap: number | null; price: number; qty: number }>; total: number } {
  const ratesWithCap = allRates.filter(r => r._inventoryCap != null && r._inventoryCap > 0);

  if (ratesWithCap.length === 0 || isReserved) {
    // Flat / reserved — one vehicle, split across pax
    return {
      vehicles: [{ name: fallbackVehicleTypeName, cap: fallbackCap, price: fallbackPrice, qty: 1 }],
      total: fallbackPrice,
    };
  }

  const sorted = [...ratesWithCap].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));

  // Single vehicle that fits all pax?
  const fits = sorted.filter(r => (r._inventoryCap ?? 0) >= pax);
  if (fits.length > 0) {
    const best = fits[0];
    return {
      vehicles: [{ name: best.vehicleTypeName, cap: best._inventoryCap ?? null, price: best.price, qty: 1 }],
      total: best.price,
    };
  }

  // Greedy combination
  const descSorted = [...sorted].reverse();
  let remaining = pax;
  const tally = new Map<string, { name: string; cap: number; price: number; qty: number }>();
  while (remaining > 0) {
    const candidate = descSorted.find(r => (r._inventoryCap ?? 0) <= remaining) ?? descSorted[descSorted.length - 1];
    const key = candidate.vehicleTypeName;
    if (tally.has(key)) tally.get(key)!.qty++;
    else tally.set(key, { name: candidate.vehicleTypeName, cap: candidate._inventoryCap ?? 0, price: candidate.price, qty: 1 });
    remaining -= candidate._inventoryCap ?? 1;
  }
  const vehicles = Array.from(tally.values());
  const total = vehicles.reduce((s, v) => s + v.price * v.qty, 0);
  return { vehicles, total };
}

function TransportCard({ item, pax }: { item: RichBreakdownItem; pax: number }) {
  const t = item.transport!;

  return (
    <div className="space-y-0.5">
      {t.agentMarkup != null && <CalcRow label="Agent markup" value={`+${t.agentMarkup}%`} />}
      {t.isReserved && <CalcRow label="Pricing mode" value="Reserved (flat cost split)" />}
      <Divider />
      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider pt-0.5 pb-1">
        Vehicle assignment per pax
      </div>
      <div className="rounded-lg border border-slate-200 overflow-hidden">
        <table className="w-full text-[10px]">
          <thead>
            <tr className="bg-slate-100 text-slate-500">
              <th className="text-left px-2 py-1.5 font-semibold">Pax</th>
              <th className="text-left px-2 py-1.5 font-semibold">Vehicle</th>
              <th className="text-right px-2 py-1.5 font-semibold">Total cost</th>
              <th className="text-right px-2 py-1.5 font-semibold">Per person</th>
            </tr>
          </thead>
          <tbody>
            {item.costs.map((perPaxCost, pi) => {
              const paxCount = pi + 1;
              const { vehicles, total } = vehicleBreakdownForPax(
                t.allRates ?? [],
                paxCount,
                t.isReserved,
                t.vehicleTypeName,
                t.pricePerVehicle,
                t.vehicleCap,
              );
              const vehicleLabel = vehicles
                .map(v => `${v.qty > 1 ? `${v.qty}× ` : ""}${v.name}${v.cap ? ` (${v.cap})` : ""}`)
                .join(" + ");
              const isCurrentPax = paxCount === pax;
              return (
                <tr
                  key={pi}
                  className={isCurrentPax ? "bg-orange-50 font-semibold" : pi % 2 === 0 ? "bg-white" : "bg-slate-50/60"}
                >
                  <td className={`px-2 py-1.5 ${isCurrentPax ? "text-orange-700 font-bold" : "text-slate-600"}`}>
                    {paxCount}{isCurrentPax && <span className="ml-1 text-[9px] text-orange-400">◀</span>}
                  </td>
                  <td className={`px-2 py-1.5 ${isCurrentPax ? "text-orange-800" : "text-slate-600"}`}>
                    {vehicleLabel}
                  </td>
                  <td className={`px-2 py-1.5 text-right ${isCurrentPax ? "text-orange-800" : "text-slate-500"}`}>
                    {fmtUSD(total)}
                  </td>
                  <td className={`px-2 py-1.5 text-right font-bold ${isCurrentPax ? "text-orange-900" : "text-slate-700"}`}>
                    {fmtUSD(perPaxCost)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AirlineCard({ item, groupSize }: { item: RichBreakdownItem; groupSize: number }) {
  const a = item.airline!;
  return (
    <div className="space-y-0.5">
      {a.sector && <CalcRow label="Sector" value={a.sector} />}
      <CalcRow label="Economy fare per person" value={fmtUSD(a.pricePerPerson)} />
      <Divider />
      <CalcRow label="Per person (fixed)" value={fmtUSD(a.pricePerPerson)} highlight />
    </div>
  );
}

function HotelCard({ item, groupSize }: { item: RichBreakdownItem; groupSize: number }) {
  const h = item.hotel!;
  const isNPR = h.vendorCurrency.toUpperCase() !== "USD";
  return (
    <div className="space-y-0.5">
      <CalcRow label="Pricing tier" value={h.gitFitType} />
      {isNPR && <CalcRow label="Exchange rate" value={`1 USD = ${h.nprPerUsd} ${h.vendorCurrency}`} />}
      {h.agentMarkup != null && <CalcRow label="Agent markup" value={`${h.agentMarkup}%`} />}
      {h.singleRoom && (
        <>
          <Divider />
          <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider pt-0.5">Single occupancy (1 pax)</div>
          <CalcRow label={`Room: ${h.singleRoom.name}`} value={fmtRaw(h.singleRoom.rawPrice, h.vendorCurrency)} sub={`${h.gitFitType} rate`} />
          {isNPR && <CalcRow label={`÷ ${h.nprPerUsd} (exchange)`} value={fmtUSD(h.singleRoom.usdPrice)} />}
          <CalcRow label="Per person (1 pax)" value={fmtUSD(h.pricePerPax1)} highlight />
        </>
      )}
      {h.doubleRoom && groupSize >= 2 && (
        <>
          <Divider />
          <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider pt-0.5">Double occupancy (2+ pax)</div>
          <CalcRow label={`Room: ${h.doubleRoom.name}`} value={fmtRaw(h.doubleRoom.rawPrice, h.vendorCurrency)} sub={`${h.gitFitType} rate`} />
          {isNPR && <CalcRow label={`÷ ${h.nprPerUsd} (exchange)`} value={fmtUSD(h.doubleRoom.usdPrice)} />}
          <CalcRow label="÷ 2 (shared by 2)" value={fmtUSD(h.doubleRoom.perPax)} />
          <CalcRow label="Per person (2+ pax)" value={fmtUSD(h.pricePerPax2plus)} highlight />
        </>
      )}
    </div>
  );
}

function GuideCard({ item, groupSize }: { item: RichBreakdownItem; groupSize: number }) {
  const g = item.guide!;
  const perPax = item.costs[groupSize - 1] ?? 0;
  return (
    <div className="space-y-0.5">
      {g.roleName && <CalcRow label="Role" value={g.roleName} />}
      {g.paxRateTable ? (
        <>
          <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider pt-0.5">Pax-rate table</div>
          {g.paxRateTable.map((r, i) => (
            <CalcRow
              key={i}
              label={`${r.pax} pax`}
              value={fmtUSD(r.totalUsd)}
              sub={r.pax === groupSize ? "✓ exact match" : r.pax >= groupSize ? "✓ covers group" : undefined}
            />
          ))}
          <Divider />
          <CalcRow label={`Lookup for ${groupSize} pax → total cost`} value={fmtUSD(g.totalCost)} />
          {g.guidesNeeded > 1 && <CalcRow label={`× ${g.guidesNeeded} guides`} value={fmtUSD(g.totalCost)} />}
        </>
      ) : (
        <>
          <CalcRow label="Rate per guide" value={fmtUSD(g.flatPrice ?? 0)} />
          {g.guidesNeeded > 1 && <CalcRow label={`× ${g.guidesNeeded} guides`} value={fmtUSD(g.totalCost)} />}
        </>
      )}
      <Divider />
      <CalcRow label={`Total cost ÷ ${groupSize} pax`} value={fmtUSD(perPax)} sub="per person" highlight />
    </div>
  );
}

function PermitCard({ item, groupSize }: { item: RichBreakdownItem; groupSize: number }) {
  const pm = item.permit!;
  return (
    <div className="space-y-0.5">
      {pm.permitName && <CalcRow label="Permit" value={pm.permitName} />}
      <CalcRow label="Price per person" value={fmtUSD(pm.pricePerPerson)} />
      <Divider />
      <CalcRow label="Per person (fixed)" value={fmtUSD(pm.pricePerPerson)} highlight />
    </div>
  );
}


function ItemCard({ item, groupSize, colors }: { item: RichBreakdownItem; groupSize: number; colors: typeof SECTION_COLORS[string] }) {
  const [open, setOpen] = useState(true);
  const perPax = item.costs[groupSize - 1] ?? 0;

  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
      {/* Item header */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
              style={{ background: colors.badge, color: colors.badgeText }}
            >
              Day {item.day}
            </span>
            <span className="text-[13px] font-bold text-slate-900 truncate">{item.label}</span>
            {item.transport?.vehicleTypeName && item.transport.vehicleTypeName !== item.label && (
              <span className="text-[11px] text-slate-500">· {item.transport.vehicleTypeName}</span>
            )}
            {item.airline?.sector && (
              <span className="text-[11px] text-slate-500">· {item.airline.sector}</span>
            )}
            {item.guide?.roleName && (
              <span className="text-[11px] text-slate-500">· {item.guide.roleName}</span>
            )}
            {item.permit?.permitName && (
              <span className="text-[11px] text-slate-500">· {item.permit.permitName}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <div className="text-[13px] font-bold text-slate-900">{fmtUSD(perPax)}</div>
            <div className="text-[10px] text-slate-400">per pax</div>
          </div>
          {open
            ? <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          }
        </div>
      </button>

      {/* Calculation detail */}
      {open && (
        <div className="px-4 pb-3 pt-0.5 border-t border-slate-100" style={{ background: colors.light }}>
          {item.type === "transport" && <TransportCard item={item} pax={groupSize} />}
          {item.type === "airline"   && <AirlineCard   item={item} groupSize={groupSize} />}
          {item.type === "hotel"     && <HotelCard     item={item} groupSize={groupSize} />}
          {item.type === "guide"     && <GuideCard     item={item} groupSize={groupSize} />}
          {item.type === "permit"    && <PermitCard    item={item} groupSize={groupSize} />}

          {/* Pax breakdown table */}
          {groupSize > 1 && (
            <div className="mt-2.5 pt-2 border-t border-slate-200/70">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Per-pax if group size were…</div>
              <div className="flex flex-wrap gap-1.5">
                {item.costs.map((c, pi) => (
                  <span
                    key={pi}
                    className={`text-[10px] px-2 py-1 rounded-lg border font-medium ${pi === groupSize - 1 ? "border-slate-400 text-slate-800 bg-white" : "border-slate-200 text-slate-500 bg-white/60"}`}
                  >
                    {pi + 1}p → {fmtUSD(c)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Section accordion
// ─────────────────────────────────────────────────────────────────────────────

function SectionAccordion({
  section, groupSize, open, onToggle,
}: {
  section: RichBreakdownSection;
  groupSize: number;
  open: boolean;
  onToggle: () => void;
}) {
  const colors = SECTION_COLORS[section.typeKey] ?? SECTION_COLORS.activity;
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors"
        style={{ background: open ? colors.light : "#F8FAFC" }}
      >
        <div className="flex items-center gap-2.5">
          {open
            ? <ChevronUp className="h-3.5 w-3.5" style={{ color: colors.accent }} />
            : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          }
          <span className="text-[13px] font-bold text-slate-800">{section.title}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-500 font-semibold">
            {section.items.length}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[13px] font-bold" style={{ color: colors.accent }}>{fmtUSD(section.subtotal)}</span>
          <span className="text-[10px] text-slate-400 ml-1">/ pax</span>
        </div>
      </button>

      {open && (
        <div className="p-3 space-y-2 bg-slate-50/50 border-t border-slate-100">
          {section.items.map((item, i) => (
            <ItemCard key={i} item={item} groupSize={groupSize} colors={colors} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Pricing breakdown drawer
// ─────────────────────────────────────────────────────────────────────────────

function PricingBreakdownDrawer({
  itinerary,
  onClose,
}: {
  itinerary: Itinerary;
  onClose: () => void;
}) {
  const [fullIt, setFullIt]         = useState<any | null>(null);
  const [loading, setLoading]       = useState(true);
  const [nprPerUsd, setNprPerUsd]   = useState(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const { apiClient }    = await import("@/lib/api/client");
        const { inventoryApi } = await import("@/lib/api/vendorApi");
        const [res, usdRate, allAgents] = await Promise.all([
          apiClient.get<any>(`/itineraries/${itinerary.id}`),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
        ]);
        if (cancelled) return;
        const itData = res.data;
        setFullIt(itData);
        setNprPerUsd(usdRate ?? 135);
        const selectedIds: string[] = itData?.selectedAgentIds ?? [];
        const names = (allAgents as any[])
          .filter((a: any) => selectedIds.includes(a.id))
          .map((a: any) => a.name);
        setAgentNames(names);
        const defaultOpen: Record<number, boolean> = {};
        for (let i = 0; i < 6; i++) defaultOpen[i] = true;
        setOpenSections(defaultOpen);
      } catch (_e) {
        // silently fail — empty state shown
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [itinerary.id]);

  const sections  = fullIt ? buildRichBreakdown(fullIt, nprPerUsd, agentNames) : [];
  const groupSize = fullIt?.groupSize ?? 1;
  const gitFitType = fullIt?.gitFitType ?? "NETT";
  const grandTotal = sections.reduce((s, sec) => s + sec.subtotal, 0);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />

      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-xl bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <div className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center">
                <DollarSign className="h-3.5 w-3.5 text-white" />
              </div>
              <h2 className="text-[15px] font-bold text-slate-900">Pricing Breakdown</h2>
            </div>
            <p className="text-[12px] text-slate-400 ml-8 truncate max-w-xs">{itinerary.title}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Meta strip */}
        {fullIt && (
          <div className="flex items-center flex-wrap gap-3 px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 shrink-0">
            <span><b className="text-slate-700">{fullIt.numberOfDays}</b> days</span>
            <span className="text-slate-300">·</span>
            <span><b className="text-slate-700">{groupSize}</b> PAX</span>
            <span className="text-slate-300">·</span>
            <span className={`font-bold ${gitFitType === "GIT" ? "text-green-700" : gitFitType === "FIT" ? "text-amber-600" : "text-slate-500"}`}>
              {gitFitType}
            </span>
            {agentNames.length > 0 && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-blue-600 font-semibold">Agent: {agentNames.join(", ")}</span>
              </>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-28 gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
              <p className="text-[12px] text-slate-400">Loading pricing data…</p>
            </div>
          ) : sections.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-28 text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center">
                <DollarSign className="h-6 w-6 text-slate-300" />
              </div>
              <p className="text-[13px] font-semibold text-slate-500">No pricing data yet</p>
              <p className="text-[12px] text-slate-400 max-w-xs">
                Add services to the itinerary — each one will show a full step-by-step cost breakdown here.
              </p>
            </div>
          ) : (
            sections.map((sec, idx) => (
              <SectionAccordion
                key={sec.title}
                section={sec}
                groupSize={groupSize}
                open={!!openSections[idx]}
                onToggle={() => setOpenSections(prev => ({ ...prev, [idx]: !prev[idx] }))}
              />
            ))
          )}
        </div>

        {/* Footer */}
        {!loading && sections.length > 0 && (
          <div className="shrink-0 border-t border-slate-200 px-5 py-4 bg-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold mb-0.5">Grand Total</p>
                <p className="text-[11px] text-slate-400">per person · {groupSize} PAX</p>
              </div>
              <div className="text-right">
                <p className="text-[24px] font-black text-slate-900 leading-none">{fmtUSD(grandTotal)}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">≈ ${Math.round(grandTotal)} rounded</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  label: string;
  dotClass: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}> = {
  draft: {
    label: "Draft",
    dotClass: "bg-slate-400",
    textClass: "text-slate-600",
    bgClass: "bg-slate-100",
    borderClass: "border-slate-200",
  },
  confirmed: {
    label: "Confirmed",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-700",
    bgClass: "bg-emerald-50",
    borderClass: "border-emerald-200",
  },
  cancelled: {
    label: "Cancelled",
    dotClass: "bg-red-400",
    textClass: "text-red-600",
    bgClass: "bg-red-50",
    borderClass: "border-red-200",
  },
};

// ─── Gradient palettes per trip (deterministic by title hash) ─────────────────

const CARD_PALETTES = [
  { from: "#0f4c81", to: "#1e88e5", accent: "#64b5f6" },
  { from: "#1b5e20", to: "#43a047", accent: "#a5d6a7" },
  { from: "#4a148c", to: "#8e24aa", accent: "#ce93d8" },
  { from: "#bf360c", to: "#f4511e", accent: "#ffab91" },
  { from: "#006064", to: "#00acc1", accent: "#80deea" },
  { from: "#37474f", to: "#607d8b", accent: "#b0bec5" },
];

function getPalette(title: string) {
  const idx = title.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % CARD_PALETTES.length;
  return CARD_PALETTES[idx];
}

function getDestinationIcon(destination: string) {
  const key = (destination ?? "").toLowerCase();
  if (key.includes("everest") || key.includes("annapurna") || key.includes("mustang")) return Mountain;
  if (key.includes("chitwan") || key.includes("langtang")) return TreePine;
  return Globe;
}

// ─── Skeleton card ────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-white border border-slate-100 overflow-hidden animate-pulse">
      <div className="h-36 bg-slate-200" />
      <div className="p-4 space-y-3">
        <div className="h-4 bg-slate-200 rounded-full w-3/4" />
        <div className="h-3 bg-slate-100 rounded-full w-1/2" />
        <div className="h-3 bg-slate-100 rounded-full w-2/3" />
      </div>
    </div>
  );
}

// ─── Trip card ────────────────────────────────────────────────────────────────

function TripCard({
  it,
  onOpen,
  onDelete,
  deleting,
  onClone,
  cloning,
  onBreakdown,
  selectMode,
  selected,
  onToggleSelect,
}: {
  it: Itinerary;
  onOpen: () => void;
  onDelete: (e: React.MouseEvent) => void;
  deleting: boolean;
  onClone: (e: React.MouseEvent) => void;
  cloning: boolean;
  onBreakdown: (e: React.MouseEvent) => void;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const palette = getPalette(it.title);
  const DestIcon = getDestinationIcon(it.destination ?? it.title);
  const statusCfg = STATUS_CONFIG[it.status] ?? STATUS_CONFIG.draft;
  const days = it.totalDays ?? 0;
  const nights = it.totalNights ?? 0;

  return (
    <div
      onClick={selectMode ? onToggleSelect : onOpen}
      className={cn(
        "group relative rounded-2xl bg-white border hover:shadow-xl hover:shadow-slate-200/60 transition-all duration-300 overflow-hidden cursor-pointer flex flex-col",
        selected ? "border-blue-400 ring-2 ring-blue-200" : "border-slate-100 hover:border-slate-200"
      )}
      style={{ minHeight: 260 }}
    >
      {/* Hero gradient banner */}
      <div
        className="relative h-36 flex-shrink-0 flex items-end p-4"
        style={{ background: `linear-gradient(135deg, ${palette.from} 0%, ${palette.to} 100%)` }}
      >
        {/* Decorative circles */}
        <div
          className="absolute top-4 right-4 w-20 h-20 rounded-full opacity-20"
          style={{ background: palette.accent }}
        />
        <div
          className="absolute -bottom-6 -right-4 w-28 h-28 rounded-full opacity-10"
          style={{ background: palette.accent }}
        />

        {/* Icon */}
        <div className="relative z-10 w-10 h-10 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center border border-white/20">
          <DestIcon className="h-5 w-5 text-white" />
        </div>

        {/* Status badge */}
        <div className="absolute top-3 right-3 z-10">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg border",
              statusCfg.textClass,
              statusCfg.bgClass,
              statusCfg.borderClass,
              "bg-white/90 backdrop-blur-sm"
            )}
          >
            <span className={cn("w-1.5 h-1.5 rounded-full", statusCfg.dotClass)} />
            {statusCfg.label}
          </span>
        </div>

        {/* Selection checkbox (merge mode) */}
        {selectMode ? (
          <div className="absolute top-3 left-3 z-10">
            <div
              className={cn(
                "w-7 h-7 rounded-lg flex items-center justify-center border-2 transition-colors",
                selected
                  ? "bg-blue-600 border-blue-600 text-white"
                  : "bg-white/20 border-white/60 text-transparent backdrop-blur-sm"
              )}
            >
              <Check className="h-4 w-4" />
            </div>
          </div>
        ) : (
          /* Delete + Clone buttons */
          <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
            <Can permission="itinerary.delete">
              <button
                onClick={onDelete}
                disabled={deleting}
                className="w-7 h-7 rounded-lg bg-black/20 hover:bg-red-500 text-white/60 hover:text-white opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"
                title="Delete trip"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
              </button>
            </Can>
            <Can permission="itinerary.create">
              <button
                onClick={onClone}
                disabled={cloning}
                className="w-7 h-7 rounded-lg bg-black/20 hover:bg-blue-500 text-white/60 hover:text-white opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"
                title="Clone trip"
              >
                {cloning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </Can>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 p-4 flex flex-col">
        <h3 className="text-[14px] font-bold text-slate-900 group-hover:text-blue-700 transition-colors leading-snug mb-1 line-clamp-2">
          {it.title}
        </h3>

        {it.destination && (
          <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-3">
            <MapPin className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{it.destination}</span>
          </div>
        )}

        <div className="mt-auto space-y-1.5">
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <User className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            <span className="truncate" title={it.createdByName ?? undefined}>
              {it.createdByName || "—"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <Clock className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            <span>
              {days} day{days !== 1 ? "s" : ""} · {nights} night{nights !== 1 ? "s" : ""}
            </span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50">
        <button
          onClick={(e) => { if (selectMode) { e.stopPropagation(); return; } onBreakdown(e); }}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-blue-700 hover:bg-blue-50 px-2 py-1 rounded-lg transition-all"
          title="View pricing breakdown"
        >
          <DollarSign className="h-3 w-3" />
          Pricing
        </button>
        <div className="flex items-center gap-1 text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="text-[11px] font-semibold">{selectMode ? (selected ? "Selected" : "Select") : "Open"}</span>
          {!selectMode && <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </div>
    </div>
  );
}

// ─── New trip card ─────────────────────────────────────────────────────────────

function NewTripCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group rounded-2xl border-2 border-dashed border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50/40 transition-all duration-300 flex flex-col items-center justify-center gap-3 min-h-[260px]"
    >
      <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center transition-colors duration-300">
        <Plus className="h-6 w-6 text-slate-400 group-hover:text-blue-600 transition-colors duration-300" />
      </div>
      <div className="text-center">
        <p className="text-[13px] font-bold text-slate-500 group-hover:text-blue-700 transition-colors">
          New trip
        </p>
        <p className="text-[12px] text-slate-400 mt-0.5">Start planning</p>
      </div>
    </button>
  );
}

// ─── Merge itineraries modal ─────────────────────────────────────────────────

function MergeItinerariesModal({
  selectedItems,
  onClose,
  onMerged,
}: {
  selectedItems: Itinerary[];
  onClose: () => void;
  onMerged: (merged: Itinerary) => void;
}) {
  const [order, setOrder] = useState<Itinerary[]>(selectedItems);
  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const move = (index: number, dir: -1 | 1) => {
    setOrder((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const totalDays = order.reduce((sum, it) => sum + (it.numberOfDays ?? it.totalDays ?? 0), 0);

  const handleMerge = async () => {
    setMerging(true);
    setError(null);
    try {
      const merged = await itineraryApi.mergeItineraries({
        itineraryIds: order.map((it) => it.id),
        title: title.trim() || undefined,
        destination: destination.trim() || undefined,
      });
      onMerged(merged);
    } catch (err: any) {
      setError(err?.response?.data?.message || "Couldn't merge these itineraries. Please try again.");
      setMerging(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center">
              <GitMerge className="h-4 w-4 text-blue-600" />
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-slate-900">Merge trips</h3>
              <p className="text-[11px] text-slate-400">
                {order.length} trips · {totalDays} day{totalDays !== 1 ? "s" : ""} combined
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label className="text-[11px] font-semibold text-slate-500 mb-1 block">
              Day order (drag isn't needed — use the arrows)
            </label>
            <div className="space-y-1.5">
              {order.map((it, idx) => (
                <div
                  key={it.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2"
                >
                  <span className="flex-shrink-0 w-5 h-5 rounded-md bg-slate-200 text-slate-600 text-[10px] font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-slate-800 truncate">{it.title}</p>
                    <p className="text-[10px] text-slate-400">
                      {it.numberOfDays ?? it.totalDays ?? 0} day{(it.numberOfDays ?? it.totalDays ?? 0) !== 1 ? "s" : ""}
                      {it.destination ? ` · ${it.destination}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col">
                    <button
                      onClick={() => move(idx, -1)}
                      disabled={idx === 0}
                      className="text-slate-400 hover:text-slate-700 disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => move(idx, 1)}
                      disabled={idx === order.length - 1}
                      className="text-slate-400 hover:text-slate-700 disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-500 mb-1 block">
              Title <span className="text-slate-300 font-normal">(optional — auto-generated if left blank)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={order.map((o) => o.title).join(" + ")}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-500 mb-1 block">
              Destination <span className="text-slate-300 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Auto-generated from source trips"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
            />
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            This creates a brand-new draft trip with every selected trip's days combined in the order above.
            None of the original trips are changed or deleted.
          </p>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-100 text-[12px] text-red-600 px-3 py-2">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50/50">
          <button
            onClick={onClose}
            disabled={merging}
            className="h-9 px-4 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleMerge}
            disabled={merging || order.length < 2}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[13px] font-semibold transition-colors"
          >
            {merging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitMerge className="h-3.5 w-3.5" />}
            Merge {order.length} trips
          </button>
        </div>
      </div>
    </div>
  );
}

/** Trips fetched per "Load more" click. 24 divides evenly into the 1/2/3/4-column grid. */
const PAGE_SIZE = 24;

export default function AllItinerariesPage() {
  const router = useRouter();
  const { selectedFyId, setSelectedFyId } = useFiscalYear();
  const [items, setItems] = useState<Itinerary[]>([]);
  // `loading` = first load / fiscal-year switch (skeleton). `refreshing` = a new search or
  // status tab while the current list stays on screen (dimmed) so typing never flashes.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState<ItineraryStatusCounts | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  // Bumped on every fresh fetch so a slow, superseded response can never overwrite newer data.
  const requestRef = useRef(0);
  const lastFyRef = useRef<string | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [cloning, setCloning] = useState<string | null>(null);
  const [breakdownIt, setBreakdownIt] = useState<Itinerary | null>(null);

  // ── Merge trips ─────────────────────────────────────────────────────────────
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showMergeModal, setShowMergeModal] = useState(false);

  const toggleMergeMode = () => {
    setMergeMode((prev) => !prev);
    setSelectedIds(new Set());
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMerged = (merged: Itinerary) => {
    setShowMergeModal(false);
    setMergeMode(false);
    setSelectedIds(new Set());
    router.push(`/itinerary/plan/${merged.id}`);
  };

  // Search is applied by the server now (only a page of trips is in memory), so wait for a
  // short pause in typing before asking. Clearing the box applies immediately.
  useEffect(() => {
    if (!search.trim()) { setDebouncedSearch(""); return; }
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  // First page — runs on mount and whenever the fiscal year, search or status tab changes.
  // Fetches one extra row: if it comes back, there is another page (no separate count query).
  useEffect(() => {
    const reqId = ++requestRef.current;
    const fyChanged = lastFyRef.current !== selectedFyId;
    lastFyRef.current = selectedFyId;
    if (fyChanged) setLoading(true);
    else setRefreshing(true);
    setLoadingMore(false);
    setLoadMoreError(false);

    itineraryApi
      .list({
        search: debouncedSearch || undefined,
        status: status || undefined,
        fiscalYearId: selectedFyId || undefined,
        limit: PAGE_SIZE + 1,
        offset: 0,
      })
      .catch(() => [] as Itinerary[])
      .then((data) => {
        if (reqId !== requestRef.current) return;
        setItems(data.slice(0, PAGE_SIZE));
        setHasMore(data.length > PAGE_SIZE);
        setLoading(false);
        setRefreshing(false);
      });
  }, [selectedFyId, debouncedSearch, status]);

  // Tab badges + header total (whole-fiscal-year numbers, independent of search/status).
  useEffect(() => {
    let cancelled = false;
    itineraryApi
      .statusCounts(selectedFyId || undefined)
      .then((c) => { if (!cancelled) setCounts(c); })
      .catch(() => { if (!cancelled) setCounts(null); });
    return () => { cancelled = true; };
  }, [selectedFyId]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const reqId = requestRef.current;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const data = await itineraryApi.list({
        search: debouncedSearch || undefined,
        status: status || undefined,
        fiscalYearId: selectedFyId || undefined,
        limit: PAGE_SIZE + 1,
        offset: items.length,
      });
      if (reqId !== requestRef.current) return;
      // De-dupe by id in case trips were added/removed between clicks.
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...data.slice(0, PAGE_SIZE).filter((i) => !seen.has(i.id))];
      });
      setHasMore(data.length > PAGE_SIZE);
    } catch {
      if (reqId === requestRef.current) setLoadMoreError(true);
    } finally {
      if (reqId === requestRef.current) setLoadingMore(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this itinerary?")) return;
    setDeleting(id);
    const removed = items.find((i) => i.id === id);
    await itineraryApi.remove(id).catch(() => null);
    setItems((prev) => prev.filter((i) => i.id !== id));
    // Keep the badges in step without refetching.
    setCounts((prev) => {
      if (!prev || !removed) return prev;
      const next = { ...prev, total: Math.max(0, prev.total - 1) };
      if (removed.status === "draft" || removed.status === "confirmed" || removed.status === "cancelled") {
        next[removed.status] = Math.max(0, next[removed.status] - 1);
      }
      return next;
    });
    setDeleting(null);
  };

  // "Clone this trip" — makes an independent copy (see
  // ItineraryService#duplicateItinerary on the backend) and lands the
  // office straight on the plan editor for the new copy, same as merge.
  const handleClone = async (id: string) => {
    setCloning(id);
    const cloned = await itineraryApi.duplicate(id).catch(() => null);
    setCloning(null);
    if (cloned) router.push(`/itinerary/plan/${cloned.id}`);
  };

  // Search + status are applied server-side, so what's loaded is already the filtered list.
  const filtered = items;

  const selectedItems = filtered.filter((it) => selectedIds.has(it.id));

  // Badges come from the server (the loaded page is only part of the list); until they
  // arrive, fall back to counting what's loaded.
  const STATUS_TABS = [
    { value: "", label: "All", count: counts?.total ?? items.length },
    { value: "draft", label: "Draft", count: counts?.draft ?? items.filter((i) => i.status === "draft").length },
    { value: "confirmed", label: "Confirmed", count: counts?.confirmed ?? items.filter((i) => i.status === "confirmed").length },
    { value: "cancelled", label: "Cancelled", count: counts?.cancelled ?? items.filter((i) => i.status === "cancelled").length },
  ];

  // Total matching the current tab (unknown while a search is active — the server only counts per status).
  const matchingTotal = debouncedSearch
    ? null
    : counts
      ? (status === "draft" || status === "confirmed" || status === "cancelled" ? counts[status] : counts.total)
      : null;

  // Build the cards once per real change. Clicking "Load more" (loadingMore flipping) re-renders
  // the page, but unchanged cards keep the same element and React skips them — so appending
  // the next batch doesn't re-render the ones already on screen.
  const tripCards = useMemo(
    () =>
      filtered.map((it) => (
        <TripCard
          key={it.id}
          it={it}
          onOpen={() => router.push(`/itinerary/plan/${it.id}`)}
          onDelete={(e) => { e.stopPropagation(); handleDelete(it.id); }}
          deleting={deleting === it.id}
          onClone={(e) => { e.stopPropagation(); handleClone(it.id); }}
          cloning={cloning === it.id}
          onBreakdown={(e) => { e.stopPropagation(); setBreakdownIt(it); }}
          selectMode={mergeMode}
          selected={selectedIds.has(it.id)}
          onToggleSelect={() => toggleSelected(it.id)}
        />
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, deleting, cloning, mergeMode, selectedIds],
  );

  return (
    <div className="min-h-screen bg-[#f7f8fc] font-sans">
      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            {/* Brand + title */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center flex-shrink-0">
                <Compass className="h-4 w-4 text-white" />
              </div>
              <div>
                <h1 className="text-[18px] font-bold text-slate-900 leading-tight tracking-tight">
                  My trips
                </h1>
                <p className="text-[11px] text-slate-400 leading-tight">
                  {loading
                    ? "Loading…"
                    : mergeMode
                    ? `${selectedIds.size} selected`
                    : (() => {
                        const n = counts?.total ?? items.length;
                        return `${n}${counts || !hasMore ? "" : "+"} trip${n !== 1 ? "s" : ""} planned`;
                      })()}
                </p>
              </div>
            </div>

            {/* Fiscal Year + Search + new trip */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trip, consultant or agent…"
                  title="Search by trip title, destination, travel consultant or agent"
                  className="w-64 h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <Can permission="itinerary.merge">
                <button
                  onClick={toggleMergeMode}
                  className={cn(
                    "inline-flex items-center gap-2 h-9 px-4 rounded-xl text-[13px] font-semibold transition-colors",
                    mergeMode
                      ? "bg-slate-900 text-white hover:bg-slate-800"
                      : "border border-slate-200 text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <GitMerge className="h-4 w-4" />
                  {mergeMode ? "Cancel merge" : "Merge trips"}
                </button>
              </Can>

              {!mergeMode && (
                <Can permission="itinerary.create">
                  <button
                    onClick={() => router.push("/itinerary")}
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                    New trip
                  </button>
                </Can>
              )}
            </div>
          </div>

          {/* Status tabs */}
          <div className="flex items-center gap-0.5 mt-4">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value || "all"}
                onClick={() => setStatus(tab.value)}
                className={cn(
                  "inline-flex items-center gap-2 h-8 px-3.5 rounded-lg text-[12px] font-semibold transition-all",
                  status === tab.value
                    ? "bg-slate-900 text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "text-[10px] font-bold rounded-md px-1.5 py-0.5 min-w-[18px] text-center",
                    status === tab.value
                      ? "bg-white/20 text-white"
                      : "bg-slate-200 text-slate-500"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Merge selection toolbar ── */}
      {mergeMode && (
        <div className="sticky top-[125px] z-10 bg-blue-600 text-white">
          <div className="max-w-6xl mx-auto px-6 py-2.5 flex items-center justify-between gap-3">
            <p className="text-[12px] font-medium">
              Select 2 or more trips to merge into one new trip.
              {selectedIds.size > 0 && ` ${selectedIds.size} selected.`}
            </p>
            <button
              onClick={() => setShowMergeModal(true)}
              disabled={selectedIds.size < 2}
              className="inline-flex items-center gap-2 h-8 px-3.5 rounded-lg bg-white text-blue-700 disabled:bg-white/40 disabled:text-white/70 disabled:cursor-not-allowed text-[12px] font-bold transition-colors"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Merge selected
            </button>
          </div>
        </div>
      )}

      {/* ── Content ── */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        {loading || (refreshing && filtered.length === 0) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : filtered.length === 0 && !search && !status ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <div className="w-20 h-20 rounded-3xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-6">
              <Globe className="h-10 w-10 text-blue-400" />
            </div>
            <h3 className="text-[18px] font-bold text-slate-800 mb-2">No trips yet</h3>
            <p className="text-[13px] text-slate-400 max-w-xs mb-6 leading-relaxed">
              Create your first trip and start planning your next adventure.
            </p>
            <Can permission="itinerary.create">
              <button
                onClick={() => router.push("/itinerary")}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold transition-colors"
              >
                <Plus className="h-4 w-4" />
                Plan your first trip
              </button>
            </Can>
          </div>
        ) : filtered.length === 0 ? (
          /* No results */
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Search className="h-10 w-10 text-slate-300 mb-4" />
            <h3 className="text-[16px] font-bold text-slate-700 mb-1">No trips match</h3>
            <p className="text-[13px] text-slate-400">Try a different search or filter.</p>
          </div>
        ) : (
          <>
            <div
              className={cn(
                "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 transition-opacity duration-150",
                refreshing && "opacity-50",
              )}
            >
              {/* New trip card */}
              {!mergeMode && (
                <Can permission="itinerary.create">
                  <NewTripCard onClick={() => router.push("/itinerary")} />
                </Can>
              )}

              {tripCards}
            </div>

            {/* Load more */}
            <div className="flex flex-col items-center gap-3 mt-8">
              <p className="text-[12px] text-slate-400">
                Showing {filtered.length}
                {matchingTotal !== null && matchingTotal >= filtered.length ? ` of ${matchingTotal}` : hasMore ? "+" : ""}{" "}
                trip{filtered.length !== 1 ? "s" : ""}
              </p>
              {hasMore && (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore || refreshing}
                  className="inline-flex items-center justify-center gap-2 h-10 min-w-[160px] px-5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {loadingMore ? (
                    <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…</>
                  ) : (
                    <><ChevronDown className="h-3.5 w-3.5" /> Load more</>
                  )}
                </button>
              )}
              {loadMoreError && (
                <p className="text-[12px] text-rose-500">Couldn&apos;t load more trips. Please try again.</p>
              )}
            </div>
          </>
        )}
      </div>
      <div>
        {/* Pricing breakdown drawer */}
        {breakdownIt && (
          <PricingBreakdownDrawer
            itinerary={breakdownIt}
            onClose={() => setBreakdownIt(null)}
          />
        )}
        {/* Merge trips modal */}
        {showMergeModal && (
          <MergeItinerariesModal
            selectedItems={selectedItems}
            onClose={() => setShowMergeModal(false)}
            onMerged={handleMerged}
          />
        )}
      </div>
    </div>
  );
}