// ─────────────────────────────────────────────────────────────────────────────
// Backend mirror of frontend/app/(dashboard)/itinerary/components/ResolvePricing.ts
//
// This is the SAME per-pax-tier pricing engine the office sees on the
// Itinerary → Pricing page (PricingSheet.tsx) and on a booking's Cost Breakdown
// tab, copied verbatim (only the Partner Inbound import path differs) so the PDF
// generator (ItineraryPdfService) computes the exact same "01 Paying Pax Group /
// 02 Paying Pax Group / ..." land-package figures as the sheet's green Total row.
// The file has zero framework dependencies (no React, no browser APIs), so it
// can be copied as-is — keep the two copies in sync if either changes.
// See land-package-pricing.util.ts for the piece that actually walks an
// itinerary's days and calls into this file, mirroring PricingSheet's
// buildPricing().
// ─────────────────────────────────────────────────────────────────────────────

// Partner Inbound day-item pricing (per-pax-size base price × (1 + margin %)).
// Pure helpers with no imports of their own, so no circular dependency.
import {
  isPartnerInboundSelection,
  getPaxPrice,
  getSingleSupplement,
  buildPartnerInboundPricing,
} from './partner-inbound.util';

export function toUSD(
  value: number,
  currency?: string | null,
  nprPerUsd?: number | null,
): number {
  if (!value) return 0;
  if (currency?.toUpperCase() === "NPR") {
    const rate = nprPerUsd && nprPerUsd > 0 ? nprPerUsd : 134;
    return value / rate;
  }
  return value;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared types
// ─────────────────────────────────────────────────────────────────────────────

export type GitFitType = "git" | "fit" | "nett";

/**
 * Minimal shape of an Inventory Setup → Package Basis entry needed for
 * pricing. Sourced from `PackageBasis` (lib/api/inventory.ts) — kept as a
 * separate, narrower type here so ResolvePricing.ts doesn't need to import
 * the full inventory API module.
 */
export interface PackageBasisLite {
  name: string;
  isGroup?: boolean;
  paxSize?: number | null;
  minPaxSize?: number | null;
}


export interface RoomPriceLine {
  roomTypeName: string;
  capacity:     number;
  nett:         number; // raw vendor currency (NPR or USD) — same base as AgentTab calcAgentPrice
  fit:          number; // raw vendor currency
  git:          number; // raw vendor currency
}

/** One row from the guide service pricing table: a pax count → USD price mapping */
export interface GuidePaxRate {
  pax:      number;   // number of people this rate is for
  totalUsd: number;   // price in USD for that pax count
}

/** Stored as `sel._pricing` on every selection object */
export type SelectionPricing =
  | { type: "hotel";     roomPrices: Record<string, RoomPriceLine>; nprPerUsd: number; vendorCurrency: string }
  | { type: "transport"; pricePerVehicle: number; vehicleCap: number | null; isReserved: boolean; agentPricePerVehicle?: number | null; allRates?: VehicleRate[]; nprPerUsd?: number;
      // Local Transport group (LOCAL_VEHICLE partnerType) only — the
      // selected rate's partner type and which of its two totals
      // (per-person vs per-reservation) is currently in effect, plus both
      // raw totals so the UI can show/preview either option.
      partnerType?: string | null; localPricingMode?: "per_person" | "reservation"; perPersonPriceRaw?: number | null; reservationPriceRaw?: number | null }
  | { type: "airline";   pricePerPerson: number; airlineType?: "local" | "foreigner" | "international" | "charter"; isManualPrice?: boolean; indicativePricePerPerson?: number;
      // International / Charter only — `pricePerPerson` above is always the TOTAL
      // (basePricePerPerson + marginPerPerson) actually used everywhere
      // pricing is calculated (costing, the Pricing Sheet, verify, the PDF),
      // exactly like before margin support existed. basePricePerPerson/
      // marginPerPerson are kept alongside it purely so the fare editor and
      // any cost breakdown can show the two figures that were added
      // together, rather than only the combined total.
      basePricePerPerson?: number; marginPerPerson?: number }
  | { type: "guide";     pricePerGuide: number; maxCapacity: number | null; paxRates?: GuidePaxRate[]; agentPaxRates?: Record<string, GuidePaxRate[]>; agentPricePerGuide?: Record<string, number> }
  | { type: "permit";    pricePerPerson: number; agentPrices?: Record<string, number> }
  | { type: "activity";  pricePerPerson: number }
  | { type: "activitySupplier"; pricePerPerson: number; agentPricePerPerson: number | null; agentPrices?: Record<string, number> };

// ─────────────────────────────────────────────────────────────────────────────
// Build pricing snapshot at add-time
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called in handleItemSelected for every type.
 *
 * @param nprPerUsd     Pass `await inventoryApi.getUSDRate()` here.
 *                      Store it on the itinerary/page state and reuse it —
 *                      don't fetch per item.
 * @param vatPercentage Guide/staff only — current VAT % from Settings →
 *                      Financial Policy. Applied on top of the marked-up
 *                      guide/staff day rate, same as the Service Detail page.
 */
export function buildSelectionPricing(
  type: "hotel" | "transport" | "airline" | "guide" | "permit" | "activity" | "activitySupplier",
  sel: any,
  rawApiData: any,
  nprPerUsd?: number | null,
  vatPercentage?: number | null,
): SelectionPricing {
  switch (type) {
    case "hotel":     return buildHotelPricing(sel, nprPerUsd);
    case "transport": return buildTransportPricing(sel, rawApiData, nprPerUsd);
    case "airline":   return buildAirlinePricing(sel, rawApiData, nprPerUsd);
    case "guide":     return buildGuidePricing(rawApiData, nprPerUsd, vatPercentage);
    case "permit":    return buildPermitPricing(rawApiData, nprPerUsd);
    case "activity":  return buildActivityPricing(rawApiData);
    case "activitySupplier": return buildActivitySupplierPricing(rawApiData, nprPerUsd);
  }
}

// ── Hotel ──────────────────────────────────────────────────────────────────

/**
 * Extracts roomTypeName → {nett, fit, git} (all USD) from the active season.
 *
 * Currency resolution order:
 *   1. sel.vendorCurrency  — currency the vendor rates are stored in
 *   2. sel.currency        — fallback on the selection itself
 *   3. "NPR"               — hard fallback (Nepali hotels almost always NPR)
 *
 * Call this both at add-time AND whenever room assignment / season changes.
 */
export function buildHotelPricing(
  sel: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "hotel" }> {
  const vendorCurrency: string = (sel.vendorCurrency ?? sel.currency ?? "NPR").toUpperCase();
  const rate = nprPerUsd ?? sel._nprPerUsd ?? 134;

  const inventory: any[] = sel.hotelInventory ?? [];
  const activeInv        = inventory.find((s: any) => s.name === sel.selectedInventoryName) ?? inventory[0];
  const seasons: any[]   = activeInv?.seasons ?? [];
  const activeSeason     = seasons.find((s: any) => s.name === sel._selectedSeasonName) ?? seasons[0];
  const roomTypes: any[] = activeSeason?.roomTypes ?? [];

  const roomPrices: Record<string, RoomPriceLine> = {};

  for (const rt of roomTypes) {
    const key = rt.roomTypeName;

    // Store raw vendor-currency values — identical base to AgentTab's calcAgentPrice(nett, markup).
    // USD conversion + markup are applied together in hotelCostPerPax so the
    // agent selling price matches exactly: ceil(nettNPR * (1 + markup%)) / nprPerUsd
    roomPrices[key] = {
      roomTypeName: key,
      capacity:     rt.capacity ?? 2,
      nett:         extractRecordValue(rt.nettPayable, key),
      fit:          extractRecordValue(rt.fit,         key),
      git:          extractRecordValue(rt.git,         key),
    };
  }

  // Fallback: no season room types -> try flat rooms array
  if (Object.keys(roomPrices).length === 0) {
    for (const r of sel.rooms ?? []) {
      roomPrices[r.roomTypeName] = {
        roomTypeName: r.roomTypeName,
        capacity:     r.capacity ?? 2,
        nett:         r.nettPayable ?? 0,
        fit:          r.fitPrice    ?? 0,
        git:          r.gitPrice    ?? 0,
      };
    }
  }

  return { type: "hotel", roomPrices, nprPerUsd: rate, vendorCurrency };
}

function extractRecordValue(record: Record<string, any> | undefined | null, key: string): number {
  if (!record) return 0;
  if (record[key] != null) return Number(record[key]);
  const first = Object.values(record)[0];
  return first != null ? Number(first) : 0;
}

// ── Transport ──────────────────────────────────────────────────────────────

/** One vehicle type's rate entry as stored in allVehicleRates */
export interface VehicleRate {
  vehicleTypeId:   string;
  vehicleTypeName: string;
  _inventoryCap:   number | null;
  totalUsd:        number;
  reservationTotalUsd?: number | null;
  agentTotalUsd?:  number | null;
  // Raw matrix inputs — same fields the Service Detail → Agent tab reads
  // (see resolveTransportNettUsd in ServiceAgentTab.tsx). Needed here so the
  // itinerary costing can derive the agent "nett" the same way the Agent tab
  // does, rather than applying markup on top of totalUsd/reservationTotalUsd
  // (which already has the group/partner margin baked in).
  baseRate?:      number | null;
  vehicleMarkup?: number | null;
  partnerMargin?: number | null;
  partnerType?:   string | null;
  km?:            number | null;
  // LOCAL_VEHICLE (Local Transport group) — priced either per person or as a
  // flat per-reservation total, chosen at itinerary selection time. Both
  // totals are always stored on the rate; which one is used is decided by
  // the selection's `localPricingMode`.
  perPersonTotalUsd?:   number | null;
}

/**
 * Agent "nett" for a transport vehicle rate — mirrors
 * ServiceAgentTab.tsx's resolveTransportNettUsd EXACTLY:
 *   nettNpr = baseRate × vehicleMarkup × km   (no partnerMargin/group markup)
 *   nett    = ceil(nettNpr / nprPerUsd)
 *
 * Do NOT substitute totalUsd/reservationTotalUsd here — those already include
 * partnerMargin (the matrix formula is
 * totalNpr = baseRate × vehicleMarkup × km × (1 + partnerMargin / 100)),
 * so using them as the agent-markup base would double-apply the group markup
 * and produce a different figure than the Agent tab shows for the same vendor.
 */
export function resolveTransportAgentNettUsd(
  rate: Pick<VehicleRate, "baseRate" | "vehicleMarkup" | "partnerType" | "km"> | null | undefined,
  nprPerUsd: number | null | undefined,
): number {
  const base = Number(rate?.baseRate ?? 0);
  if (!base || !nprPerUsd || nprPerUsd <= 0) return 0;
  const vehicleMult = Number(rate?.vehicleMarkup ?? 1) || 1;
  const km = rate?.partnerType === "RATE_WITH_KM" ? (rate?.km && rate.km > 0 ? Number(rate.km) : 1) : 1;
  const nettNpr = base * vehicleMult * km;
  return Math.ceil(nettNpr / nprPerUsd);
}

/**
 * Given vehicle rates sorted ascending by capacity, pick the vehicle(s)
 * needed to cover `vehicleSelectionPax` people:
 *   - If a single vehicle fits everyone, return just that one (smallest that fits).
 *   - Otherwise greedily combine vehicles (largest-first) until everyone is covered.
 *
 * This is the exact selection rule used for every pax column in the pricing
 * sheet (see transportCostPerPax below) — extracted here so the Day
 * Accordion's vehicle checklist (computeAutoFitVehicleTypeIds) can mirror it
 * precisely instead of drifting out of sync with the costing logic.
 */
export function pickVehiclesForPax(
  sortedAsc: VehicleRate[],
  vehicleSelectionPax: number,
): VehicleRate[] {
  if (!sortedAsc.length) return [];

  const fits = sortedAsc.filter((r) => (r._inventoryCap ?? 0) >= vehicleSelectionPax);
  if (fits.length > 0) return [fits[0]];

  const descSorted = [...sortedAsc].reverse();
  let remaining = vehicleSelectionPax;
  const picked: VehicleRate[] = [];
  while (remaining > 0) {
    const candidate =
      descSorted.find((r) => (r._inventoryCap ?? 0) <= remaining) ??
      descSorted[descSorted.length - 1];
    picked.push(candidate);
    remaining -= candidate._inventoryCap ?? 1;
  }
  return picked;
}

/**
 * Computes every vehicleTypeId that the auto-fit algorithm would select
 * across the full 1..groupSize pax range (mirroring transportCostPerPax's
 * per-column logic exactly, tour-leader seats included). Used by the Day
 * Accordion's transport item editor so the checklist shown to the user
 * reflects every vehicle type actually used for pricing in the costing
 * sheet — not just a single "best fit for the whole group" vehicle.
 */
export function computeAutoFitVehicleTypeIds(
  rates: VehicleRate[],
  groupSize: number,
  tourLeaderCount: number = 0,
): string[] {
  const ratesWithCap = (rates ?? []).filter((r) => r._inventoryCap != null && r._inventoryCap > 0);
  if (!ratesWithCap.length) return [];

  const sorted = [...ratesWithCap].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));
  const used = new Set<string>();
  const maxPax = Math.max(1, Math.floor(groupSize) || 1);

  for (let pax = 1; pax <= maxPax; pax++) {
    const vehicleSelectionPax = pax + Math.max(0, tourLeaderCount || 0);
    for (const r of pickVehiclesForPax(sorted, vehicleSelectionPax)) {
      used.add(r.vehicleTypeId);
    }
  }
  return Array.from(used);
}

export function buildTransportPricing(
  sel: any,
  rawService: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "transport" }> {
  const rates: VehicleRate[] = (sel.allVehicleRates ?? rawService?.transportVendorRates ?? []) as VehicleRate[];
  const selectedId            = sel.vehicleTypeId ?? null;
  const isReserved            = sel.isReserved ?? false;

  const rate = (selectedId ? rates.find((r) => r.vehicleTypeId === selectedId) : null) ?? rates[0];

  // Local Transport group (LOCAL_VEHICLE partnerType): the vendor already
  // stores BOTH a per-person total and a flat per-reservation total on the
  // same rate row — which one applies is a per-selection choice made in the
  // Day Accordion (sel.localPricingMode), not something derived from
  // capacity like the other partner types.
  const isLocalVehicle = rate?.partnerType === "LOCAL_VEHICLE";
  const localPricingMode: "per_person" | "reservation" =
    sel.localPricingMode === "reservation" ? "reservation" : "per_person";

  const pricePerVehicle = isLocalVehicle
    ? (localPricingMode === "reservation"
        ? (rate?.reservationTotalUsd ?? 0)
        : (rate?.perPersonTotalUsd ?? rate?.totalUsd ?? 0))
    : (rate?.reservationTotalUsd ?? rate?.totalUsd ?? 0);
  const vehicleCap           = isLocalVehicle ? null : (rate?._inventoryCap ?? sel._vehicleCap ?? null);
  const agentPricePerVehicle = rate?.agentTotalUsd != null ? Number(rate.agentTotalUsd) : null;
  const resolvedNprPerUsd    = nprPerUsd ?? sel._nprPerUsd ?? 134;

  return {
    type: "transport",
    pricePerVehicle,
    vehicleCap,
    isReserved,
    agentPricePerVehicle,
    allRates: rates,
    nprPerUsd: resolvedNprPerUsd,
    partnerType: rate?.partnerType ?? null,
    localPricingMode: isLocalVehicle ? localPricingMode : undefined,
    perPersonPriceRaw: rate?.perPersonTotalUsd ?? null,
    reservationPriceRaw: rate?.reservationTotalUsd ?? null,
  };
}

/**
 * Local Transport group (LOCAL_VEHICLE) — manual rate, entered in NPR.
 *
 * Local transport often has no confirmed rate in the ERP (the rate row is
 * left empty), so the office types the rate themselves in the Day Accordion.
 * The rate is kept in NPR (the currency the office actually negotiates in) and
 * a markup % (default 20%) is added on top; the result is converted to USD
 * with the live NPR→USD rate. The USD figure is a SELLING price — markup
 * already included — and is used as-is by the Pricing Sheet / PDF.
 *
 *   Per Person mode   : `_localManualPerPersonNpr`  → NPR rate per head.
 *                       Charged per head — NEVER divided by pax size.
 *   Per Reservation   : `_localManualVehicleNpr` + `_localManualPax`
 *                       → NPR price of ONE vehicle and how many pax it carries.
 *                       As many vehicles as needed are added, then the total
 *                       is split across the paying pax.
 *   Both modes        : `_localManualMarkupPct` (blank / unset = 20%).
 *
 *   selling USD = NPR × (1 + markup / 100) ÷ nprPerUsd
 *
 * Legacy: itineraries saved before NPR support hold a USD per-vehicle price in
 * `_localManualPrice` (+ `_localManualPax`). That still works exactly as it did
 * (no markup, no conversion) until an NPR rate is entered to replace it.
 *
 * Priority (highest first):
 *   1. A per-column override typed on the Pricing Sheet (`_pricingOverrides`)
 *   2. This manual rate (NPR, or legacy USD)
 *   3. The rate stored on the service (per person / per reservation)
 */
export const LOCAL_MANUAL_DEFAULT_MARKUP_PCT = 20;

export interface LocalManualTransport {
  /** per_person: `price` is per head. per_vehicle: `price` is ONE vehicle. */
  kind: "per_person" | "per_vehicle";
  /** SELLING price in USD (markup included): per head, or per vehicle. */
  price: number;
  /** Pax one vehicle can carry (whole number >= 1). 0 for per_person. */
  cap: number;
  /** The NPR rate the office typed (before markup). null for legacy USD entries. */
  nprRate: number | null;
  /** Markup % applied on top of the NPR rate (0 for legacy USD entries). */
  markupPct: number;
  /** NPR per 1 USD used for the conversion. */
  nprPerUsd: number;
  /** True when this is an old USD-only manual price (no NPR / markup). */
  isLegacyUsd: boolean;
}

/** Markup % for a selection — unset / blank / invalid / negative → 20. */
export function getLocalManualMarkupPct(sel: any): number {
  const raw = sel?._localManualMarkupPct;
  if (raw === null || raw === undefined || raw === "") return LOCAL_MANUAL_DEFAULT_MARKUP_PCT;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : LOCAL_MANUAL_DEFAULT_MARKUP_PCT;
}

/** NPR → USD selling price, markup included. */
export function localManualNprToUsd(npr: number, markupPct: number, nprPerUsd: number): number {
  const rate = nprPerUsd > 0 ? nprPerUsd : 134;
  return (npr * (1 + markupPct / 100)) / rate;
}

export function getLocalManualTransport(
  sel: any,
  nprPerUsd?: number | null,
): LocalManualTransport | null {
  const selRate = Number(sel?._nprPerUsd);
  const rate =
    nprPerUsd != null && nprPerUsd > 0 ? nprPerUsd
    : Number.isFinite(selRate) && selRate > 0 ? selRate
    : 134;
  const markupPct = getLocalManualMarkupPct(sel);
  const cap = Math.floor(Number(sel?._localManualPax));
  const capOk = Number.isFinite(cap) && cap >= 1;
  const mode: "per_person" | "reservation" = sel?.localPricingMode === "reservation" ? "reservation" : "per_person";

  if (mode === "per_person") {
    const npr = Number(sel?._localManualPerPersonNpr);
    if (Number.isFinite(npr) && npr > 0) {
      return {
        kind: "per_person",
        price: localManualNprToUsd(npr, markupPct, rate),
        cap: 0,
        nprRate: npr,
        markupPct,
        nprPerUsd: rate,
        isLegacyUsd: false,
      };
    }
  } else {
    const npr = Number(sel?._localManualVehicleNpr);
    if (Number.isFinite(npr) && npr > 0 && capOk) {
      return {
        kind: "per_vehicle",
        price: localManualNprToUsd(npr, markupPct, rate),
        cap,
        nprRate: npr,
        markupPct,
        nprPerUsd: rate,
        isLegacyUsd: false,
      };
    }
  }

  // Legacy USD per-vehicle manual price (saved before NPR support).
  const legacy = Number(sel?._localManualPrice);
  if (Number.isFinite(legacy) && legacy > 0 && capOk) {
    return { kind: "per_vehicle", price: legacy, cap, nprRate: null, markupPct: 0, nprPerUsd: rate, isLegacyUsd: true };
  }
  return null;
}

/**
 * Manual local-transport cost for one pax column.
 *
 *  - per_person : price × pax in total, i.e. exactly `price` per head. Pax size
 *                 never divides it.
 *  - per_vehicle: as many vehicles as needed to seat everyone (ceil(seats / cap)),
 *                 each at the manual price, then the total divided by the paying
 *                 pax. e.g. 4-pax vehicle: 3 pax → 1 vehicle ÷ 3 ; 4 pax →
 *                 1 vehicle ÷ 4 ; 5 pax → 2 vehicles ÷ 5
 */
export function localManualTransportCost(
  manual: LocalManualTransport,
  pax: number,
  tourLeaderCount: number = 0,
): { seats: number; vehicles: number; total: number; perPax: number } {
  const seats = pax + Math.max(0, tourLeaderCount || 0);
  if (pax <= 0) return { seats, vehicles: 0, total: 0, perPax: 0 };
  if (manual.kind === "per_person") {
    return { seats, vehicles: 0, total: manual.price * pax, perPax: manual.price };
  }
  const vehicles = Math.max(1, Math.ceil(seats / manual.cap));
  const total = manual.price * vehicles;
  return { seats, vehicles, total, perPax: total / pax };
}

/** Short label for the itinerary item row, e.g. "Manual NPR 5,000 / person +20%". */
export function localManualSummaryLabel(sel: any): string | null {
  const markup = getLocalManualMarkupPct(sel);
  const fmt = (n: number) => `NPR ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const mode = sel?.localPricingMode === "reservation" ? "reservation" : "per_person";
  if (mode === "per_person") {
    const npr = Number(sel?._localManualPerPersonNpr);
    if (Number.isFinite(npr) && npr > 0) return `Manual ${fmt(npr)} / person +${markup}%`;
  } else {
    const npr = Number(sel?._localManualVehicleNpr);
    const cap = Math.floor(Number(sel?._localManualPax));
    if (Number.isFinite(npr) && npr > 0 && Number.isFinite(cap) && cap >= 1) {
      return `Manual ${fmt(npr)} / ${cap} pax +${markup}%`;
    }
  }
  const legacy = Number(sel?._localManualPrice);
  const cap = Math.floor(Number(sel?._localManualPax));
  if (Number.isFinite(legacy) && legacy > 0 && Number.isFinite(cap) && cap >= 1) {
    return `Manual $${legacy.toFixed(2)} / ${cap} pax`;
  }
  return null;
}

/**
 * Find the single smallest vehicle that can fit ALL pax, then divide its price by pax.
 *
 * Example: pax=10, rates = car(cap 2, $20), minivan(cap 5, $35), van(cap 10, $60)
 *   pax 1  → car     → $20 / 1  = $20.00
 *   pax 2  → car     → $20 / 2  = $10.00
 *   pax 3  → minivan → $35 / 3  = $11.67
 *   pax 4  → minivan → $35 / 4  = $8.75
 *   pax 5  → minivan → $35 / 5  = $7.00
 *   pax 6  → van     → $60 / 6  = $10.00
 *   pax 7  → van     → $60 / 7  = $8.57
 *   pax 10 → van     → $60 / 10 = $6.00
 *
 * If pax exceeds all vehicle capacities, the largest vehicle is used.
 */
function transportCostPerPax(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
  // Tour leader(s) always travel with the group — when auto-selecting which
  // vehicle fits everyone, their count is added on top of the displayed pax
  // column. The price is still divided by the real `pax` only (tour leaders
  // don't pay a per-person share here — their cost is covered separately in
  // the Tour Leader Hotel Costing section), and no extra 11th/12th pax
  // column is ever added to the sheet.
  tourLeaderCount: number = 0,
): number {
  if (pax <= 0) return 0;

  // Local Transport group: a manually entered NPR rate (+ markup) from the Day
  // Accordion takes priority over the rate stored on the service. Only
  // applies to LOCAL_VEHICLE rates (see getLocalManualTransport).
  if (pricing.partnerType === "LOCAL_VEHICLE") {
    const manual = getLocalManualTransport(sel, pricing.nprPerUsd ?? sel?._nprPerUsd);
    if (manual) return localManualTransportCost(manual, pax, tourLeaderCount).perPax;
  }

  const vehicleSelectionPax = pax + Math.max(0, tourLeaderCount || 0);

  const allRates: VehicleRate[] = pricing.allRates ?? [];

  // A user-chosen override (checked/unchecked in the Day Accordion's vehicle
  // picker) restricts which vehicle types the auto-fit algorithm is allowed
  // to choose from for this transport item. Falls back to the full rate
  // list when nothing has been manually saved yet, or if the saved ids no
  // longer match any rate (stale/edited vendor data) — never silently
  // produces zero candidates.
  const overrideIds: string[] | null =
    Array.isArray(sel?._selectedVehicleTypeIds) && sel._selectedVehicleTypeIds.length > 0
      ? sel._selectedVehicleTypeIds
      : null;
  const overriddenRates = overrideIds
    ? allRates.filter((r) => overrideIds.includes(r.vehicleTypeId))
    : null;
  const rates: VehicleRate[] = overriddenRates && overriddenRates.length > 0 ? overriddenRates : allRates;

  const ratesWithCap = rates.filter(r => r._inventoryCap != null && r._inventoryCap > 0);

  // If no multi-rate data available, fall back to original single-vehicle logic
  if (ratesWithCap.length === 0) {
    return transportCostSingleVehicle(pricing, sel, pax, selectedAgentNames, vehicleSelectionPax);
  }

  // Sort by capacity ascending so we always pick the smallest fitting vehicle
  const sorted = [...ratesWithCap].sort((a, b) => (a._inventoryCap ?? 0) - (b._inventoryCap ?? 0));

  // Resolve agent markup helper
  const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
    sel.agentPricing ?? null;
  const agentMarkupPct: number | null =
    selectedAgentNames?.length
      ? (agentPricingArr?.find(ap => selectedAgentNames.includes(ap.agent))?.markup ?? null)
      : null;

  const nprPerUsd = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;

  const effectivePrice = (r: VehicleRate): number => {
    const base = r.reservationTotalUsd ?? r.totalUsd ?? 0;
    // If agent override is on the rate itself, use it
    if (selectedAgentNames?.length && r.agentTotalUsd != null) return Number(r.agentTotalUsd);
    // Otherwise apply the agent markup using the same nett-based formula as the
    // Service Detail → Agent tab: nett = baseRate × vehicleMarkup × km (excludes
    // the group/partner margin baked into totalUsd/reservationTotalUsd), then
    // selling = ceil(nett × (1 + markup%)). Applying markup directly on `base`
    // would double-count the group margin and diverge from the Agent tab figure.
    if (agentMarkupPct != null) {
      const nett = resolveTransportAgentNettUsd(r, nprPerUsd);
      return nett > 0 ? Math.ceil(nett * (1 + agentMarkupPct / 100)) : base * (1 + agentMarkupPct / 100);
    }
    return base;
  };

  // Find the smallest vehicle whose capacity >= pax+tourLeaders (fits everyone,
  // including leaders, in one vehicle); otherwise greedily combine vehicles
  // (largest-first) until everyone is covered. Uses the same shared rule as
  // computeAutoFitVehicleTypeIds so the Day Accordion checklist and this
  // costing calculation never disagree on which vehicle(s) get used.
  const picked = pickVehiclesForPax(sorted, vehicleSelectionPax);
  const totalCost = picked.reduce((sum, r) => sum + effectivePrice(r), 0);
  return totalCost / pax;
}

/** Original single-vehicle fallback (used when allRates has no capacity data) */
function transportCostSingleVehicle(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
  vehicleSelectionPax: number = pax,
): number {
  const { pricePerVehicle, vehicleCap, isReserved } = pricing;
  const qty = sel._vehicleQty ?? 1;

  let effectivePricePerVehicle = pricePerVehicle;
  if (selectedAgentNames?.length) {
    if (pricing.agentPricePerVehicle != null) {
      effectivePricePerVehicle = pricing.agentPricePerVehicle;
    } else {
      const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null | undefined =
        sel.agentPricing ?? null;
      const matchedMarkup = agentPricingArr?.find(ap => selectedAgentNames.includes(ap.agent))?.markup ?? null;
      if (matchedMarkup != null) {
        // Match the Service Detail → Agent tab formula exactly: agent selling
        // price is ceil(nett × (1 + markup%)), where nett = baseRate ×
        // vehicleMarkup × km and EXCLUDES the group/partner margin that's
        // already baked into pricePerVehicle (reservationTotalUsd/totalUsd).
        // Applying markup on pricePerVehicle directly double-applies that
        // margin and produces a figure that doesn't match the Agent tab.
        const rates: any[] = sel.allVehicleRates ?? [];
        const selectedRate = rates.find((r: any) => r.vehicleTypeId === sel.vehicleTypeId) ?? rates[0];
        const nprPerUsd = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;
        const nett = selectedRate ? resolveTransportAgentNettUsd(selectedRate, nprPerUsd) : 0;
        effectivePricePerVehicle = nett > 0
          ? Math.ceil(nett * (1 + matchedMarkup / 100))
          : pricePerVehicle * (1 + matchedMarkup / 100); // fallback if rate data incomplete
      }
    }
  }

  // Local Transport group (LOCAL_VEHICLE partnerType): "Per Person" pricing
  // is ALREADY a per-head amount — it must not be divided across pax again
  // (that would undercharge every pax beyond the first). "Per Reservation"
  // pricing is a flat total for the whole booking, so it's split across the
  // group exactly like a reserved vehicle.
  if (pricing.partnerType === "LOCAL_VEHICLE") {
    if ((pricing.localPricingMode ?? "per_person") === "per_person") {
      return effectivePricePerVehicle * qty;
    }
    return (effectivePricePerVehicle * qty) / pax;
  }

  if (!vehicleCap) return (effectivePricePerVehicle * qty) / pax;
  if (isReserved)  return (effectivePricePerVehicle * qty) / pax;

  // Vehicle quantity needed is based on pax+tourLeaders (everyone needs a seat),
  // but the cost is still split across the real paying pax only.
  const needed = Math.ceil(vehicleSelectionPax / vehicleCap);
  return (effectivePricePerVehicle * needed) / pax;
}

// ── Airline ────────────────────────────────────────────────────────────────

function buildAirlinePricing(
  sel: any,
  rawService: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "airline" }> {
  // Determine "local" (domestic) vs "foreigner" vs "international" airline
  // type. Priority: explicit selection-time flag (set when picking from a
  // partner group / the International tile in the modal) > service's own
  // airlineV2.airlineType > service's partner group tag carried on the raw
  // service > default to "local".
  const airlineType: "local" | "foreigner" | "international" | "charter" =
    sel?._selectedAirlineType ??
    sel?.raw?._selectedAirlineType ??
    rawService?._selectedAirlineType ??
    rawService?.airlineV2?.airlineType ??
    rawService?.partnerGroupAirlineType ??
    "local";

  const sectors: any[] = rawService?.airlineV2?.sectors ?? [];
  const sector         = sectors[0];

  // Foreigner groups: priced exactly like International/Charter — a flat,
  // already-computed PER-PERSON USD fare (see calcAirlineSectorPrices /
  // buildAirlineV2ServicePayload — foreigner sectors always store their
  // fare in economySellingUSD, currency USD, never NPR). Math.ceil guards
  // against a fractional dollar slipping through from a stale/partial
  // snapshot, so the sheet always shows a whole-dollar real fare instead of
  // the old hardcoded $0.
  if (airlineType === "foreigner") {
    const foreignerPricePerPerson =
      sector?.economySellingUSD    != null && Number(sector.economySellingUSD)    > 0 ? Number(sector.economySellingUSD) :
      sector?.commissionSellingUSD != null && Number(sector.commissionSellingUSD) > 0 ? Number(sector.commissionSellingUSD) :
      0;
    return { type: "airline", pricePerPerson: Math.ceil(foreignerPricePerPerson), airlineType: "foreigner" };
  }

  // International fares fluctuate booking-to-booking, so the office can
  // type in the actual fare quoted for this itinerary — that manual figure
  // always wins over the service's stored (indicative) selling price.
  // Charter flights follow exactly the same rules as international ones
  // (custom route, USD, price + margin editable per itinerary).
  if (airlineType === "international" || airlineType === "charter") {
    // The service's own indicative price — kept on the pricing object
    // (never overwritten by a manual edit) so the "clear override" action
    // in the UI has something real to fall back to instead of $0.
    const indicativePricePerPerson = sector?.economySellingUSD != null ? Number(sector.economySellingUSD) : 0;
    const manual: number | null =
      sel?._manualPricePerPerson ?? sel?.raw?._manualPricePerPerson ?? null;
    // Margin has no "indicative" fallback of its own — it's purely an
    // office-entered add-on, so it just defaults to 0 until set.
    const margin: number = Number(sel?._marginPerPerson ?? sel?.raw?._marginPerPerson ?? 0) || 0;
    if (manual != null && manual > 0) {
      const basePricePerPerson = Number(manual);
      return {
        type: "airline", pricePerPerson: basePricePerPerson + margin, airlineType,
        isManualPrice: true, indicativePricePerPerson, basePricePerPerson, marginPerPerson: margin,
      };
    }
    // No manual fare entered yet — fall back to the service's own
    // indicative sellingUSD as a starting point (still editable in the UI).
    return {
      type: "airline", pricePerPerson: indicativePricePerPerson + margin, airlineType,
      isManualPrice: false, indicativePricePerPerson, basePricePerPerson: indicativePricePerPerson, marginPerPerson: margin,
    };
  }

  // ── Local (domestic) — priced in NPR. ─────────────────────────────────────
  // The NPR fare is the source of truth here (currency is always NPR for
  // "local" sectors — see buildAirlineV2ServicePayload). economySellingUSD
  // is only a frozen snapshot taken at save-time using whatever exchange
  // rate happened to be available then; if none was available it was saved
  // as 0 — a valid number, so checking `!= null` alone wrongly accepts that
  // 0 and skips the real NPR fare entirely. Convert the NPR fare with the
  // LIVE rate first, and only fall back to a stored USD figure if it's
  // actually a usable positive number.
  const pricePerPerson =
    sector?.economySellingNPR    != null && Number(sector.economySellingNPR)    > 0 ? toUSD(Number(sector.economySellingNPR), "NPR", nprPerUsd) :
    sector?.economySellingUSD    != null && Number(sector.economySellingUSD)    > 0 ? Number(sector.economySellingUSD) :
    sector?.commissionSellingNPR != null && Number(sector.commissionSellingNPR) > 0 ? toUSD(Number(sector.commissionSellingNPR), "NPR", nprPerUsd) :
    sector?.commissionSellingUSD != null && Number(sector.commissionSellingUSD) > 0 ? Number(sector.commissionSellingUSD) :
    0;

  return { type: "airline", pricePerPerson, airlineType: "local" };
}

/**
 * Airline cost per pax:
 *  - Foreigner groups: the resolved fare is already a PER-PERSON USD ticket
 *    price (see buildAirlinePricing) — every pax column shows the same
 *    figure, it is not divided across the group, same as International/Charter.
 *  - Local (domestic) groups: the fetched price is treated as a TOTAL for
 *    the booking, divided evenly across the group size — 2 pax → /2,
 *    3 pax → /3, and so on.
 *  - International / Charter: the fare (manually entered or indicative) is
 *    already a PER-PERSON ticket price, so every pax column shows the same
 *    figure — it is not divided across the group.
 */
function airlineCostPerPax(
  pricing: Extract<SelectionPricing, { type: "airline" }>,
  pax: number,
): number {
  if (pricing.airlineType === "foreigner") return pricing.pricePerPerson;
  if (pricing.airlineType === "international" || pricing.airlineType === "charter") return pricing.pricePerPerson;
  if (pax <= 0) return 0;
  return pricing.pricePerPerson / pax;
}

// ── Guide ──────────────────────────────────────────────────────────────────

export function buildGuidePricing(
  rawService: any,
  nprPerUsd?: number | null,
  vatPercentage?: number | null,
): Extract<SelectionPricing, { type: "guide" }> {
  const rates: any[] = rawService?.guideStaffRates ?? [];

  // Selling price for one guide/staff rate row: paymentPerDay + markup% +
  // VAT% (in that order — same as calcGuideRate / the Service Detail page),
  // then converted NPR → USD. Recomputed from the raw inputs every time
  // rather than trusting a stored totalUsd, so rows saved before VAT
  // support existed (no vatRateSnapshot) still cost correctly here — they
  // fall back to the *current* Financial Policy VAT rate. Rows saved after
  // VAT support existed use their own vatRateSnapshot instead of the live
  // rate, so a later VAT rate change doesn't retroactively alter what was
  // actually charged at save time.
  const resolveGuideSellingUsd = (r: any): number => {
    const paymentPerDay = Number(r?.paymentPerDay ?? 0);
    if (paymentPerDay <= 0) return 0;
    const markupPct   = Number(r?.markupPercentage ?? 0);
    const withMarkup   = paymentPerDay * (1 + markupPct / 100);
    const effectiveVat = Number(r?.vatRateSnapshot ?? vatPercentage ?? 0);
    const withVat       = withMarkup * (1 + effectiveVat / 100);
    return nprPerUsd && nprPerUsd > 0 ? Math.ceil(withVat / nprPerUsd) : 0;
  };

  // Build the full pax→price table from all rows that have a pax value
  const paxRates: GuidePaxRate[] = rates
    .filter(r => r.pax != null && r.pax > 0 && r.paymentPerDay > 0)
    .map(r => ({ pax: Number(r.pax), totalUsd: resolveGuideSellingUsd(r) }))
    .filter(r => r.totalUsd > 0)
    .sort((a, b) => a.pax - b.pax);

  // pricePerGuide: used as fallback when no paxRates exist — take the first rate's selling price
  const fallbackRate = rates[0];
  const pricePerGuide = fallbackRate ? resolveGuideSellingUsd(fallbackRate) : 0;

  // ── Agent-specific pricing ──────────────────────────────────────────────
  // Mirrors the Service Detail → Agent tab's AgentGuideSection EXACTLY:
  //   nett    = pure paymentPerDay (excludes this service's own group markup),
  //             converted to USD and rounded to 2dp
  //   selling = ceil(nett × (1 + agent markup%) × (1 + VAT%))
  //   VAT%    = the row's own vatRateSnapshot, else the current Financial Policy
  //             VAT (same rule resolveGuideSellingUsd uses for the standard price)
  // Built once per agent configured on this guide service's Agent tab, so
  // costing can pick the itinerary's selected agent's own pax-rate table and
  // run it through the exact same guidesNeeded/overflow math used for the
  // standard (non-agent) price in guideCostPerPax.
  const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
    rawService?.agentPricing ?? null;

  let agentPaxRates: Record<string, GuidePaxRate[]> | undefined;
  let agentPricePerGuide: Record<string, number> | undefined;

  if (agentPricingArr?.length && rates.length > 0) {
    agentPaxRates = {};
    agentPricePerGuide = {};
    for (const ap of agentPricingArr) {
      const markupPct = Number(ap.markup ?? 0);

      const rowsForAgent: GuidePaxRate[] = rates
        .filter(r => r.pax != null && r.pax > 0)
        .map(r => {
          const nett = resolveGuideAgentNettUsd(Number(r.paymentPerDay ?? 0), nprPerUsd);
          const vatPct = Number(r?.vatRateSnapshot ?? vatPercentage ?? 0);
          return { pax: Number(r.pax), totalUsd: calcGuideAgentSellingUsd(nett, markupPct, vatPct) };
        })
        .filter(r => r.totalUsd > 0)
        .sort((a, b) => a.pax - b.pax);
      if (rowsForAgent.length > 0) agentPaxRates[ap.agent] = rowsForAgent;

      const fallbackNett = resolveGuideAgentNettUsd(Number(fallbackRate?.paymentPerDay ?? 0), nprPerUsd);
      const fallbackVatPct = Number(fallbackRate?.vatRateSnapshot ?? vatPercentage ?? 0);
      const fallbackAgentPrice = calcGuideAgentSellingUsd(fallbackNett, markupPct, fallbackVatPct);
      if (fallbackAgentPrice > 0) agentPricePerGuide[ap.agent] = fallbackAgentPrice;
    }
  }

  return {
    type: "guide",
    pricePerGuide,
    maxCapacity: null,
    paxRates: paxRates.length > 0 ? paxRates : undefined,
    agentPaxRates,
    agentPricePerGuide,
  };
}

/**
 * Guide / staff AGENT selling price (USD): nett × (1 + agent markup%) × (1 + VAT%),
 * rounded UP once at the end. Identical to calcSellingWithVat in
 * services/components/ServiceAgentTab.tsx so the costing sheet matches the
 * Service Detail → Agent tab. round(…, 6) just strips float noise before the ceil.
 */
export function calcGuideAgentSellingUsd(
  nettUsd: number,
  markupPct: number,
  vatPct: number,
): number {
  if (!nettUsd || nettUsd <= 0) return 0;
  const raw = nettUsd * (1 + markupPct / 100) * (1 + vatPct / 100);
  return Math.ceil(Math.round(raw * 1e6) / 1e6);
}

/**
 * Agent "nett" for a guide/staff rate row — mirrors ServiceAgentTab.tsx's
 * toBaseUsd() exactly: paymentPerDay (NPR, excluding this service's own
 * group markup) converted to USD and rounded to 2dp.
 */
export function resolveGuideAgentNettUsd(
  paymentPerDay: number,
  nprPerUsd: number | null | undefined,
): number {
  if (!paymentPerDay || !nprPerUsd || nprPerUsd <= 0) return 0;
  return Math.round((paymentPerDay / nprPerUsd) * 100) / 100;
}

// ── Permit ─────────────────────────────────────────────────────────────────

/**
 * Agent "nett" for a permit rate — mirrors ServiceAgentTab.tsx's toBaseUsd()
 * EXACTLY: convert basePrice to USD first (rounded to 2dp, honoring the
 * rate's own isUsd flag), THEN apply the agent markup and ceil.
 *
 * The previous implementation applied the agent markup to basePrice BEFORE
 * converting to USD, and skipped the intermediate 2-decimal rounding step
 * the Agent tab does. That's mathematically close but not identical to
 * ceil(round(basePrice / usdRate, 2) * (1 + markup%)) — the two orders of
 * operation round differently — so the costing page could show a different
 * agent price than the Service Detail → Agent tab for the same permit.
 */
export function resolvePermitAgentNettUsd(
  basePrice: number,
  isUsd: boolean,
  nprPerUsd: number | null | undefined,
): number {
  if (isUsd) return Number(basePrice) || 0;
  if (!basePrice || !nprPerUsd || nprPerUsd <= 0) return 0;
  return Math.round((basePrice / nprPerUsd) * 100) / 100;
}

export function buildPermitPricing(
  rawService: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "permit" }> {
  const rates: any[] = rawService?.permitRates ?? [];
  const rate         = rates[0];

  // Prefer totalUsd; convert totalNpr with live rate as fallback
  const pricePerPerson =
    rate?.totalUsd != null && Number(rate.totalUsd) > 0
      ? Number(rate.totalUsd)
      : toUSD(Number(rate?.totalNpr ?? 0), "NPR", nprPerUsd);

  // Agent-specific pricing: selling = ceil(nett × (1 + agent markup%)), where
  // nett is the permit's pure base price converted to USD FIRST (see
  // resolvePermitAgentNettUsd) — matching the Service Detail → Agent tab
  // exactly, including its isUsd handling and rounding order.
  const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
    rawService?.agentPricing ?? null;

  let agentPrices: Record<string, number> | undefined;
  if (agentPricingArr?.length && rate) {
    const basePrice = Number(rate.basePrice ?? 0);
    const nett = resolvePermitAgentNettUsd(basePrice, !!rate.isUsd, nprPerUsd);
    agentPrices = {};
    for (const ap of agentPricingArr) {
      agentPrices[ap.agent] = nett > 0 ? Math.ceil(nett * (1 + (ap.markup ?? 0) / 100)) : 0;
    }
  }

  return { type: "permit", pricePerPerson, agentPrices };
}

// ── Activity ───────────────────────────────────────────────────────────────

function buildActivityPricing(
  rawActivity: any,
): Extract<SelectionPricing, { type: "activity" }> {
  return { type: "activity", pricePerPerson: Number(rawActivity?.sellingPrice ?? 0) };
}

// ── Activity Supplier ─────────────────────────────────────────────────────

/**
 * Activity Supplier pricing (vendor-based, flat — same NPR price for all pax sizes,
 * converted to USD using the live nprPerUsd rate):
 *   - sellingRate (NPR) -> USD, the plain selling price (tier-3 fallback).
 *   - agentPrices[agent] = baseRate * (1 + that agent's markup%) -> USD, computed
 *     for EVERY entry in vendor.agentPricing (the vendor's Agent tab) — not just
 *     the first one — so whichever agent the itinerary actually has selected
 *     gets its own correctly-matched price (tier-1, resolved in costPerPax).
 *   - agentPricePerPerson = the first Agent-tab entry's price, used as the
 *     generic "Agent tab pricing" fallback (tier-2) when the itinerary's
 *     selected agent doesn't match any entry on this particular supplier.
 *
 * Picks the first activityVendorRates[] entry on the vendor.
 */
export function buildActivitySupplierPricing(
  rawVendor: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "activitySupplier" }> {
  const rates: any[] = rawVendor?.activityVendorRates ?? [];
  return buildActivitySupplierRatePricing(rawVendor, rates[0], nprPerUsd);
}

/**
 * Same resolution as buildActivitySupplierPricing, but for a SPECIFIC
 * activityVendorRates[] entry rather than always defaulting to rates[0].
 * Used when the user explicitly selects one or more of a supplier's children
 * (activities) from the picker, so each selected activity gets its own
 * correctly-matched agent/selling price.
 */
export function buildActivitySupplierRatePricing(
  rawVendor: any,
  rate: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "activitySupplier" }> {
  const vendorCurrency: string = (rawVendor?.currency ?? "NPR").toUpperCase();

  const sellingPrice = Number(rate?.sellingRate ?? 0);
  const pricePerPersonRaw = toUSD(sellingPrice, vendorCurrency, nprPerUsd);
  const pricePerPerson = Math.ceil(pricePerPersonRaw);

  const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
    rawVendor?.agentPricing ?? null;

  let agentPrices: Record<string, number> | undefined;
  let agentPricePerPerson: number | null = null;

  if (agentPricingArr?.length && rate) {
    const baseRate = Number(rate.baseRate ?? 0);
    agentPrices = {};
    for (const ap of agentPricingArr) {
      const agentPrice = baseRate * (1 + (ap.markup ?? 0) / 100);
      agentPrices[ap.agent] = Math.ceil(toUSD(agentPrice, vendorCurrency, nprPerUsd));
    }
    // "Agent tab pricing" default — the first entry configured on the vendor's
    // Agent tab — used when the itinerary's selected agent isn't one of them.
    agentPricePerPerson = agentPrices[agentPricingArr[0].agent] ?? null;
  }

  return { type: "activitySupplier", pricePerPerson, agentPricePerPerson, agentPrices };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cost calculation (used by pricing page)
// ─────────────────────────────────────────────────────────────────────────────

export function costPerPax(
  pricing: SelectionPricing,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  // Pass AGENT NAMES (not IDs) — vendor agentPricing[].agent stores the name string.
  selectedAgentNames?: string[] | null,
  // Number of tour leaders accompanying the group. Used ONLY to bump the
  // pax count considered when auto-selecting which vehicle fits everyone —
  // it does NOT change the per-person division, and it has no effect on
  // hotel/airline/guide/permit/activity pricing.
  tourLeaderCount?: number | null,
  // Inventory Setup → Package Basis entries — only consulted for "hotel"
  // selections priced via assigned packages (see packageCostPerPax). Every
  // other pricing type ignores this param entirely.
  packageBases?: PackageBasisLite[] | null,
): number {
  if (pax <= 0) return 0;

  switch (pricing.type) {
    case "hotel":     return hotelCostPerPax(pricing, sel, pax, gitFitType, selectedAgentNames, packageBases);
    case "transport": return transportCostPerPax(pricing, sel, pax, selectedAgentNames, tourLeaderCount ?? 0);
    case "airline":   return airlineCostPerPax(pricing, pax);
    case "guide":     return guideCostPerPax(pricing, sel, pax, selectedAgentNames);
    case "permit":    return permitCostPerPax(pricing, selectedAgentNames);
    case "activity":  return pricing.pricePerPerson;
    case "activitySupplier":
      // Partner Inbound: price depends on the pax column (price entered for
      // that pax size, plus this item's margin %). No agent pricing applies.
      if (isPartnerInboundSelection(sel)) return getPaxPrice(sel, pax);
      return activitySupplierCostPerPax(pricing, sel, selectedAgentNames);
  }
}

/**
 * Permit: flat price for all pax sizes. Uses the agent-specific USD price
 * only if the itinerary's selected agent matches one of the permit
 * service's agentPricing[].agent entries (matched by name); otherwise falls
 * back to the standard pricePerPerson.
 */
export function permitCostPerPax(
  pricing: Extract<SelectionPricing, { type: "permit" }>,
  selectedAgentNames?: string[] | null,
): number {
  if (selectedAgentNames?.length && pricing.agentPrices) {
    for (const name of selectedAgentNames) {
      if (pricing.agentPrices[name] != null) return pricing.agentPrices[name];
    }
  }
  return pricing.pricePerPerson;
}

/**
 * Activity Supplier: flat price for all pax sizes.
 *   1. The itinerary has a selected agent AND this supplier has that same
 *      agent's price configured on its Agent tab (vendor.agentPricing,
 *      matched by name) → use that agent's specific price.
 *   2. Otherwise (no selected agent, or the selected agent doesn't match
 *      any agent configured on this supplier — e.g. itinerary has Agent A
 *      but the supplier only has Agent B's pricing) → use the plain
 *      selling price. A supplier's agent-specific pricing must never be
 *      applied for a different, unmatched agent.
 */
export function activitySupplierCostPerPax(
  pricing: Extract<SelectionPricing, { type: "activitySupplier" }>,
  sel: any,
  selectedAgentNames?: string[] | null,
): number {
  // Only use agent pricing when the itinerary's selected agent has its own
  // matching price on this supplier — never fall back to some other agent's price.
  if (selectedAgentNames?.length && pricing.agentPrices) {
    for (const name of selectedAgentNames) {
      if (pricing.agentPrices[name] != null) return pricing.agentPrices[name];
    }
  }
  return pricing.pricePerPerson;
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity Supplier PACKAGES
//
// An Activity Supplier vendor can offer packages (vendor.additionalProducts,
// unit "__package__"; same shape as hotel packages but ONE selling price per
// pricing row — `fit` = nett + markup, `git` mirrors it). On the plan page the
// user ticks one or more packages (and the pricing row(s) that apply) on the
// supplier row; that choice lives on the selection as `_assignedPackages`
// (same shape as a hotel's — see AssignedPackage).
//
// Pricing rule (mirrors hotels priced via packages):
//   • While at least one assigned package has a selected pricing row, the
//     package(s) price the supplier row INSTEAD of the single activity rate.
//   • Otherwise the row prices exactly as before (activity rate snapshot).
//
// Each package is a flat per-person USD amount for the pax column:
//   • itinerary agent matches one of the vendor's Agent-tab entries
//       → ceil(nett × (1 + agent markup %))   (same as the vendor Agent tab)
//   • otherwise → the row's selling price (`fit`, falling back to git / nett)
// Pax-size / pax-range / single / twin row selection is delegated to
// packageCostPerPax() so activity packages follow the SAME row-picking rules
// as hotel packages.
// ─────────────────────────────────────────────────────────────────────────────

/** True when this assigned package has at least one of its pricing rows selected. */
export function isPricedActivityPackage(pkg: any): boolean {
  if (!pkg || !Array.isArray(pkg.pricingRows) || !Array.isArray(pkg.selectedPricingRowIds)) return false;
  return pkg.pricingRows.some((r: any) => pkg.selectedPricingRowIds.includes(r.id));
}

/** True when the supplier selection should be priced from its assigned packages. */
export function hasPricedActivityPackages(sel: any): boolean {
  return Array.isArray(sel?._assignedPackages) && sel._assignedPackages.some(isPricedActivityPackage);
}

/** Agent markup % of the vendor's Agent-tab entry matching the itinerary's agent, else null. */
export function resolveActivityAgentMarkup(
  sel: any,
  selectedAgentNames?: string[] | null,
): { markup: number; agent: string } | null {
  if (!selectedAgentNames?.length) return null;
  const arr: Array<{ agent: string; markup: number }> | null | undefined = sel?.agentPricing;
  const hit = arr?.find((ap) => selectedAgentNames.includes(ap.agent));
  return hit ? { markup: Number(hit.markup ?? 0), agent: hit.agent } : null;
}

const ceilUsd = (v: number) => Math.ceil(v - 1e-9);

function resolveActivityNprRate(sel: any, nprPerUsd?: number | null): number {
  if (nprPerUsd && nprPerUsd > 0) return nprPerUsd;
  if (sel?._nprPerUsd && sel._nprPerUsd > 0) return sel._nprPerUsd;
  return 134;
}

/**
 * Per-person USD price of ONE pricing row of an activity package — used by
 * the plan page's package picker so what the user sees is what gets charged.
 */
export function activityPackageRowUsd(
  row: { nett: number; fit: number; git: number },
  vendorCurrency: string | null | undefined,
  nprRate: number,
  agentMarkupPct: number | null,
): number {
  const raw =
    agentMarkupPct != null
      ? Math.ceil((row.nett || 0) * (1 + agentMarkupPct / 100))
      : row.fit > 0 ? row.fit : row.git > 0 ? row.git : row.nett || 0;
  const isNpr = (vendorCurrency ?? "NPR").toUpperCase() !== "USD";
  return raw > 0 ? ceilUsd(isNpr ? raw / nprRate : raw) : 0;
}

/**
 * Per-person USD cost of one assigned package for a pax column.
 * `agentMarkupPct` non-null → agent price; null → selling price.
 */
export function activitySupplierPackageCostPerPax(
  sel: any,
  pkg: any,
  pax: number,
  agentMarkupPct: number | null,
  packageBases?: PackageBasisLite[] | null,
  nprPerUsd?: number | null,
): number {
  if (pax <= 0 || !isPricedActivityPackage(pkg)) return 0;
  const vendorCurrency: string = sel?.vendorCurrency ?? "NPR";
  const nprRate = resolveActivityNprRate(sel, nprPerUsd);

  // Agent price = ceil(nett × (1+markup%)) baked into fit/git/nett so the
  // shared row-picking logic can be reused untouched (it then runs as a plain
  // "selling price" lookup with no agent).
  const rows = (pkg.pricingRows as any[]).map((r) => {
    if (agentMarkupPct == null) return r;
    const agentPrice = r.nett > 0 ? Math.ceil(r.nett * (1 + agentMarkupPct / 100)) : 0;
    return { ...r, nett: agentPrice, fit: agentPrice, git: agentPrice };
  });

  const usd = packageCostPerPax(
    { vendorCurrency, _assignedPackages: [{ ...pkg, pricingRows: rows }] },
    pax,
    false,
    true,
    nprRate,
    null,
    packageBases ?? null,
  );
  return usd > 0 ? ceilUsd(usd) : 0;
}

export interface ActivityPackagePart {
  key: string;
  /** Package name. */
  label: string;
  /** Per-person USD for this pax column. */
  cost: number;
  /** Plain-English working for the sheet's hover tooltip. */
  lines: string[];
}

/** One part per priced assigned package, for one pax column (pricing-sheet rows). */
export function activitySupplierPackageParts(
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
  packageBases?: PackageBasisLite[] | null,
  nprPerUsd?: number | null,
): ActivityPackagePart[] {
  const assigned: any[] = Array.isArray(sel?._assignedPackages) ? sel._assignedPackages : [];
  const agent = resolveActivityAgentMarkup(sel, selectedAgentNames);
  const nprRate = resolveActivityNprRate(sel, nprPerUsd);
  const isNpr = (sel?.vendorCurrency ?? "NPR").toUpperCase() !== "USD";
  const fmt = (n: number) => `$${(Math.round(n * 100) / 100).toString()}`;

  const parts: ActivityPackagePart[] = [];
  assigned.forEach((pkg, idx) => {
    if (!isPricedActivityPackage(pkg)) return;
    const cost = activitySupplierPackageCostPerPax(sel, pkg, pax, agent ? agent.markup : null, packageBases, nprPerUsd);
    const rowLabels = (pkg.pricingRows as any[])
      .filter((r) => pkg.selectedPricingRowIds.includes(r.id))
      .map((r) => r.label)
      .filter(Boolean);
    parts.push({
      key: `package:${idx}`,
      label: String(pkg.packageName ?? "Package"),
      cost,
      lines: [
        agent
          ? `Agent Price for ${agent.agent} (matched on this supplier's Agent tab): package rate + ${agent.markup}% markup${isNpr ? `, vendor rate in NPR ÷ ${nprRate}` : ""}.`
          : `Selling Price (no matching agent configured on this supplier)${isNpr ? ` — vendor rate in NPR ÷ ${nprRate}` : ""}.`,
        rowLabels.length ? `Package rate(s) selected: ${rowLabels.join(", ")}.` : "",
        `= ${fmt(cost)} per person for ${pax} pax (per-person package rate — not divided by pax).`,
      ].filter(Boolean),
    });
  });
  return parts;
}

/**
 * activitySupplier pricing snapshot built from the assigned packages, so every
 * consumer that only understands `_pricing` (activitySupplierCostPerPax,
 * land-package totals, tour-leader costing, backend mirrors) sees the package
 * price instead of the activity rate. Evaluated at `groupSize` pax.
 */
export function buildActivitySupplierPackagePricing(
  sel: any,
  groupSize: number,
  nprPerUsd?: number | null,
  packageBases?: PackageBasisLite[] | null,
): Extract<SelectionPricing, { type: "activitySupplier" }> {
  const pax = Math.max(1, groupSize || 1);
  const assigned: any[] = (sel?._assignedPackages ?? []).filter(isPricedActivityPackage);
  const sumAt = (markup: number | null) =>
    assigned.reduce(
      (s, pkg) => s + activitySupplierPackageCostPerPax(sel, pkg, pax, markup, packageBases, nprPerUsd),
      0,
    );

  const agentPricingArr: Array<{ agent: string; markup: number }> | null = sel?.agentPricing ?? null;
  let agentPrices: Record<string, number> | undefined;
  let agentPricePerPerson: number | null = null;
  if (agentPricingArr?.length) {
    agentPrices = {};
    for (const ap of agentPricingArr) agentPrices[ap.agent] = sumAt(Number(ap.markup ?? 0));
    agentPricePerPerson = agentPrices[agentPricingArr[0].agent] ?? null;
  }
  return { type: "activitySupplier", pricePerPerson: sumAt(null), agentPricePerPerson, agentPrices };
}

/**
 * Re-syncs a supplier selection after its packages change (or when the
 * itinerary's pax / agent changes): keeps `activityName`, `_pricing` and
 * `totalUsd` consistent with `_assignedPackages` so everything downstream
 * (itinerary text, bookings, PDF, costing) shows/prices the chosen packages.
 *
 * The original activity name + rate snapshot are stashed in
 * `_rateActivityName` / `_ratePricing` and restored the moment the last
 * package is un-ticked, so a row round-trips back to exactly what it was.
 */
export function syncActivitySupplierPackages(
  sel: any,
  groupSize: number,
  nprPerUsd?: number | null,
  selectedAgentNames?: string[] | null,
): any {
  const size = Math.max(1, groupSize || 1);
  const round2 = (v: number) => Math.round((v || 0) * 100) / 100;
  const assigned: any[] = Array.isArray(sel?._assignedPackages) ? sel._assignedPackages : [];
  const hasStash = sel != null && "_rateActivityName" in sel;
  const { _rateActivityName, _ratePricing, ...rest } = sel ?? {};

  const baseName = hasStash ? _rateActivityName : (sel?.activityName ?? null);
  const basePricing = hasStash ? _ratePricing : sel?._pricing;

  if (assigned.length === 0) {
    if (!hasStash) return sel; // nothing was ever changed — leave the row untouched
    const restored: any = { ...rest, activityName: baseName ?? null, _pricing: basePricing };
    if (basePricing?.type === "activitySupplier") {
      restored.totalUsd = round2(activitySupplierCostPerPax(basePricing, restored, selectedAgentNames) * size);
    }
    return restored;
  }

  const names = assigned.map((a) => a?.packageName).filter(Boolean).join(", ");
  const out: any = {
    ...rest,
    _rateActivityName: baseName ?? null,
    _ratePricing: basePricing,
    activityName: names || baseName || null,
  };

  if (hasPricedActivityPackages(out)) {
    const pkgPricing = buildActivitySupplierPackagePricing(out, size, nprPerUsd);
    out._pricing = pkgPricing;
    out.totalUsd = round2(activitySupplierCostPerPax(pkgPricing, out, selectedAgentNames) * size);
  } else {
    // Packages ticked but no pricing row chosen yet — keep pricing on the rate.
    out._pricing = basePricing;
    if (basePricing?.type === "activitySupplier") {
      out.totalUsd = round2(activitySupplierCostPerPax(basePricing, out, selectedAgentNames) * size);
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Materialize pricing onto raw selection fields
// ─────────────────────────────────────────────────────────────────────────────
//
// Every selection is created with its price field (totalPrice / sellingPrice /
// totalNpr+totalUsd / room.nettPayable) hardcoded to 0 (see DayAccordion's
// "add item" handlers) — the REAL price only ever gets computed live, on
// screen, via costPerPax()/buildHotelPricing() etc. above. Nothing ever
// writes that computed number back onto the selection itself.
//
// That's a problem the moment anything downstream reads those raw fields
// directly instead of recomputing pricing itself — e.g. a Booking's frozen
// itinerarySnapshot, calculateItineraryCosting() (backend), or the
// Department Dashboard tables — they all see 0 (or a stale/partial number)
// instead of the actual price shown on this itinerary.
//
// Call this right before persisting itinerary.days (see
// itinerary/plan/[id]/page.tsx#saveNow) so the SAME numbers computed by the
// functions above are the ones actually saved — the raw fields become a
// faithful snapshot of "what the itinerary costing engine says right now"
// instead of independently-drifting placeholders.
export function materializeDaysPricing(
  days: any[],
  groupSize: number,
  nprPerUsd: number,
  selectedAgentNames: string[] = [],
): any[] {
  const size = Math.max(1, groupSize || 1);
  const gitFitType: GitFitType = size > 6 ? "git" : "fit";
  const agentNames = selectedAgentNames ?? [];

  const round2 = (v: number) => Math.round((v || 0) * 100) / 100;

  return (days ?? []).map((day: any) => {
    const newDay = { ...day };

    // ── Transport ──────────────────────────────────────────────────────────
    newDay.transportSelections = (day.transportSelections ?? []).map((t: any) => {
      if (!t.vendorId) return t;
      const pricing = buildTransportPricing({ ...t, _nprPerUsd: nprPerUsd }, t, nprPerUsd);
      // Local Transport: a Pricing Sheet per-column override (same mechanism
      // as guide transport) wins over the calculated figure for that column.
      const sheetOverride: number | null | undefined =
        pricing.partnerType === "LOCAL_VEHICLE" ? t._pricingOverrides?.[size - 1] : undefined;
      const perPersonPrice = round2(
        sheetOverride !== undefined && sheetOverride !== null
          ? Number(sheetOverride)
          : costPerPax(pricing, t, size, gitFitType, agentNames),
      );
      const totalPrice = round2(perPersonPrice * size);
      return { ...t, totalPrice, perPersonPrice };
    });

    // ── Airline ────────────────────────────────────────────────────────────
    newDay.airlineSelections = (day.airlineSelections ?? []).map((a: any) => {
      if (!a.vendorId) return a;
      const pricing = a._pricing?.type === "airline" ? (a._pricing as Extract<SelectionPricing, { type: "airline" }>) : null;
      if (!pricing) return a;
      // Matches AirlineCard's "Per person (fixed)" — the resolved fare
      // itself, not divided by pax (see airlineCostPerPax for the
      // divided-per-column variant used only for the pricing sheet grid).
      const sellingPrice = round2(pricing.pricePerPerson ?? 0);
      return { ...a, sellingPrice };
    });

    // ── Hotel ──────────────────────────────────────────────────────────────
    newDay.hotelSelections = (day.hotelSelections ?? []).map((h: any) => {
      if (!h.vendorId) return h;
      const pricing = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd);
      const isGit = gitFitType === "git";
      const isFit = gitFitType === "fit";
      const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null = h.agentPricing ?? null;
      const agentMarkup: number | null = agentNames.length
        ? (agentPricingArr?.find((ap) => agentNames.includes(ap.agent))?.markup ?? null)
        : null;

      const resolveRoomPrice = (line: RoomPriceLine | undefined): number => {
        if (!line) return 0;
        if (agentMarkup != null) return Math.ceil((line.nett || 0) * (1 + agentMarkup / 100));
        return isGit && line.git > 0 ? line.git : isFit && line.fit > 0 ? line.fit : line.nett;
      };

      const rooms = (h.rooms ?? []).map((r: any) => {
        const line = pricing.roomPrices[r.roomTypeName];
        const resolved = resolveRoomPrice(line);
        // Never regress to 0 if the tier/inventory lookup came up empty
        // (e.g. legacy selection with no hotelInventory snapshot) — keep
        // whatever was already stored in that case.
        const nettPayable = resolved > 0 ? resolved : (r.nettPayable ?? 0);
        // Mirror the same resolved figure into fitPrice/gitPrice too, since
        // calculateItineraryCosting's backend fallback reads
        // `agentPriceOverride ?? fitPrice ?? nettPayable` — leaving a stale
        // fitPrice in place would make it win over the correct nettPayable.
        return {
          ...r,
          nettPayable,
          fitPrice: r.agentPriceOverride != null ? r.fitPrice : nettPayable,
          gitPrice: r.agentPriceOverride != null ? r.gitPrice : nettPayable,
        };
      });

      return { ...h, rooms };
    });

    // ── Guide ──────────────────────────────────────────────────────────────
    newDay.guideSelections = (day.guideSelections ?? []).map((g: any) => {
      if (!g.serviceId) return g;
      const pricing = g._pricing?.type === "guide" ? (g._pricing as Extract<SelectionPricing, { type: "guide" }>) : null;
      if (!pricing) return g;

      let paxRates = pricing.paxRates ?? [];
      let pricePerGuide = pricing.pricePerGuide;
      if (agentNames.length) {
        for (const name of agentNames) {
          const agentRates = pricing.agentPaxRates?.[name];
          const agentFlat = pricing.agentPricePerGuide?.[name];
          if ((agentRates && agentRates.length > 0) || agentFlat != null) {
            if (agentRates && agentRates.length > 0) paxRates = agentRates;
            if (agentFlat != null) pricePerGuide = agentFlat;
            break;
          }
        }
      }

      let totalPrice = 0;
      if (paxRates.length > 0) {
        const sorted = [...paxRates].sort((a, b) => a.pax - b.pax);
        const exact = sorted.find((r) => r.pax === size);
        if (exact) {
          totalPrice = exact.totalUsd;
        } else {
          const covering = sorted.find((r) => r.pax >= size);
          if (covering) {
            totalPrice = covering.totalUsd;
          } else {
            const maxRow = sorted[sorted.length - 1];
            const guidesNeeded = Math.ceil(size / maxRow.pax);
            totalPrice = maxRow.totalUsd * guidesNeeded;
          }
        }
      } else {
        const maxCap: number | null = pricing.maxCapacity ?? g._guideRole?.maxCapacity ?? null;
        const qty = g._guideQty ?? 1;
        const guidesNeeded = maxCap ? Math.ceil(size / maxCap) : qty;
        totalPrice = pricePerGuide * guidesNeeded;
      }

      totalPrice = round2(totalPrice);
      const perPersonPrice = round2(totalPrice / size);
      return { ...g, totalPrice, perPersonPrice };
    });

    // ── Permit ─────────────────────────────────────────────────────────────
    newDay.permitSelections = (day.permitSelections ?? []).map((p: any) => {
      if (!p.serviceId) return p;
      const pricing = p._pricing?.type === "permit" ? (p._pricing as Extract<SelectionPricing, { type: "permit" }>) : null;
      if (!pricing) return p;

      let unit = pricing.pricePerPerson ?? 0;
      if (agentNames.length && pricing.agentPrices) {
        for (const name of agentNames) {
          if (pricing.agentPrices[name] != null) { unit = pricing.agentPrices[name]; break; }
        }
      }
      // pricePerPerson (and agentPrices) are always resolved to USD by
      // buildPermitPricing — totalNpr is a derived display figure using the
      // live exchange rate, not an independently-tracked source value.
      const totalUsd = round2(unit * size);
      const totalNpr = Math.round(totalUsd * (nprPerUsd || 134));
      return { ...p, totalUsd, totalNpr };
    });

    // ── Activity Supplier ────────────────────────────────────────────────────
    newDay.activitySupplierSelections = (day.activitySupplierSelections ?? []).map((sup: any) => {
      if (!sup.vendorId) return sup;
      // Partner Inbound: price comes from the per-pax prices + margin entered
      // on this item — refresh the snapshot for the current group size and
      // never fall through to the vendor-rate logic below.
      if (isPartnerInboundSelection(sup)) {
        const piPricing = buildPartnerInboundPricing(sup, size);
        return { ...sup, _pricing: piPricing, totalUsd: round2(piPricing.pricePerPerson * size) };
      }
      // Package-priced supplier: refresh the package snapshot for the current
      // group size / rate, then total it exactly like a rate-priced row.
      if (hasPricedActivityPackages(sup)) {
        const pkgPricing = buildActivitySupplierPackagePricing(sup, size, nprPerUsd);
        const pkgUnit = activitySupplierCostPerPax(pkgPricing, sup, agentNames);
        return { ...sup, _pricing: pkgPricing, totalUsd: round2(pkgUnit * size) };
      }
      const pricing = sup._pricing?.type === "activitySupplier"
        ? (sup._pricing as Extract<SelectionPricing, { type: "activitySupplier" }>)
        : null;
      if (!pricing) return sup;

      const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null = sup.agentPricing ?? null;
      const agentMatches = !!agentNames.length && !!agentPricingArr?.length &&
        agentPricingArr.some((ap) => agentNames.includes(ap.agent));
      let unit = agentMatches && pricing.agentPricePerPerson != null
        ? pricing.agentPricePerPerson
        : (pricing.pricePerPerson ?? 0);
      if (agentNames.length && pricing.agentPrices) {
        for (const name of agentNames) {
          if (pricing.agentPrices[name] != null) { unit = pricing.agentPrices[name]; break; }
        }
      }
      const totalUsd = round2(unit * size);
      return { ...sup, totalUsd };
    });

    return newDay;
  });
}

/**
 * Extra Bed room types should never be auto-selected as a primary room.
 * Matches: "Extra Bed", "Extra Bed Room", "Ext Bed", etc.
 */
export function isExtraBed(roomTypeName: string): boolean {
  return roomTypeName.toLowerCase().includes("extra");
}

/**
 * Auto-select a default room assignment from roomPrices when none are stored.
 * Mirrors the plan-page autoAssignRooms logic:
 *   - groupSize=1 → prefer capacity-1, else capacity-2, else first
 *   - otherwise   → prefer capacity-2, else smallest capacity>=2, else first
 * Extra Bed room types are excluded from auto-selection.
 */
export function defaultAssignedRooms(
  roomPrices: Record<string, RoomPriceLine>,
  pax: number,
): Array<{ roomTypeName: string; capacity: number; _quantity: number }> {
  const allLines = Object.values(roomPrices);
  // Exclude Extra Bed room types — they are supplements, not primary room choices
  const lines = allLines.filter(r => !isExtraBed(r.roomTypeName));
  const effectiveLines = lines.length ? lines : allLines; // fall back to all if filtering leaves nothing
  if (!effectiveLines.length) return [];

  if (pax === 1) {
    const room =
      effectiveLines.find(r => r.capacity === 1) ??
      effectiveLines.find(r => r.capacity === 2) ??
      effectiveLines[0];
    return [{ roomTypeName: room.roomTypeName, capacity: room.capacity, _quantity: 1 }];
  }

  // Prefer capacity-2 (double room)
  const doubleRoom = effectiveLines.find(r => r.capacity === 2);
  if (doubleRoom) {
    const qty = Math.ceil(pax / 2);
    return [{ roomTypeName: doubleRoom.roomTypeName, capacity: doubleRoom.capacity, _quantity: qty }];
  }

  // Fallback: smallest capacity >= 2, else largest available
  const sorted = [...effectiveLines].sort((a, b) => a.capacity - b.capacity);
  const best = sorted.find(r => r.capacity >= 2) ?? sorted[sorted.length - 1];
  const qty = Math.ceil(pax / (best.capacity || 1));
  return [{ roomTypeName: best.roomTypeName, capacity: best.capacity, _quantity: qty }];
}

/**
 * Resolve the raw vendor price for a room line, applying agent markup or git/fit tiers.
 * Returns the price in USD.
 */
export function resolveRoomUsdPrice(
  line: RoomPriceLine,
  isGit: boolean,
  isFit: boolean,
  isVendorNPR: boolean,
  nprRate: number,
  agentMarkupPct: number | null,
): number {
  let vendorPrice: number;
  if (agentMarkupPct != null) {
    vendorPrice = Math.ceil(line.nett * (1 + agentMarkupPct / 100));
  } else {
    vendorPrice =
      isGit && line.git > 0 ? line.git :
      isFit && line.fit > 0 ? line.fit :
      line.nett;
  }
  // Math.ceil matches the vendor detail page which shows Math.ceil(amount * rateToUsd)
  return isVendorNPR ? Math.ceil(vendorPrice / nprRate) : vendorPrice;
}

const MEAL_PLAN_CODES_RESOLVE = [
  { keywords: ["BB", "B&B", "BED AND BREAKFAST", "BREAKFAST INCLUDED"], code: "BB" },
  { keywords: ["HB", "HALF BOARD", "HALF-BOARD"], code: "HB" },
  { keywords: ["FB", "FULL BOARD", "FULL-BOARD"], code: "FB" },
  { keywords: ["AI", "ALL INCLUSIVE", "ALL-INCLUSIVE"], code: "AI" },
  { keywords: ["BD", "MAP", "MODIFIED AMERICAN PLAN"], code: "BD" },
  { keywords: ["LI", "LUNCH INCLUDED", "WITH LUNCH"], code: "LI" },
  { keywords: ["DI", "DINNER INCLUDED", "WITH DINNER"], code: "DI" },
  { keywords: ["RO", "ROOM ONLY", "EP", "EUROPEAN PLAN"], code: "RO" },
];

// ── Room-line lookup (meal-plan aware) ─────────────────────────────────────
// A hotel's room lines are named "<occupancy> <meal plan>" (e.g. "Twin EP",
// "Twin BB", "Single AP"). Several lines share the same capacity, so picking a
// line by capacity alone silently lands on whichever one is listed first
// (usually BB) — even though the office selected a different plan.
//
// Canonical meal-plan key of a room name, so "EP"/"RO"/"Room Only" compare
// equal and "BB"/"CP"/"B&B" compare equal. Returns null when the name carries
// no recognisable plan (such hotels behave exactly as before).
const ROOM_PLAN_PHRASES: Array<[string, string]> = [
  ["MODIFIED AMERICAN PLAN", "MAP"],
  ["AMERICAN PLAN", "AP"],
  ["EUROPEAN PLAN", "EP"],
  ["CONTINENTAL PLAN", "BB"],
  ["ROOM ONLY", "EP"],
  ["BED AND BREAKFAST", "BB"],
  ["B&B", "BB"],
  ["HALF BOARD", "HB"],
  ["HALF-BOARD", "HB"],
  ["FULL BOARD", "FB"],
  ["FULL-BOARD", "FB"],
  ["ALL INCLUSIVE", "AI"],
  ["ALL-INCLUSIVE", "AI"],
];
const ROOM_PLAN_TOKEN_RE = /(?<![A-Z])(EP|RO|BB|CP|MAP|AP|HB|FB|AI|BD|LI|DI)(?![A-Z])/g;
const ROOM_PLAN_ALIAS: Record<string, string> = { RO: "EP", CP: "BB" };

export function roomPlanKey(name: string | null | undefined): string | null {
  let upper = (name ?? "").toUpperCase();
  if (!upper) return null;
  let bestIdx = -1;
  let bestCode: string | null = null;
  for (const [phrase, code] of ROOM_PLAN_PHRASES) {
    const idx = upper.lastIndexOf(phrase);
    if (idx < 0) continue;
    if (idx > bestIdx) { bestIdx = idx; bestCode = code; }
    // blank the phrase out so a shorter one can't re-match inside it
    // (e.g. "AMERICAN PLAN" inside "MODIFIED AMERICAN PLAN")
    upper = upper.slice(0, idx) + " ".repeat(phrase.length) + upper.slice(idx + phrase.length);
  }
  for (const m of upper.matchAll(ROOM_PLAN_TOKEN_RE)) {
    const idx = m.index ?? -1;
    if (idx > bestIdx) { bestIdx = idx; bestCode = ROOM_PLAN_ALIAS[m[1]] ?? m[1]; }
  }
  return bestCode;
}

function normRoomName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Picks the room price line to charge for an occupancy of `targetCap`.
 *
 *  1. A room the office actually selected whose capacity is `targetCap`
 *     (matched by name — exact, then case/whitespace-insensitive — and by the
 *     capacity of the PRICED line, not only the capacity saved on the selection).
 *  2. Otherwise a line with the SAME MEAL PLAN as the selected room(s) and the
 *     right capacity (Twin EP selected, 1 pax → "Single EP", never "Single BB"),
 *     else the selected room itself when it can hold the occupancy.
 *  3. Only when nothing was selected / resolvable: the original capacity-only search.
 */
export function findHotelRoomLine(
  roomPrices: Record<string, RoomPriceLine>,
  effectiveLines: RoomPriceLine[],
  assignedRooms: Array<{ roomTypeName: string; capacity: number }>,
  targetCap: number,
): RoomPriceLine {
  const byNorm = new Map<string, RoomPriceLine>();
  for (const l of Object.values(roomPrices)) byNorm.set(normRoomName(l.roomTypeName), l);

  const assigned: Array<{ line: RoomPriceLine; storedCap: number }> = [];
  for (const a of assignedRooms ?? []) {
    const line = roomPrices[a?.roomTypeName] ?? byNorm.get(normRoomName(a?.roomTypeName));
    if (line && !assigned.some((x) => x.line === line)) assigned.push({ line, storedCap: a.capacity });
  }

  // 1. A selected room that is exactly the occupancy asked for.
  const exact =
    assigned.find((a) => a.line.capacity === targetCap) ??
    assigned.find((a) => a.storedCap === targetCap);
  if (exact) return exact.line;

  // 2. Selected room(s) exist but none is this occupancy → stay on their meal plan.
  const primary = assigned.filter((a) => !isExtraBed(a.line.roomTypeName));
  if (primary.length) {
    const plan = roomPlanKey(primary[0].line.roomTypeName);
    const samePlan = effectiveLines.filter((l) => roomPlanKey(l.roomTypeName) === plan);
    const planHit =
      samePlan.find((l) => l.capacity === targetCap) ??
      samePlan.find((l) => l.capacity >= targetCap);
    if (planHit) return planHit;
    const roomyEnough = primary
      .map((a) => a.line)
      .filter((l) => l.capacity >= targetCap)
      .sort((a, b) => a.capacity - b.capacity)[0];
    if (roomyEnough) return roomyEnough;
  }

  // 3. Nothing selected / resolvable — original capacity-only search.
  return (
    effectiveLines.find((r) => r.capacity === targetCap) ??
    effectiveLines.find((r) => r.capacity >= targetCap) ??
    effectiveLines[0]
  );
}

/**
 * Extra meals/extras cost — PER PERSON — for a hotel selection's currently
 * selected (non-auto-included) meal/extra services. Shared by both the
 * regular per-pax guest costing (hotelCostPerPax) and the Tour Leader hotel
 * costing (computeTourLeaderHotelCosting) so both apply the exact same
 * FIT/GIT/agent-nett rate resolution and auto-included-meal detection.
 */
export function resolveExtraMealCostPerPerson(
  sel: any,
  assignedRooms: Array<{ roomTypeName: string; capacity: number }>,
  isGit: boolean,
  isFit: boolean,
  isVendorNPR: boolean,
  nprRate: number,
  agentMarkupPct: number | null,
): number {
  const autoCodes = Array.from(new Set(
    assignedRooms.flatMap((r) => {
      const upper = r.roomTypeName.toUpperCase();
      return MEAL_PLAN_CODES_RESOLVE
        .filter((plan) => plan.keywords.some((kw) => {
          if (kw.includes(" ") || kw.includes("-") || kw.includes("&")) return upper.includes(kw);
          const re = new RegExp(`(?<![A-Z])${kw}(?![A-Z])`, "i");
          return re.test(upper);
        }))
        .map((plan) => plan.code);
    })
  ));
  function isAutoIncludedMeal(mealName: string): boolean {
    const upper = mealName.trim().toUpperCase();
    for (const code of autoCodes) {
      const plan = MEAL_PLAN_CODES_RESOLVE.find((p) => p.code === code);
      if (!plan) continue;
      if (plan.keywords.some((kw) => kw === upper)) return true;
    }
    return false;
  }
  const hasAgentMatch = agentMarkupPct != null;
  const vendorMealExtras: any[] = sel._vendorMealExtras ?? [];
  const selectedMealExtraIds: string[] = sel._selectedMealExtraIds ?? [];
  return vendorMealExtras
    .filter((m: any) => {
      const id = m.id ?? m.name;
      return selectedMealExtraIds.includes(id) && !isAutoIncludedMeal(m.name);
    })
    .reduce((sum: number, m: any) => {
      // FIT rate applies at pax <= 6, GIT rate applies at pax > 6 — gitFitType
      // is already resolved from the itinerary's actual group size, so just
      // follow it directly (same as the room price logic below) instead of
      // re-checking pax here, which could disagree with the resolved type.
      const raw =
        hasAgentMatch ? (m.nettRate ?? 0) :
        isGit && m.gitRate > 0 ? m.gitRate :
        isFit && m.fitRate > 0 ? m.fitRate :
        (m.nettRate ?? 0);
      // mealExtraServices rates are stored in the vendor's own currency
      // (NPR or USD) — same conversion the room lines use above.
      return sum + (isVendorNPR ? raw / nprRate : raw);
    }, 0);
}

/**
 * Hotel pricing rules:
 *   pax = 1  → single room price       (capacity-1 preferred, cap-2 fallback)
 *   pax > 1  → double room price / 2   (per-person share of one double room)
 *
 * The double room price is constant regardless of group size — 3 pax still pays
 * the same per-person rate as 2 pax (double room / 2).
 */
// ── Package-included room ──────────────────────────────────────────────────
// A hotel package can bundle a room (vendor "Assign Room": room inventory + room type, nett/FIT/GIT
// per room, per night). Such a package is priced from that room ONLY —
//     room price per night × nights covered (every day but the last)
// — and its per-person pricing rows are not used. The room is also what the plan page assigned to
// the hotel, so the normal room line must not be charged on top (that would count the room twice).

/** True when this assigned package bundles a room that covers at least one night. */
export function isPackageRoomPriced(pkg: any): boolean {
  return !!String(pkg?.assignedRoom?.roomType ?? "").trim() && Number(pkg?.assignedRoomNights ?? 0) > 0;
}

/** A package counts when it has per-person rows selected, or bundles a room. */
export function isPricedHotelPackage(pkg: any): boolean {
  return isPackageRoomPriced(pkg) || (pkg?.selectedPricingRowIds?.length > 0 && pkg?.pricingRows?.length > 0);
}

export interface PackageRoomCharge {
  roomLabel: string;
  nightlyUsd: number;   // one room, one night
  nights: number;
  roomTotalUsd: number; // one room, all nights
  capacity: number;
  roomsNeeded: number;
  perPersonUsd: number; // this pax column
  divisor: number;
  groupA: boolean;
}

/**
 * Per-person cost of a package's bundled room for a pax column. Follows the same per-person
 * convention as normal room pricing: 1 pax = the whole room; 2+ pax share it (room ÷ 2 for a
 * double); Partner Group A scales the number of rooms with the group.
 */
export function packageRoomCharge(
  sel: any,
  pkg: any,
  pax: number,
  isGit: boolean,
  isFit: boolean,
  nprRate: number,
  agentMarkupPct: number | null,
): PackageRoomCharge | null {
  if (!isPackageRoomPriced(pkg)) return null;
  const room = pkg.assignedRoom;
  const vendorCurrency: string = (sel.vendorCurrency ?? sel.currency ?? "NPR").toUpperCase();
  const isVendorNPR = vendorCurrency !== "USD";

  const assigned: Array<{ roomTypeName: string; capacity: number }> =
    sel._assignedRoomTypes ?? sel._assignedRooms ?? [];
  const match = assigned.find(
    (r) => String(r?.roomTypeName ?? "").trim().toLowerCase() === String(room.roomType).trim().toLowerCase(),
  );
  const capacity = Math.max(Number(match?.capacity) || 2, 1);

  const line: RoomPriceLine = {
    roomTypeName: String(room.roomType),
    capacity,
    nett: Number(room.nett) || 0,
    fit: Number(room.fit) || 0,
    git: Number(room.git) || 0,
  };
  const nightlyUsd = resolveRoomUsdPrice(line, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
  const nights = Number(pkg.assignedRoomNights) || 0;
  const roomTotalUsd = nightlyUsd * nights;
  const safePax = Math.max(pax, 1);

  const groupA = String(sel.partnerGroupName ?? "").trim().toLowerCase() === "group a";
  let roomsNeeded = 1;
  let divisor = 1;
  let perPersonUsd: number;
  if (safePax === 1) {
    perPersonUsd = roomTotalUsd;
  } else if (groupA) {
    roomsNeeded = Math.max(1, Math.ceil(safePax / capacity));
    divisor = safePax;
    perPersonUsd = (roomTotalUsd * roomsNeeded) / safePax;
  } else {
    divisor = capacity <= 1 ? 1 : Math.min(Math.max(capacity, 2), safePax);
    perPersonUsd = roomTotalUsd / divisor;
  }

  return {
    roomLabel: [room.roomName, room.roomType].filter(Boolean).join(" · "),
    nightlyUsd, nights, roomTotalUsd, capacity, roomsNeeded, perPersonUsd, divisor, groupA,
  };
}

function hotelCostPerPax(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
  packageBases?: PackageBasisLite[] | null,
): number {
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const nprRate: number = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;

  const agentPricingArr = sel.agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
  const agentMarkupPct: number | null =
    selectedAgentNames?.length
      ? (agentPricingArr?.find(ap => selectedAgentNames.includes(ap.agent))?.markup ?? null)
      : null;

  const vendorCurrency: string = (pricing as any).vendorCurrency ?? sel.vendorCurrency ?? "NPR";
  const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";

  // Helper: find the assigned room line for a given capacity from _assignedRoomTypes.
  // _assignedRoomTypes stores the exact room names chosen (e.g. "Single EP", "Double BB"),
  // so we look up by name first before falling back to capacity-only search.
  const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
    sel._assignedRoomTypes ?? sel._assignedRooms ?? [];

  // ── Meals & Extras extra cost (non-auto-included selections) ─────────────
  // Computed up front (before the package-pricing branch below) so it's
  // added to the total regardless of whether the hotel is priced by room
  // or by package — previously package-priced hotels silently dropped any
  // selected meals/extras because of an early return.
  const extraMealCostPerPerson = resolveExtraMealCostPerPerson(
    sel, assignedRooms, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct,
  );

  // ── Package pricing ─────────────────────────────────────────────────────
  // A package counts once it is assigned with pricing rows selected. It is charged ON TOP of the
  // selected room(s) when the hotel also has room rates (the room and package are separate
  // lines on the Pricing Sheet); a hotel with no room rates is priced by its package(s) alone.
  // (`_usePackagePricing` is still written by the plan page but no longer decides which of the
  // two is charged — whatever is selected is charged.)
  const assignedPackages: any[] = sel._assignedPackages ?? [];
  const hasAssignedPackages = assignedPackages.some(isPricedHotelPackage);
  // A package that bundles a room already includes the room: it is priced from that room, so the
  // normal room line must not be charged as well.
  const hasPackageRoom = assignedPackages.some(isPackageRoomPriced);
  const hasRoomPrices = Object.keys(pricing.roomPrices).length > 0;

  // ── Room cost on its own (no meals/extras) ───────────────────────────────
  // The room-priced part of this hotel: 0 when no room is selected / no room rates exist. Used by
  // the plain room path below and, when a room AND a package are both selected, alongside the package.
  const roomCostExcludingMeals = (): number => {
    const allLines = Object.values(pricing.roomPrices);
    // Exclude Extra Bed room types from auto-selection — they are supplements, not primary rooms
    const lines = allLines.filter(r => !isExtraBed(r.roomTypeName));
    const effectiveLines = lines.length ? lines : allLines;
    // No room-price rows at all (hotel added with only meals/extras selected,
    // no room pricing configured) — still charge the selected meal/extra cost
    // instead of silently returning 0 and dropping it from the costing sheet.
    if (!effectiveLines.length) return 0;

    function findLineForCap(targetCap: number): RoomPriceLine {
      // Selected room first (by name), then the SAME meal plan, then capacity-only —
      // see findHotelRoomLine().
      return findHotelRoomLine(pricing.roomPrices, effectiveLines, assignedRooms, targetCap);
    }

    // ── Meals/extras-only mode ────────────────────────────────────────────
    // If the user has deliberately deselected all rooms (assignedRooms is an
    // empty array — not "never assigned") AND no packages are assigned either,
    // skip room/package cost entirely and charge only the selected meals/extras.
    // (Without this check, the code below would silently fall back to a
    // default room line via findLineForCap and re-add a room price the user
    // explicitly removed.)
    if (assignedRooms.length === 0 && !hasAssignedPackages) {
      return 0;
    }

    if (pax === 1) {
      // Single occupancy: prefer capacity-1 (single) room, fall back to capacity-2
      const singleLine = findLineForCap(1) ?? findLineForCap(2) ?? lines[0];
      return resolveRoomUsdPrice(singleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
    }

    const doubleLine = findLineForCap(2);
    const doubleRoomPrice = resolveRoomUsdPrice(doubleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);

    // Partner Group A hotels: rooms needed scale with group size
    // (roomsNeeded = ceil(pax / roomCapacity)), and the total room cost
    // is split across all pax — e.g. 3 pax in capacity-2 rooms needs 2
    // rooms, so perPerson = (roomPrice * 2) / 3.
    const partnerGroupName: string | null | undefined = sel.partnerGroupName;
    if ((partnerGroupName ?? '').trim().toLowerCase() === 'group a') {
      const cap = Math.max(doubleLine?.capacity ?? 2, 1);
      const roomsNeeded = Math.max(1, Math.ceil(pax / cap));
      return (doubleRoomPrice * roomsNeeded) / pax;
    }

    // pax > 1 (other hotels): always show per-person cost as double room price / 2
    return doubleRoomPrice / 2;
  };

  if (hasAssignedPackages && !hasRoomPrices) {
    // Package-only hotel (no room rates at all).
    return packageCostPerPax(sel, pax, isGit, isFit, nprRate, agentMarkupPct, packageBases) + extraMealCostPerPerson;
  }

  if (hasAssignedPackages) {
    // The hotel has room rates AND a package is selected. Each thing the office ticked is charged:
    // the package, plus the room(s) when any are selected (untick the room to charge the package
    // alone). Previously a selected package silently replaced a selected room.
    const packageCost = packageCostPerPax(sel, pax, isGit, isFit, nprRate, agentMarkupPct, packageBases);
    const roomCost = assignedRooms.length > 0 && !hasPackageRoom ? roomCostExcludingMeals() : 0;
    return roomCost + packageCost + extraMealCostPerPerson;
  }

  return roomCostExcludingMeals() + extraMealCostPerPerson;
}

/**
 * One separately-shown component of a hotel selection's per-person cost.
 *
 * hotelCostPerPax() returns ONE number that already has the room (or the
 * assigned package(s)) AND every selected meal/extra folded into it. The
 * Pricing Sheet now shows each of those as its own row, so this splits the
 * exact same total back into its parts:
 *
 *   - "room"    → the room cost (everything that isn't a package or a meal)
 *   - "package" → one part per assigned package that is actually priced
 *   - "meal"    → one part per selected, non-auto-included meal/extra
 *
 * The parts ALWAYS add up to hotelCostPerPax() for the same arguments (the
 * room/package side is derived as `total − meals`, so nothing can drift), so
 * splitting the display never changes a total.
 */
export interface HotelCostPart {
  /** Stable within one selection: "room" | "package:<index>" | "meal:<id>". */
  key: string;
  kind: "room" | "package" | "meal";
  /** Package name / meal name. Empty for "room" (the caller labels it). */
  label: string;
  /** Per-person USD cost of just this component. */
  cost: number;
}

export function hotelCostParts(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
  packageBases?: PackageBasisLite[] | null,
): HotelCostPart[] {
  // Same inputs hotelCostPerPax() derives — kept identical on purpose.
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const nprRate: number = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;
  const agentPricingArr = sel.agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
  const agentMarkupPct: number | null =
    selectedAgentNames?.length
      ? (agentPricingArr?.find(ap => selectedAgentNames.includes(ap.agent))?.markup ?? null)
      : null;
  const vendorCurrency: string = (pricing as any).vendorCurrency ?? sel.vendorCurrency ?? "NPR";
  const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";
  const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
    sel._assignedRoomTypes ?? sel._assignedRooms ?? [];

  const total = hotelCostPerPax(pricing, sel, pax, gitFitType, selectedAgentNames, packageBases);

  // ── Meals / extras: one part per selected item ─────────────────────────
  // Each item is priced by re-running the SAME resolver on a copy of the
  // selection that has only that one item selected, so FIT/GIT/agent-nett
  // rate choice, NPR→USD conversion and auto-included-meal detection are
  // exactly what the combined total used. Auto-included meals (already in
  // the room plan) resolve to 0 and are skipped — they cost nothing extra.
  const selectedIds: string[] = sel._selectedMealExtraIds ?? [];
  const meals: HotelCostPart[] = [];
  for (const m of (sel._vendorMealExtras ?? []) as any[]) {
    const id = m.id ?? m.name;
    if (!selectedIds.includes(id)) continue;
    const cost = resolveExtraMealCostPerPerson(
      { ...sel, _vendorMealExtras: [m], _selectedMealExtraIds: [id] },
      assignedRooms, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct,
    );
    if (!cost) continue;
    meals.push({ key: `meal:${id}`, kind: "meal", label: String(m.name ?? "Meal / Extra"), cost });
  }
  const mealsSum = meals.reduce((sum, m) => sum + m.cost, 0);
  let base = total - mealsSum;
  if (Math.abs(base) < 1e-9) base = 0;

  // ── Package-priced hotel: one part per priced package ──────────────────
  const assignedPackages: any[] = sel._assignedPackages ?? [];
  const isPricedPackage = isPricedHotelPackage;
  const hasAssignedPackages = assignedPackages.some(isPricedPackage);
  const hasPackageRoom = assignedPackages.some(isPackageRoomPriced);
  const hasRoomPrices = Object.keys(pricing.roomPrices).length > 0;

  if (hasAssignedPackages) {
    const pkgParts: HotelCostPart[] = [];
    assignedPackages.forEach((pkg: any, idx: number) => {
      if (!isPricedPackage(pkg)) return;
      const cost = packageCostPerPax(
        { ...sel, _assignedPackages: [pkg] },
        pax, isGit, isFit, nprRate, agentMarkupPct, packageBases,
      );
      const roomLabel = isPackageRoomPriced(pkg)
        ? [pkg.assignedRoom?.roomName, pkg.assignedRoom?.roomType].filter(Boolean).join(" · ")
        : "";
      const baseLabel = String(pkg.packageName ?? "Package");
      pkgParts.push({ key: `package:${idx}`, kind: "package", label: roomLabel ? `${baseLabel} — ${roomLabel}` : baseLabel, cost });
    });
    if (pkgParts.length) {
      // The hotel has room rates and a room is selected as well as the package(s): the room is
      // charged too (see hotelCostPerPax), so it gets its own row ahead of the package row(s).
      if (hasRoomPrices && assignedRooms.length > 0 && !hasPackageRoom) {
        let roomCost = base - pkgParts.reduce((sum, p) => sum + p.cost, 0);
        if (Math.abs(roomCost) < 1e-9) roomCost = 0;
        return [{ key: "room", kind: "room", label: "", cost: roomCost }, ...pkgParts, ...meals];
      }
      // packageCostPerPax is a plain sum over packages, so this residual is
      // ~0; folding any float dust into the first package keeps the parts
      // adding up to the hotel total exactly.
      const residual = base - pkgParts.reduce((sum, p) => sum + p.cost, 0);
      if (Math.abs(residual) > 1e-9) pkgParts[0].cost += residual;
      return [...pkgParts, ...meals];
    }
  }

  return [{ key: "room", kind: "room", label: "", cost: base }, ...meals];
}

/** A pax-group size or range encoded in a pricing-row label, e.g.
 *  "01 pax" → {min:1,max:1}; "05 - 09 pax" → {min:5,max:9};
 *  "10 pax and above" → {min:10,max:Infinity}. */
interface PaxRange {
  min: number;
  max: number; // Infinity for open-ended "and above" ranges
}

/**
 * Extracts an explicit pax-group size or range from a pricing-row label,
 * for hotels whose inventory is priced "per person" per group size instead
 * of by room capacity. Uses loose `includes`-style matching (via regex,
 * anywhere in the label) rather than a strict fixed format, so it covers
 * all vendor naming conventions actually in use, e.g.:
 *   "Per Person - Based on 01 pax group"        → {min:1,  max:1}
 *   "Per Person - Based on 05 - 08 pax group"    → {min:5,  max:8}
 *   "Per Person Per Night - Group of 01 - 04..." → {min:1,  max:4}
 *   "7 -9 pax group"                             → {min:7,  max:9}
 *   "10 pax and above group"                     → {min:10, max:Infinity}
 *   "09 pax and above group"                     → {min:9,  max:Infinity}
 *
 * Returns null when the label doesn't mention "pax" at all (e.g. "Single
 * Room Basis", "Per Group Basis", "30 minutes Session") so those rows keep
 * using the existing single/twin/double matching below — this is purely
 * additive and never fires for non-pax-based labels.
 */
export function extractPaxRangeFromLabel(label: string): PaxRange | null {
  if (!label) return null;
  const lower = label.toLowerCase();
  if (!lower.includes("pax")) return null;

  // "10 pax and above", "9 pax & above", "10+ pax" / "10 pax+"
  const aboveMatch =
    lower.match(/(\d+)\s*pax\w*\s*(?:and\s+above|&\s*above|\+)/i) ??
    lower.match(/(\d+)\s*\+\s*pax/i);
  if (aboveMatch) {
    const min = parseInt(aboveMatch[1], 10);
    if (Number.isFinite(min) && min > 0) return { min, max: Infinity };
  }

  // Dash range: "05 - 09 pax", "1 - 3 pax", "7 -9 pax", "Group of 01 - 04 pax"
  const rangeMatch = lower.match(/(\d+)\s*-\s*(\d+)\s*pax/i);
  if (rangeMatch) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return { min: Math.min(a, b), max: Math.max(a, b) };
    }
  }

  // Single size: "01 pax", "2 pax", "3PAX"
  const singleMatch = lower.match(/(\d+)\s*pax/i);
  if (singleMatch) {
    const n = parseInt(singleMatch[1], 10);
    if (Number.isFinite(n) && n > 0) return { min: n, max: n };
  }

  return null;
}

/**
 * Picks the row whose pax range best matches `pax`:
 *   1. A range that contains `pax` (min ≤ pax ≤ max). If several ranges
 *      contain it (overlapping configs), the narrowest one wins.
 *   2. Otherwise the range with the smallest distance to `pax` — e.g. pax=6
 *      with rows for "1-3" and "7-9" picks "7-9" (distance 1) over "1-3"
 *      (distance 3). An open-ended "and above" range only wins here if
 *      nothing else is closer.
 */
function pickRowForPaxRange<T>(
  entries: Array<{ range: PaxRange; row: T }>,
  pax: number,
): T {
  let best: { row: T; width: number } | null = null;
  for (const e of entries) {
    if (pax >= e.range.min && pax <= e.range.max) {
      const width = e.range.max === Infinity ? Number.MAX_SAFE_INTEGER : e.range.max - e.range.min;
      if (!best || width < best.width) best = { row: e.row, width };
    }
  }
  if (best) return best.row;

  let nearest: { row: T; dist: number } | null = null;
  for (const e of entries) {
    const dist =
      pax < e.range.min ? e.range.min - pax :
      e.range.max === Infinity ? Infinity :
      pax - e.range.max;
    if (!nearest || dist < nearest.dist) nearest = { row: e.row, dist };
  }
  return (nearest ?? entries[0]).row;
}

/**
 * Package-based cost per pax.
 *
 * For each assigned package, sum all selected pricing rows:
 *   - Per-pax-size / per-pax-range rows (label mentions "pax" with an
 *     explicit group size or range, e.g. "Per Person - Based on 01 pax
 *     group", "Per Person - 05 - 08 pax group", "10 pax and above group"):
 *     the row whose range best matches the itinerary's current pax count is
 *     used — see extractPaxRangeFromLabel / pickRowForPaxRange. This lets
 *     hotels without room-capacity pricing offer per-person rates keyed to
 *     group size, with the user selecting whichever rows apply (multi-select,
 *     already supported by PackageSelectionEditor).
 *   - "Per Person" basis rows whose matching inventory Package Basis entry
 *     (matched by exact name, case-insensitive) has `isGroup: true` (NEW):
 *     the entry's `minPaxSize` / `paxSize` become that row's pax range
 *     (min/max), exactly like a text-parsed pax range above — so selecting
 *     several "per person" rows whose inventory entries cover 1–3, 4–6, etc.
 *     tiers the price by group size, same as typing "01-03 pax" in the
 *     label, but driven from Inventory Setup → Package Basis instead.
 *     A "per person" row whose matching entry has `isGroup: false` (or no
 *     match at all) is untouched by this and keeps falling through to the
 *     original convention below.
 *   - Otherwise, falls back to the original convention:
 *       - Single-basis rows (label contains "single"): use the price as-is (for 1 pax)
 *       - Twin/double-basis rows (label contains "twin" or "double"): price is already
 *         per person (no need to divide by 2 — the vendor already entered per-person
 *         rates for twin sharing)
 *       - Any other row (e.g. a plain "Per Person Basis" with no group tiering
 *         configured): used as a flat, straight price regardless of pax —
 *         unchanged, original behavior.
 *
 * Returns total USD per pax across all selected packages.
 */
export function packageCostPerPax(
  sel: any,
  pax: number,
  isGit: boolean,
  isFit: boolean,
  nprRate: number,
  agentMarkupPct: number | null = null,
  packageBases?: PackageBasisLite[] | null,
): number {
  const vendorCurrency: string = (sel.vendorCurrency ?? sel.currency ?? "NPR").toUpperCase();
  const isVendorNPR = vendorCurrency !== "USD";
  const hasAgentMatch = agentMarkupPct !== null;

  const assignedPackages: Array<{
    packageId: string;
    selectedPricingRowIds: string[];
    pricingRows: Array<{ id: string; label: string; nett: number; fit: number; git: number }>;
  }> = sel._assignedPackages ?? [];

  // Inventory Package Basis lookup, keyed by trimmed lower-case name so it
  // matches regardless of whitespace/case drift between the inventory entry
  // and the (editable) row label copied from it.
  const basisByName = new Map<string, PackageBasisLite>();
  for (const b of packageBases ?? []) {
    if (b?.name) basisByName.set(b.name.trim().toLowerCase(), b);
  }

  let totalUsd = 0;

  for (const pkg of assignedPackages) {
    // Package with a bundled room: priced from that room only (nett per room per night × nights),
    // never from the per-person rows below.
    const roomCharge = packageRoomCharge(sel, pkg, pax, isGit, isFit, nprRate, agentMarkupPct);
    if (roomCharge) {
      totalUsd += roomCharge.perPersonUsd;
      continue;
    }
    const selectedRows = (pkg.pricingRows ?? []).filter(r =>
      pkg.selectedPricingRowIds.includes(r.id),
    );
    if (!selectedRows.length) continue;

    // ── Per-pax-size / per-pax-range basis (NEW) ────────────────────────
    // Collect a range → row list from whichever selected rows mention
    // "pax" with a parseable size/range. Only rows the user has actually
    // selected are considered, same as the single/twin/double path below.
    const paxRangeRows: Array<{ range: PaxRange; row: typeof selectedRows[0] }> = [];
    for (const r of selectedRows) {
      // ① Inventory-driven group range: a "per person" row whose matching
      // Package Basis entry is configured as a group (isGroup) with both
      // bounds set. Checked first since it's the most specific match.
      const lower = r.label.toLowerCase();
      if (lower.includes("per person")) {
        const basis = basisByName.get(r.label.trim().toLowerCase());
        if (basis?.isGroup && basis.minPaxSize != null && basis.paxSize != null) {
          paxRangeRows.push({
            range: { min: basis.minPaxSize, max: basis.paxSize },
            row: r,
          });
          continue;
        }
      }
      // ② Existing text-parsed range (e.g. "05 - 09 pax").
      const range = extractPaxRangeFromLabel(r.label);
      if (range) paxRangeRows.push({ range, row: r });
    }

    // Pick the right row for this pax count:
    //   - If any selected row encodes a pax size/range (text-parsed or
    //     inventory-driven), use the best range match (contains pax, else
    //     nearest) — this takes priority since it's a more specific match
    //     than the generic single/twin/double heuristic below.
    //   - Otherwise fall back to the original convention unchanged:
    //       pax=1 → prefer a row whose label includes "single"
    //       pax≥2 → prefer a row whose label includes "twin" or "double"
    //     Falls back to the first selected row if no label match.
    let row: typeof selectedRows[0];
    if (paxRangeRows.length > 0) {
      row = pickRowForPaxRange(paxRangeRows, pax);
    } else if (pax === 1) {
      row =
        selectedRows.find(r => r.label.toLowerCase().includes("single")) ??
        selectedRows[0];
    } else {
      row =
        selectedRows.find(r =>
          r.label.toLowerCase().includes("twin") ||
          r.label.toLowerCase().includes("double"),
        ) ??
        selectedRows.find(r => !r.label.toLowerCase().includes("single")) ??
        selectedRows[0];
    }

    // Agent matched → use nett (agent pricing is nett-based, same as room pricing).
    // Otherwise use git/fit tier, falling back to nett.
    const rawPrice = hasAgentMatch
      ? row.nett
      : isGit
      ? (row.git > 0 ? row.git : row.nett)
      : isFit
      ? (row.fit > 0 ? row.fit : row.nett)
      : row.nett;

    // The vendor enters per-person rates for both single/twin/double and
    // per-pax-size/per-pax-range rows. No division needed — the price is
    // already per person.
    totalUsd += isVendorNPR ? rawPrice / nprRate : rawPrice;
  }

  return totalUsd;
}

/**
 * Look up the guide price for a given pax count from the service's pricing table.
 * Exact match preferred; falls back to the largest row ≤ pax (floor), then the smallest row.
 */
export function lookupGuidePaxRate(paxRates: GuidePaxRate[], pax: number): number {
  if (!paxRates.length) return 0;
  const exact = paxRates.find(r => r.pax === pax);
  if (exact) return exact.totalUsd;
  // Largest row whose pax <= target (floor lookup)
  const below = [...paxRates].reverse().find(r => r.pax <= pax);
  if (below) return below.totalUsd;
  // pax is below all entries — use the smallest entry
  return paxRates[0].totalUsd;
}

/**
 * True if this "guide" selection is actually a porter (porters are stored
 * through the same guide selection mechanism, identified by name).
 */
export function isPorterSelection(sel: any): boolean {
  const name = `${sel?.serviceName ?? ""} ${sel?.roleName ?? ""}`.toLowerCase();
  return name.includes("porter");
}

/**
 * Guide pricing:
 *
 * The paxRates table stores the price for exactly N pax handled by ONE guide.
 * The highest entry's pax count is treated as the guide's max capacity.
 *
 * Rules:
 *   - pax has an exact row  → use that row's totalUsd directly (already per-pax)
 *   - pax has a covering row (smallest row whose pax >= requested) → use that directly
 *   - pax exceeds all rows (overflow) →
 *       guidesNeeded = ceil(pax / maxRow.pax)
 *       rawCost      = guidesNeeded × maxRow.totalUsd   ← total cost for all guides
 *       perPax       = ceil(rawCost / pax)              ← divide total by pax, round up
 *
 * Examples (table: 1pax=$50, 2pax=$100 → maxCap=2):
 *   pax=1  → exact $50                            → $50.00 / pax
 *   pax=2  → exact $100                           → $100.00 / pax (already per-pax in table)
 *   pax=3  → overflow: ceil(3/2)=2 guides, 2×$100=200, ceil(200/3)=$67 per pax
 *   pax=4  → overflow: ceil(4/2)=2 guides, 2×$100=200, ceil(200/4)=$50 per pax
 *   pax=5  → overflow: ceil(5/2)=3 guides, 3×$100=300, ceil(300/5)=$60 per pax
 *
 * Note: totalUsd in the table is the TOTAL cost for one guide serving N pax,
 * NOT per-person. The pricing page divides by pax itself to show per-person,
 * so we return the total-cost-for-this-pax value (not yet divided by pax).
 *
 * ── Porter override ──────────────────────────────────────────────────────
 * If the selection's name (serviceName / roleName) includes "porter", the
 * overflow case uses a DIFFERENT base than a regular guide:
 *
 *   - Within the porter's own pax-rate table (pax <= max row's pax) →
 *     same exact/covering lookup as a normal guide.
 *   - When itinerary pax EXCEEDS the porter's max pax (overflow) →
 *       portersNeeded = ceil(itineraryPax / maxRow.pax)
 *       totalCost     = portersNeeded × baseRow.totalUsd   ← baseRow = the
 *                        table's 1-pax (smallest) rate, NOT the max-pax rate
 *       perPax        = totalCost / itineraryPax
 *
 *   Example (table: 1pax=$100, 2pax=$50 → max cap = 2 pax/porter):
 *     itineraryPax=2 → covering row (2pax) → $50 total for the porter
 *     itineraryPax=3 → overflow: portersNeeded=ceil(3/2)=2,
 *                       totalCost = 100 × 2 = 200, perPax = 200/3 ≈ $66.67
 */
function guideCostPerPax(
  pricing: Extract<SelectionPricing, { type: "guide" }>,
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
): number {
  if (pax <= 0) return 0;

  // Agent-specific pricing: if the itinerary's selected agent has its own
  // pax-rate table configured on this guide service's Agent tab, use that
  // table (and its flat fallback) instead of the standard one — everything
  // else below (exact/covering lookup, overflow, porter override) runs
  // exactly the same either way.
  let paxRates = pricing.paxRates ?? [];
  let pricePerGuide = pricing.pricePerGuide;
  if (selectedAgentNames?.length) {
    for (const name of selectedAgentNames) {
      const agentRates = pricing.agentPaxRates?.[name];
      const agentFlat = pricing.agentPricePerGuide?.[name];
      if ((agentRates && agentRates.length > 0) || agentFlat != null) {
        if (agentRates && agentRates.length > 0) paxRates = agentRates;
        if (agentFlat != null) pricePerGuide = agentFlat;
        break;
      }
    }
  }

  const isPorter = isPorterSelection(sel);

  if (paxRates.length > 0) {
    const sorted = [...paxRates].sort((a, b) => a.pax - b.pax);

    // Exact match → use directly (totalUsd is the total for 1 guide serving this many pax)
    const exact = sorted.find(r => r.pax === pax);
    if (exact) return exact.totalUsd;

    // Covering row exists (smallest row whose pax >= requested) → use it directly
    const covering = sorted.find(r => r.pax >= pax);
    if (covering) return covering.totalUsd;

    // Overflow: pax exceeds all table entries.
    const maxRow = sorted[sorted.length - 1];

    if (isPorter) {
      // Porters: use the 1-pax (smallest) row's price as the per-porter base cost.
      const baseRow = sorted[0];
      const portersNeeded = Math.ceil(pax / maxRow.pax);
      const totalCost = portersNeeded * baseRow.totalUsd;
      return Math.round((totalCost / pax) * 100) / 100;
    }

    // Regular guides: spin up enough guides at the max-row rate, divide by pax.
    const guidesNeeded = Math.ceil(pax / maxRow.pax);
    const totalCost = guidesNeeded * maxRow.totalUsd;
    return Math.round((totalCost / pax) * 100) / 100;
  }

  // Fallback: no pax-rate table — use flat pricePerGuide with quantity logic
  const guideRole             = sel._guideRole ?? null;
  const maxCap: number | null = (pricing as any).maxCapacity ?? guideRole?.maxCapacity ?? null;
  const qty                   = sel._guideQty ?? 1;
  if (!maxCap) return (pricePerGuide * qty) / pax;
  const guidesNeeded = Math.ceil(pax / maxCap);
  return (pricePerGuide * guidesNeeded) / pax;
}
// ─────────────────────────────────────────────────────────────────────────────
// Single supplement calculation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Package-based single supplement contribution for a hotel priced via
 * assigned packages instead of room-type lines (`_usePackagePricing` /
 * package-only hotels). Mirrors the two room-based cases in
 * `computeSingleSupplement` below, but sourced from each package's selected
 * pricing rows instead of `pricing.roomPrices`:
 *
 * Case 1 — a selected row's label includes "single supplement" (e.g. the
 *   default "Single Supplement Surcharge" row) → use its price directly,
 *   exactly like a predefined single-supplement room type.
 *
 * Case 2 — no such row selected, but the package has both a selected
 *   "single" row (Single Room Basis) and a selected "twin"/"double" row
 *   → contribution = singlePrice − doublePrice. Both prices are already
 *   per-person (packages are always priced per person), so — unlike room
 *   pricing, where the double ROOM price must be halved — no /2 is applied
 *   here; that halving is what distinguishes package pricing from room
 *   pricing and must NOT be reused for packages.
 *
 * A hotel can have more than one assigned package; contributions from all
 * of its packages are summed.
 */
function packageSingleSupplementContribution(
  sel: any,
  isGit: boolean,
  isFit: boolean,
  nprRate: number,
  agentMarkupPct: number | null,
): { predefined: number; single: number; double: number } {
  const vendorCurrency: string = (sel.vendorCurrency ?? sel.currency ?? "NPR").toUpperCase();
  const isVendorNPR = vendorCurrency !== "USD";
  const hasAgentMatch = agentMarkupPct !== null;

  const assignedPackages: Array<{
    packageId: string;
    selectedPricingRowIds: string[];
    pricingRows: Array<{ id: string; label: string; nett: number; fit: number; git: number }>;
  }> = sel._assignedPackages ?? [];

  const priceOf = (row: { nett: number; fit: number; git: number }): number => {
    const raw = hasAgentMatch
      ? row.nett
      : isGit
      ? (row.git > 0 ? row.git : row.nett)
      : isFit
      ? (row.fit > 0 ? row.fit : row.nett)
      : row.nett;
    return isVendorNPR ? raw / nprRate : raw;
  };

  let predefined = 0;
  let single = 0;
  let double = 0;

  for (const pkg of assignedPackages) {
    // Package with a bundled room: single occupancy pays the whole room, twin sharing pays half of
    // it per person — so the supplement is the other half (room ÷ 2), same as room-priced hotels.
    const roomCharge = packageRoomCharge(sel, pkg, 1, isGit, isFit, nprRate, agentMarkupPct);
    if (roomCharge) {
      single += roomCharge.roomTotalUsd;
      double += roomCharge.roomTotalUsd / 2;
      continue;
    }
    const selectedRows = (pkg.pricingRows ?? []).filter(r =>
      pkg.selectedPricingRowIds?.includes(r.id),
    );
    if (!selectedRows.length) continue;

    // ── Case 1: "Single Supplement Surcharge" (or similarly-named) row is
    // selected on this package → its price IS the supplement, used directly.
    const supplementRow = selectedRows.find(r =>
      r.label.toLowerCase().includes("single supplement"),
    );
    if (supplementRow) {
      predefined += priceOf(supplementRow);
      continue;
    }

    // ── Case 2: derive from selected single / twin-double basis rows.
    // Exclude "single supplement" from this match too (already handled
    // above) so a package with ONLY a supplement row selected doesn't fall
    // through here and get misread as a "single" basis row.
    const singleRow = selectedRows.find(r => {
      const lower = r.label.toLowerCase();
      return lower.includes("single") && !lower.includes("single supplement");
    });
    const doubleRow = selectedRows.find(r =>
      r.label.toLowerCase().includes("twin") || r.label.toLowerCase().includes("double"),
    );
    if (!singleRow || !doubleRow) continue;

    single += priceOf(singleRow);
    double += priceOf(doubleRow); // per-person already — no /2 (see doc comment above)
  }

  return { predefined, single, double };
}

/**
 * Single Supplement — per-hotel breakdown.
 *
 * `computeHotelSingleSupplementContribution` runs the exact same per-hotel
 * logic `computeSingleSupplement` always has, but returns a structured
 * result for ONE hotel instead of silently adding into running totals — this
 * is what powers the "Compare" popover on the Single Supplement row (see
 * PriceVerify.ts / PricingSheet.tsx), which needs to show exactly which
 * hotels were used, which were left out (and why), and whether each one's
 * contribution still matches the item's current price.
 */
export type SingleSupplementCase = "predefined" | "calculated" | "package-predefined" | "package-calculated";

export interface SingleSupplementHotelResult {
  /** False when this hotel/day contributed nothing to the supplement — see `reason`. */
  included: boolean;
  /** Only set when included === false — plain-English reason this row was left out. */
  reason?: string;
  /** Only set when included === true — which of the two supplement rules applied. */
  case?: SingleSupplementCase;
  /** "calculated" / "package-calculated" only — the single-occupancy amount used. */
  singleAmount?: number;
  /** "calculated" / "package-calculated" only — the double-occupancy PER-PERSON (÷2) amount used. */
  doubleHalfAmount?: number;
  /**
   * This hotel's own contribution toward the sheet-wide total:
   *  - "predefined" / "package-predefined": the supplement room/row price itself.
   *  - "calculated" / "package-calculated": singleAmount − doubleHalfAmount, UNFLOORED
   *    (can be negative) — the sheet only floors the grand total at $0 once,
   *    across every "calculated" hotel combined, never per hotel (see
   *    buildSingleSupplementBreakdown).
   */
  contribution: number;
}

export function computeHotelSingleSupplementContribution(
  h: any,
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): SingleSupplementHotelResult {
  if (!h.vendorId) {
    return { included: false, reason: "No vendor selected for this hotel row.", contribution: 0 };
  }
  // Trekking lodges/teahouses don't price single-vs-double occupancy the
  // way hotels do — single supplement never applies to them.
  if (h.isTrekkingLodge) {
    return { included: false, reason: "Trekking lodge/teahouse — single supplement doesn't apply.", contribution: 0 };
  }

  const pricing = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd);
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const nprRate = pricing.nprPerUsd ?? nprPerUsd ?? 134;

  const agentPricingArr = h.agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
  const agentMarkupPct: number | null =
    selectedAgentNames?.length
      ? (agentPricingArr?.find(ap => selectedAgentNames!.includes(ap.agent))?.markup ?? null)
      : null;

  // ── Package-priced hotels ──────────────────────────────────────────
  // Mirrors hotelCostPerPax's own precedence exactly (hasAssignedPackages
  // && (_usePackagePricing || !hasRoomPrices)) so the supplement pulled
  // from a package's pricing rows lines up with whichever rate the
  // Accommodation section itself is actually charging.
  const assignedPackages: any[] = h._assignedPackages ?? [];
  const hasAssignedPackages = assignedPackages.some(isPricedHotelPackage);
  // A package-bundled room is priced from the package, not the rate card — always use the package path.
  const hasPackageRoom = assignedPackages.some(isPackageRoomPriced);
  const hasRoomPrices = Object.keys(pricing.roomPrices).length > 0;

  // Rooms the office actually selected for this hotel — the SAME source (and the
  // same `?? []` treatment) hotelCostPerPax() uses to decide whether a room is
  // being charged at all. No selected room = a meals/extras-only (or package-only)
  // hotel: nobody is booked into a room there, so there is no single room to
  // surcharge, and the rate card's room lines must not be consulted.
  const selectedRooms: Array<{ roomTypeName: string; capacity: number }> =
    h._assignedRoomTypes ?? h._assignedRooms ?? [];
  const noRoomSelected = selectedRooms.length === 0;

  // A package with no room selected is charged on its own (see hotelCostPerPax), so
  // its supplement comes from the package rows even when the hotel also has room
  // rates and `_usePackagePricing` was reset to false by the room editor.
  if (hasAssignedPackages && (hasPackageRoom || h._usePackagePricing || !hasRoomPrices || noRoomSelected)) {
    const { predefined, single, double } = packageSingleSupplementContribution(
      h, isGit, isFit, nprRate, agentMarkupPct,
    );
    if (predefined > 0) {
      return { included: true, case: "package-predefined", contribution: predefined };
    }
    if (single > 0 || double > 0) {
      return {
        included: true, case: "package-calculated",
        singleAmount: single, doubleHalfAmount: double, contribution: single - double,
      };
    }
    return {
      included: false,
      reason: "Assigned package has no Single Supplement, or Single + Twin/Double, pricing rows selected.",
      contribution: 0,
    };
  }

  // ── Meals/extras-only hotel: no room selected, no priced package ──────
  // Mirrors hotelCostPerPax's "Meals/extras-only mode" — such a hotel contributes
  // no room cost, so it must not contribute a single supplement either. Without
  // this check the code below would pick a single and a double line off the
  // hotel's rate card (or a predefined "Single Supplement" room) for a room the
  // office never selected.
  if (noRoomSelected) {
    return {
      included: false,
      reason: "No room selected for this hotel (meals/extras only) — single supplement doesn't apply.",
      contribution: 0,
    };
  }

  const allLines = Object.values(pricing.roomPrices);
  if (!allLines.length) {
    return { included: false, reason: "No room prices configured for this hotel.", contribution: 0 };
  }

  const vendorCurrency: string = (pricing as any).vendorCurrency ?? h.vendorCurrency ?? "NPR";
  const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";

  // ── Case 1: hotel has a predefined single supplement room type ──
  // Use the supplement room price DIRECTLY — it is the supplement amount, not a room to stay in.
  const supplementLine = allLines.find(r =>
    r.roomTypeName.toLowerCase().includes("single supplement")
  );

  if (supplementLine) {
    const amount = resolveRoomUsdPrice(supplementLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
    return { included: true, case: "predefined", contribution: amount };
  }

  // ── Case 2: no predefined supplement — single vs. double/2 ──
  // Exclude extra-bed and supplement-named room types from the single/double lookup.
  const usableLines = allLines.filter(r => {
    const lower = r.roomTypeName.toLowerCase();
    return !lower.includes("extra") && !lower.includes("single supplement");
  });
  const effectiveLines = usableLines.length ? usableLines : allLines;

  const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
    h._assignedRoomTypes ?? h._assignedRooms ?? [];
  const assignedSingleName = assignedRooms.find((r: any) => r.capacity === 1)?.roomTypeName;

  // The double (twin) line is the one actually charged for the group — selected room first,
  // then same meal plan, then capacity-only (see findHotelRoomLine).
  const doubleLine: RoomPriceLine = findHotelRoomLine(pricing.roomPrices, effectiveLines, assignedRooms, 2);

  // Only contribute if a true capacity-1 room exists — no fallback to cap-2.
  // Prefer the selected single, then a single on the SAME meal plan as the double
  // (Twin EP → Single EP), so the supplement never mixes BB and EP rates.
  const singleCandidates = effectiveLines.filter(r => r.capacity === 1);
  const singleLine: RoomPriceLine | null =
    (assignedSingleName && pricing.roomPrices[assignedSingleName]?.capacity === 1
      ? pricing.roomPrices[assignedSingleName]
      : null) ??
    singleCandidates.find(r => roomPlanKey(r.roomTypeName) === roomPlanKey(doubleLine?.roomTypeName)) ??
    singleCandidates[0] ??
    null;

  if (!singleLine) {
    return { included: false, reason: "No single-occupancy (capacity-1) room type found for this hotel.", contribution: 0 };
  }

  const singleAmount = resolveRoomUsdPrice(singleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
  const doubleHalfAmount = resolveRoomUsdPrice(doubleLine, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct) / 2;

  return { included: true, case: "calculated", singleAmount, doubleHalfAmount, contribution: singleAmount - doubleHalfAmount };
}

/** One hotel/day's Single Supplement result, plus which selection it came from. */
export interface SingleSupplementBreakdownRow extends SingleSupplementHotelResult {
  dayNumber: number;
  vendorName: string;
  vendorId?: string | null;
  /** Index into `days` / that day's `hotelSelections` — lets the UI locate the underlying selection. */
  _dayIndex: number;
  _selIndex: number;
}

export interface SingleSupplementBreakdown {
  /** The exact figure the sheet shows for Single Supplement — same as computeSingleSupplement(). */
  total: number;
  predefinedTotal: number;
  /** Sum of `singleAmount` across every "calculated"/"package-calculated" hotel, BEFORE flooring. */
  calculatedSingleTotal: number;
  /** Sum of `doubleHalfAmount` across every "calculated"/"package-calculated" hotel, BEFORE flooring. */
  calculatedDoubleTotal: number;
  /** One row per hotel selection on the itinerary — both included and left-out. */
  rows: SingleSupplementBreakdownRow[];
  /** Sum of the single supplements entered on Partner Inbound day items (already included in `total`). */
  partnerInboundTotal: number;
}

/**
 * Full, itemized version of computeSingleSupplement — every contributing (and
 * excluded) hotel selection, plus the running totals the final figure is built
 * from. `computeSingleSupplement` below is just `.total` off of this.
 */
export function buildSingleSupplementBreakdown(
  days: any[],
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): SingleSupplementBreakdown {
  const rows: SingleSupplementBreakdownRow[] = [];
  let predefinedTotal = 0;
  let calculatedSingleTotal = 0;
  let calculatedDoubleTotal = 0;
  let partnerInboundTotal = 0;

  days.forEach((day, dayIndex) => {
    // Partner Inbound items carry their own single supplement amount, added
    // as entered (no margin). Kept out of `rows` so the hotel Compare popover
    // is unaffected.
    (day.activitySupplierSelections ?? []).forEach((sup: any) => {
      if (sup?.vendorId && isPartnerInboundSelection(sup)) partnerInboundTotal += getSingleSupplement(sup);
    });
    (day.hotelSelections ?? []).forEach((h: any, selIndex: number) => {
      const r = computeHotelSingleSupplementContribution(h, nprPerUsd, gitFitType, selectedAgentNames);
      rows.push({
        ...r,
        dayNumber: day.dayNumber,
        vendorName: h.vendorName ?? "Unnamed hotel",
        vendorId: h.vendorId ?? null,
        _dayIndex: dayIndex,
        _selIndex: selIndex,
      });
      if (r.included) {
        if (r.case === "predefined" || r.case === "package-predefined") {
          predefinedTotal += r.contribution;
        } else {
          calculatedSingleTotal += r.singleAmount ?? 0;
          calculatedDoubleTotal += r.doubleHalfAmount ?? 0;
        }
      }
    });
  });

  // predefined: sum of all supplement room type prices (used directly)
  // calculated: sum of single prices minus sum of double/2 prices — floored
  // ONCE across every calculated hotel combined, not hotel-by-hotel (see
  // SingleSupplementHotelResult.contribution doc comment above).
  const total = predefinedTotal + Math.max(calculatedSingleTotal - calculatedDoubleTotal, 0) + partnerInboundTotal;
  return { total, predefinedTotal, calculatedSingleTotal, calculatedDoubleTotal, rows, partnerInboundTotal };
}

/**
 * Compute the single supplement for an itinerary.
 *
 * A hotel only contributes when a room is actually selected for it (or it is
 * priced by an assigned package). A hotel added with just Meals & Extras and
 * no room contributes nothing.
 *
 * Two cases per hotel:
 *
 * Case 1 — Hotel has a room type whose name includes "single supplement"
 *   (e.g. "Single Supplement", "Super Single Supplement", "Deluxe Single Supplement Room")
 *   → Use that room type's price directly as the hotel's supplement contribution.
 *
 * Case 2 — Hotel has no such room type
 *   → supplement contribution = singleRoomPrice − (doubleRoomPrice / 2)
 *
 * Package-priced hotels (`_usePackagePricing`) follow the same two cases but
 * sourced from their assigned packages' pricing rows — see
 * `packageSingleSupplementContribution` above.
 *
 * Final result:
 *   SUM(predefined supplement prices)
 *   + ( SUM(single prices of hotels without supplement) − SUM(double per-pax prices of those hotels) )
 *
 * This is just the `.total` of `buildSingleSupplementBreakdown` — see that
 * function for the itemized, per-hotel version (used/left-out list + reasons)
 * that powers the Single Supplement row's Compare popover.
 */
export function computeSingleSupplement(
  days: any[],
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): number {
  return buildSingleSupplementBreakdown(days, nprPerUsd, gitFitType, selectedAgentNames).total;
}

/**
 * ── Tour Leader hotel costing ────────────────────────────────────────────────
 *
 * The tour leader(s) stay in the SAME hotel the group is booked into on each
 * day — Hotel A on Day 1, Hotel B on Day 2, etc. — but their room(s) are
 * driven by the capacity tier(s) configured on the itinerary
 * (e.g. 1× Capacity-2 room + 1× Capacity-1 room), NOT by the group's own
 * room assignment.
 *
 * For each day/hotel:
 *   1. Resolve that hotel's room price for each configured tour-leader
 *      capacity tier (matching by capacity, same fallback order as the
 *      group's own room resolution: exact capacity → next size up → first
 *      available line).
 *   2. Multiply by the configured quantity for that tier and sum across all
 *      configured tiers for that hotel/day.
 *
 * Some properties instead charge a fixed, separately negotiated rate for a
 * Nepalese Tour Leader ("NTL") rather than pricing off the group's own room
 * tiers — `h._tourLeaderManualRoomPrice` (set from the pricing sheet's Tour
 * Leader row — see PricingSheet.tsx's TourLeaderPriceOverridePopover / the
 * itinerary pricing page's onSetTourLeaderRoomPrice handler) overrides steps
 * 1–2 above entirely for that hotel: the number entered there becomes the
 * hotel's whole Tour Leader accommodation charge for the day.
 *
 * This is a FLAT operator cost (tour leaders don't pay, the operator does),
 * but it is still spread across every pax column on the costing sheet — each
 * column represents a different group-size scenario, so the column's share
 * is `totalUsd / thatColumn'sPax`. Each column's value can be individually
 * zeroed out (via `_tourLeaderColumnOverrides`, parallel to `paxList`)
 * without affecting any other column, mirroring how guide-cost cells work.
 * Excluding the whole row (`_tourLeaderExcluded`) removes it from every
 * column at once. Both apply the same way whether the row's total came from
 * the auto room-price calculation or a manual override.
 */
export interface TourLeaderHotelLine {
  dayNumber: number;
  vendorName: string;
  totalUsd: number;
  /** Per-column value (parallel to `paxList`) — `totalUsd / pax` unless overridden for that column. */
  costs: number[];
  /** Index into `days` — lets the UI locate the underlying hotel selection. */
  _dayIndex: number;
  /** Index into that day's `hotelSelections` — lets the UI locate the underlying hotel selection. */
  _selIndex: number;
  /** True when `totalUsd` came from `h._tourLeaderManualRoomPrice` rather than the auto room-price calculation. */
  isManualPrice?: boolean;
}

/** Builds the per-column `costs` array for a Tour Leader line: `totalUsd / pax`
 * for each column, unless that column has a `_tourLeaderColumnOverrides` entry. */
function buildTourLeaderColumnCosts(
  target: any,
  totalUsd: number,
  paxList: number[],
): number[] {
  const overrides: Array<number | null | undefined> = target?._tourLeaderColumnOverrides ?? [];
  return paxList.map((pax, paxIdx) => {
    const override = overrides[paxIdx];
    if (override !== undefined && override !== null) return override;
    return pax > 0 ? totalUsd / pax : totalUsd;
  });
}

function normalizeRoomName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

function findTourLeaderLineForCap(
  effectiveLines: RoomPriceLine[],
  assignedRooms: Array<{ roomTypeName: string; capacity: number }>,
  roomPrices: Record<string, RoomPriceLine>,
  targetCap: number,
  targetRoomTypeName?: string | null,
): RoomPriceLine | null {
  if (!effectiveLines.length) return null;

  const findByName = (name: string | null | undefined): RoomPriceLine | null => {
    if (!name) return null;
    if (roomPrices[name]) return roomPrices[name];
    const target = normalizeRoomName(name);
    if (!target) return null;
    const match = Object.values(roomPrices).find(r => normalizeRoomName(r.roomTypeName) === target);
    return match ?? null;
  };

  // 1. Exact (or case/whitespace-insensitive) room-name match — the tour
  //    leader tier was built directly from a room actually selected in the
  //    costing hotel section, so reuse that exact rate by name when this
  //    hotel still offers a room of that name.
  const byName = findByName(targetRoomTypeName);
  if (byName) return byName;
  // 2-5. The group's own assigned room at the matching capacity, else the same
  //    meal plan at that capacity, else capacity-only (see findHotelRoomLine).
  return findHotelRoomLine(roomPrices, effectiveLines, assignedRooms, targetCap) ?? effectiveLines[0];
}

export function computeTourLeaderHotelCosting(
  days: any[],
  tourLeaderRooms: Array<{ roomTypeName: string; capacity: number; quantity: number }>,
  nprPerUsd: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
  paxList: number[] = [],
  packageBases?: PackageBasisLite[] | null,
): TourLeaderHotelLine[] {
  if (!tourLeaderRooms?.length) return [];

  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const lines: TourLeaderHotelLine[] = [];

  days.forEach((day: any, dayIndex: number) => {
    (day.hotelSelections ?? []).forEach((h: any, selIndex: number) => {
      if (!h.vendorId) return;
      // "Remove whole row" — this hotel is excluded from tour leader costing entirely.
      if (h._tourLeaderExcluded) return;

      // ── Manual "Nepalese Tour Leader" room price override ────────────────
      // Some properties charge a separately negotiated, fixed rate for a
      // Nepalese Tour Leader instead of pricing their room off the group's
      // own room-price tiers (the auto behaviour below). When set, this
      // REPLACES the entire auto-derived total for this hotel — the figure
      // entered here is meant to be the hotel's own all-in Tour Leader
      // accommodation charge for the day, not one more thing to add the
      // room-price/meals calculation on top of. It still gets divided across
      // pax columns exactly like the auto total does (buildTourLeaderColumnCosts
      // doesn't care where totalUsd came from), and `_tourLeaderZeroed` /
      // `_tourLeaderColumnOverrides` still apply on top of it unchanged.
      const manualPrice = h._tourLeaderManualRoomPrice;
      if (manualPrice != null && Number.isFinite(Number(manualPrice))) {
        let hotelTotal = Math.max(Number(manualPrice), 0);
        if (h._tourLeaderZeroed) hotelTotal = 0;

        if (hotelTotal > 0 || h._tourLeaderZeroed || (h._tourLeaderColumnOverrides?.length ?? 0) > 0) {
          lines.push({
            dayNumber: day.dayNumber,
            vendorName: h.vendorName,
            totalUsd: hotelTotal,
            costs: buildTourLeaderColumnCosts(h, hotelTotal, paxList),
            _dayIndex: dayIndex,
            _selIndex: selIndex,
            isManualPrice: true,
          });
        }
        return;
      }

      // Prefer the pricing snapshot that was already resolved and persisted
      // for this hotel selection (h._pricing, saved by the plan editor at
      // add/edit time). Re-deriving from hotelInventory/rooms here can come
      // back empty for itineraries loaded straight from the API, where
      // hotelInventory may be stripped/empty and the flat `rooms` array can
      // still carry stale zeroed placeholder prices. Falling back to a fresh
      // buildHotelPricing() call only when no usable snapshot exists keeps
      // this resilient either way.
      const savedPricing = h._pricing && h._pricing.type === "hotel" ? h._pricing : null;
      const savedHasPrices = !!savedPricing && Object.keys(savedPricing.roomPrices ?? {}).length > 0;

      const recomputed = buildHotelPricing({ ...h, _nprPerUsd: nprPerUsd }, nprPerUsd);
      const recomputedHasPrices = Object.keys(recomputed.roomPrices ?? {}).length > 0;

      const pricing = savedHasPrices ? savedPricing! : recomputed;

      const nprRate = pricing.nprPerUsd ?? recomputed.nprPerUsd ?? nprPerUsd ?? 134;

      const agentPricingArr = h.agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
      const agentMarkupPct: number | null =
        selectedAgentNames?.length
          ? (agentPricingArr?.find(ap => selectedAgentNames!.includes(ap.agent))?.markup ?? null)
          : null;

      // ── Package pricing path ────────────────────────────────────────────
      // Mirrors hotelCostPerPax's own precedence exactly (hasAssignedPackages
      // && (_usePackagePricing || !hasRoomPrices)) so a package-priced hotel
      // like this gives the tour leader the SAME single/twin rate shown in
      // the main Accommodation section, instead of silently falling back to
      // — or, since package hotels often have no room-price lines at all,
      // entirely missing — a room-price-based line.
      const assignedPackages: any[] = h._assignedPackages ?? [];
      const hasAssignedPackages = assignedPackages.some(isPricedHotelPackage);
      const hasPackageRoom = assignedPackages.some(isPackageRoomPriced);
      const hasRoomPrices = Object.keys(pricing.roomPrices ?? {}).length > 0;

      if (hasAssignedPackages && (hasPackageRoom || h._usePackagePricing || !hasRoomPrices)) {
        // Meals & Extras selected on this hotel apply to the tour leader(s)
        // too, exactly like the accommodation rows — a per-person charge,
        // multiplied by how many tour leaders are actually staying here.
        const packageAssignedRooms: Array<{ roomTypeName: string; capacity: number }> =
          h._assignedRoomTypes ?? h._assignedRooms ?? [];
        const packageVendorCurrency: string =
          (pricing as any).vendorCurrency ?? (recomputed as any).vendorCurrency ?? h.vendorCurrency ?? "NPR";
        const packageIsVendorNPR = packageVendorCurrency.toUpperCase() !== "USD";
        const extraMealCostPerPerson = resolveExtraMealCostPerPerson(
          h, packageAssignedRooms, isGit, isFit, packageIsVendorNPR, nprRate, agentMarkupPct,
        );

        let hotelTotal = 0;
        for (const tlRoom of tourLeaderRooms) {
          const requestedCap = Math.max(tlRoom.capacity ?? 1, 1);
          const tlQuantity = Math.max(tlRoom.quantity || 1, 1);
          // Package rows only ever distinguish "single" occupancy vs
          // "twin/double" occupancy (see packageCostPerPax) — a capacity-1
          // tour leader tier maps to the single row, capacity-2+ maps to the
          // twin/double row. That per-person rate is then scaled by how many
          // people this tier actually represents (capacity × quantity),
          // exactly like a real single room and a real twin room would.
          const perPersonPax = requestedCap === 1 ? 1 : 2;
          const perPersonPrice = packageCostPerPax(h, perPersonPax, isGit, isFit, nprRate, agentMarkupPct, packageBases);
          hotelTotal += (perPersonPrice + extraMealCostPerPerson) * requestedCap * tlQuantity;
        }

        // Legacy flat "zero whole row" flag — superseded by per-column
        // `_tourLeaderColumnOverrides`, but still honored if present.
        if (h._tourLeaderZeroed) hotelTotal = 0;

        if (hotelTotal > 0 || h._tourLeaderZeroed || (h._tourLeaderColumnOverrides?.length ?? 0) > 0) {
          lines.push({
            dayNumber: day.dayNumber,
            vendorName: h.vendorName,
            totalUsd: hotelTotal,
            costs: buildTourLeaderColumnCosts(h, hotelTotal, paxList),
            _dayIndex: dayIndex,
            _selIndex: selIndex,
          });
        }
        return;
      }

      // ── Room-price path ──────────────────────────────────────────────────
      const allLines: RoomPriceLine[] = Object.values(pricing.roomPrices);

      // Last-resort fallback: if the chosen source ended up empty but the
      // other one has data, use that instead.
      const finalLines: RoomPriceLine[] = allLines.length ? allLines : Object.values(recomputed.roomPrices);
      // NOTE: intentionally NOT bailing out here even when finalLines is
      // empty (hotel has no room-price rows at all) — findTourLeaderLineForCap
      // safely returns null for an empty line list, and the "if (!line)"
      // branch below already charges the selected meals/extras cost for
      // each tour-leader tier in that case. Returning early here used to
      // skip that branch entirely and silently drop the meal cost.

      const effectiveLines = finalLines.filter(r => !isExtraBed(r.roomTypeName));
      const usable = effectiveLines.length ? effectiveLines : finalLines;

      const vendorCurrency: string =
        (pricing as any).vendorCurrency ?? (recomputed as any).vendorCurrency ?? h.vendorCurrency ?? "NPR";
      const isVendorNPR = vendorCurrency.toUpperCase() !== "USD";

      const assignedRooms: Array<{ roomTypeName: string; capacity: number }> =
        h._assignedRoomTypes ?? h._assignedRooms ?? [];

      const roomPricesLookup: Record<string, RoomPriceLine> =
        Object.keys(pricing.roomPrices ?? {}).length ? pricing.roomPrices : recomputed.roomPrices;

      // Meals & Extras selected on this hotel apply to the tour leader(s)
      // too, exactly like the accommodation rows — a per-person charge,
      // multiplied by how many tour leaders are actually staying here.
      const extraMealCostPerPerson = resolveExtraMealCostPerPerson(
        h, assignedRooms, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct,
      );

      let hotelTotal = 0;
      for (const tlRoom of tourLeaderRooms) {
        const requestedCap = tlRoom.capacity ?? 1; // guard against legacy data missing capacity
        const tlQuantity = Math.max(tlRoom.quantity || 1, 1);
        const line = findTourLeaderLineForCap(usable, assignedRooms, roomPricesLookup, requestedCap, tlRoom.roomTypeName);
        if (!line) {
          // Even if no room-price line is found for this tier, the tour
          // leaders staying in it still incur the selected meals/extras cost.
          hotelTotal += extraMealCostPerPerson * Math.max(requestedCap, 1) * tlQuantity;
          continue;
        }
        const rawPriceUsd = resolveRoomUsdPrice(line, isGit, isFit, isVendorNPR, nprRate, agentMarkupPct);
        // If the resolved room has a higher capacity than requested (fallback scenario),
        // normalize proportionally so a cap-1 leader in a cap-2 hotel pays half the
        // double-room price — consistent with the group's own hotelCostPerPax behaviour.
        const effectiveLineCap = Math.max(line.capacity ?? 1, 1);
        const priceUsd =
          effectiveLineCap > requestedCap
            ? rawPriceUsd * (requestedCap / effectiveLineCap)
            : rawPriceUsd;
        hotelTotal += (priceUsd + extraMealCostPerPerson * Math.max(requestedCap, 1)) * tlQuantity;
      }

      // Legacy flat "zero whole row" flag — superseded by per-column
      // `_tourLeaderColumnOverrides`, but still honored if present.
      if (h._tourLeaderZeroed) hotelTotal = 0;

      if (hotelTotal > 0 || h._tourLeaderZeroed || (h._tourLeaderColumnOverrides?.length ?? 0) > 0) {
        lines.push({
          dayNumber: day.dayNumber,
          vendorName: h.vendorName,
          totalUsd: hotelTotal,
          costs: buildTourLeaderColumnCosts(h, hotelTotal, paxList),
          _dayIndex: dayIndex,
          _selIndex: selIndex,
        });
      }
    });
  });

  return lines;
}

/**
 * ── Tour Leader item costing (Permits, Airline, Activity Suppliers) ─────────
 *
 * The tour leader(s) also need a permit, airline seat, and activity-supplier
 * service alongside the group on the days those items are selected. Unlike
 * the per-pax columns (where the price is divided across paying pax), the
 * tour leader cost for these items is the selection's unit price multiplied
 * by the number of tour leaders — e.g. permit $100 × 3 tour leaders = $300.
 *
 * This mirrors computeTourLeaderHotelCosting: a FLAT operator cost, not
 * divided per pax, rendered as its own breakdown + total.
 */
export interface TourLeaderItemLine {
  dayNumber: number;
  category: "Permit" | "Airline" | "Activity Supplier";
  label: string;
  unitPrice: number;
  totalUsd: number;
  /** Per-column value (parallel to `paxList`) — `totalUsd / pax` unless overridden for that column. */
  costs: number[];
  /** Index into `days` — lets the UI locate the underlying selection. */
  _dayIndex: number;
  /** Index into the day's permitSelections/airlineSelections/activitySupplierSelections. */
  _selIndex: number;
  /** Which array `_selIndex` refers to — lets the UI locate the underlying selection. */
  _selectionType: "permit" | "airline" | "activitySupplier";
  /** True when `unitPrice` came from the selection's `_tourLeaderManualUnitPrice` rather than the auto-assigned price. */
  isManualPrice?: boolean;
}

/**
 * Manual per-tour-leader price for a Permit / Airline / Activity Supplier
 * selection (set from the pencil icon on that Tour Leader row in the pricing
 * sheet). When present it REPLACES the auto-assigned unit price for the tour
 * leader line; the total is still `unit × tourLeaderCount`, split per pax
 * column as usual. Returns null when no valid override is set.
 */
function tourLeaderManualUnitPrice(sel: any): number | null {
  const v = sel?._tourLeaderManualUnitPrice;
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function computeTourLeaderItemsCosting(
  days: any[],
  tourLeaderCount: number,
  selectedAgentNames?: string[] | null,
  paxList: number[] = [],
): TourLeaderItemLine[] {
  if (!tourLeaderCount || tourLeaderCount <= 0) return [];

  const lines: TourLeaderItemLine[] = [];

  days.forEach((day: any, dayIndex: number) => {
    // Permits — flat price per person, same for every tour leader
    (day.permitSelections ?? []).forEach((p: any, selIndex: number) => {
      if (!p.serviceId || !p._pricing) return;
      if (p._tourLeaderExcluded) return;
      const pricing = p._pricing as Extract<SelectionPricing, { type: "permit" }>;
      let unitPrice = permitCostPerPax(pricing, selectedAgentNames);
      const manualUnit = tourLeaderManualUnitPrice(p);
      if (manualUnit !== null) unitPrice = manualUnit;
      if (p._tourLeaderZeroed) unitPrice = 0;
      if (unitPrice <= 0 && manualUnit === null && !p._tourLeaderZeroed && (p._tourLeaderColumnOverrides?.length ?? 0) === 0) return;
      const totalUsd = unitPrice * tourLeaderCount;
      lines.push({
        dayNumber: day.dayNumber,
        category: "Permit",
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName,
        unitPrice,
        totalUsd,
        costs: buildTourLeaderColumnCosts(p, totalUsd, paxList),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
        _selectionType: "permit",
        isManualPrice: manualUnit !== null,
      });
    });

    // Airline — intentionally NOT part of Tour Leader costing: airfare rows are never listed in, or added to, the
    // Tour Leader section (the tour leader's flights are not costed here).

    // Activity Suppliers — use the agent-converted price only when the
    // itinerary's selected agent matches the vendor's agentPricing entry,
    // same matching rule as activitySupplierCostPerPax.
    (day.activitySupplierSelections ?? []).forEach((sup: any, selIndex: number) => {
      if (!sup.vendorId || !sup._pricing) return;
      if (sup._tourLeaderExcluded) return;
      const pricing = sup._pricing as Extract<SelectionPricing, { type: "activitySupplier" }>;
      const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null =
        sup?.agentPricing ?? null;
      const agentMatches =
        !!selectedAgentNames?.length &&
        !!agentPricingArr?.length &&
        agentPricingArr.some(ap => selectedAgentNames!.includes(ap.agent));
      let unitPrice =
        agentMatches && pricing.agentPricePerPerson != null
          ? pricing.agentPricePerPerson
          : (pricing.pricePerPerson ?? 0);
      // Package-priced supplier: sum the assigned packages' per-person price
      // at the itinerary's full group size (same figure the main sheet shows
      // in its last pax column).
      if (hasPricedActivityPackages(sup)) {
        const refPax = paxList.length ? Math.max(...paxList) : 1;
        unitPrice = activitySupplierPackageParts(sup, refPax, selectedAgentNames, null)
          .reduce((sum, part) => sum + part.cost, 0);
      }
      // Partner Inbound: same figure the main sheet shows in its last pax column.
      if (isPartnerInboundSelection(sup)) {
        const refPaxPi = paxList.length ? Math.max(...paxList) : 1;
        unitPrice = getPaxPrice(sup, refPaxPi);
      }
      const manualUnit = tourLeaderManualUnitPrice(sup);
      if (manualUnit !== null) unitPrice = manualUnit;
      if (sup._tourLeaderZeroed) unitPrice = 0;
      if (unitPrice <= 0 && manualUnit === null && !sup._tourLeaderZeroed && (sup._tourLeaderColumnOverrides?.length ?? 0) === 0) return;
      const totalUsd = unitPrice * tourLeaderCount;
      lines.push({
        dayNumber: day.dayNumber,
        category: "Activity Supplier",
        label: isPartnerInboundSelection(sup) ? `${sup.vendorName} – Partner Inbound` : sup.activityName ? `${sup.vendorName} – ${sup.activityName}` : sup.vendorName,
        unitPrice,
        totalUsd,
        costs: buildTourLeaderColumnCosts(sup, totalUsd, paxList),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
        _selectionType: "activitySupplier",
        isManualPrice: manualUnit !== null,
      });
    });
  });

  return lines;
}