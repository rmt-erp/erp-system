/**
 * ResolvePricing.ts
 *
 * Single source of truth for per-person cost calculation.
 *
 * The plan page calls `buildSelectionPricing(type, sel, raw, nprPerUsd)` at
 * add-time and stores the result as `sel._pricing`.
 * It also calls `buildHotelPricing(sel, nprPerUsd)` whenever room assignments
 * change.
 *
 * The pricing page calls `costPerPax(sel._pricing, sel, pax, gitFitType)`.
 *
 * HOW TO GET nprPerUsd
 * --------------------
 * import { inventoryApi } from "@/lib/api/vendorApi";
 * const rate = await inventoryApi.getUSDRate(); // returns currentRateToNpr, e.g. 134
 *
 * Pass it straight into buildSelectionPricing / buildHotelPricing.
 * The rate is stored on each _pricing snapshot so the pricing page never
 * needs to re-fetch it.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Currency conversion
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Convert a raw value to USD using the live NPR-per-USD rate.
 *
 * @param value       Raw amount in `sourceCurrency`
 * @param currency    Source currency code ("NPR", "USD", …)
 * @param nprPerUsd   NPR units per 1 USD — e.g. 134.  Comes from
 *                    inventoryApi.getUSDRate() → currentRateToNpr.
 *                    Falls back to 134 if not provided.
 */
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

export interface RoomPriceLine {
  roomTypeName: string;
  capacity:     number;
  nett:         number; // always USD
  fit:          number; // always USD
  git:          number; // always USD
}

/** Stored as `sel._pricing` on every selection object */
export type SelectionPricing =
  | { type: "hotel";     roomPrices: Record<string, RoomPriceLine>; nprPerUsd: number }
  | { type: "transport"; pricePerVehicle: number; vehicleCap: number | null; isReserved: boolean; agentPricePerVehicle?: number | null }
  | { type: "airline";   pricePerPerson: number }
  | { type: "guide";     pricePerGuide: number; maxCapacity: number | null }
  | { type: "permit";    pricePerPerson: number }
  | { type: "activity";  pricePerPerson: number };

// ─────────────────────────────────────────────────────────────────────────────
// Build pricing snapshot at add-time
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called in handleItemSelected for every type.
 *
 * @param nprPerUsd  Pass `await inventoryApi.getUSDRate()` here.
 *                   Store it on the itinerary/page state and reuse it —
 *                   don't fetch per item.
 */
export function buildSelectionPricing(
  type: "hotel" | "transport" | "airline" | "guide" | "permit" | "activity",
  sel: any,
  rawApiData: any,
  nprPerUsd?: number | null,
): SelectionPricing {
  switch (type) {
    case "hotel":     return buildHotelPricing(sel, nprPerUsd);
    case "transport": return buildTransportPricing(sel, rawApiData, nprPerUsd);
    case "airline":   return buildAirlinePricing(rawApiData, nprPerUsd);
    case "guide":     return buildGuidePricing(rawApiData, nprPerUsd);
    case "permit":    return buildPermitPricing(rawApiData, nprPerUsd);
    case "activity":  return buildActivityPricing(rawApiData);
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
  const vendorCurrency: string = sel.vendorCurrency ?? sel.currency ?? "NPR";
  const rate = nprPerUsd ?? sel._nprPerUsd ?? 134;
  const forceNPR = vendorCurrency.toUpperCase() !== "USD";

  const inventory: any[] = sel.hotelInventory ?? [];
  const activeInv        = inventory.find((s: any) => s.name === sel.selectedInventoryName) ?? inventory[0];
  const seasons: any[]   = activeInv?.seasons ?? [];
  const activeSeason     = seasons.find((s: any) => s.name === sel._selectedSeasonName) ?? seasons[0];
  const roomTypes: any[] = activeSeason?.roomTypes ?? [];

  const roomPrices: Record<string, RoomPriceLine> = {};

  for (const rt of roomTypes) {
    const key = rt.roomTypeName;

    const rawNett = extractRecordValue(rt.nettPayable, key);
    const rawFit  = extractRecordValue(rt.fit,         key);
    const rawGit  = extractRecordValue(rt.git,         key);

    roomPrices[key] = {
        roomTypeName: key,
        capacity:     rt.capacity ?? 2,
        nett:         Math.ceil(toUSD(rawNett, forceNPR ? "NPR" : vendorCurrency, rate) ?? 0),
        fit:          Math.ceil(toUSD(rawFit,  forceNPR ? "NPR" : vendorCurrency, rate) ?? 0),
        git:          Math.ceil(toUSD(rawGit,  forceNPR ? "NPR" : vendorCurrency, rate) ?? 0),
        };
  }

  // Fallback: no season room types → try flat rooms array
  if (Object.keys(roomPrices).length === 0) {
    for (const r of sel.rooms ?? []) {
      const flatCurrency = r.currency ?? vendorCurrency;
      roomPrices[r.roomTypeName] = {
        roomTypeName: r.roomTypeName,
        capacity:     r.capacity ?? 2,
        nett:         Math.ceil(toUSD(r.nettPayable ?? 0, "NPR", rate) ?? 0),
        fit:          Math.ceil(toUSD(r.fitPrice    ?? 0, "NPR", rate) ?? 0),
        git:          Math.ceil(toUSD(r.gitPrice    ?? 0, "NPR", rate) ?? 0),
        };
    }
  }

  return { type: "hotel", roomPrices, nprPerUsd: rate };
}

function extractRecordValue(record: Record<string, any> | undefined | null, key: string): number {
  if (!record) return 0;
  if (record[key] != null) return Number(record[key]);
  const first = Object.values(record)[0];
  return first != null ? Number(first) : 0;
}

// ── Transport ──────────────────────────────────────────────────────────────

function buildTransportPricing(
  sel: any,
  rawService: any,
  _nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "transport" }> {
  const rates: any[] = sel.allVehicleRates ?? rawService?.transportVendorRates ?? [];
  const selectedId   = sel.vehicleTypeId ?? null;
  const isReserved   = sel.isReserved ?? false;

  const rate = (selectedId ? rates.find((r: any) => r.vehicleTypeId === selectedId) : null) ?? rates[0];

  // Transport rates are already stored in USD
  const pricePerVehicle = rate?.reservationTotalUsd ?? rate?.totalUsd ?? 0;
  const vehicleCap      = rate?._inventoryCap ?? sel._vehicleCap ?? null;

  // Agent-specific price: prefer explicit agentTotalUsd on the matched rate.
  // If not present, agentPricing markup on sel is resolved later in transportCostPerPax.
  const agentPricePerVehicle: number | null =
    rate?.agentTotalUsd != null ? Number(rate.agentTotalUsd) : null;

  return { type: "transport", pricePerVehicle, vehicleCap, isReserved, agentPricePerVehicle };
}

// ── Airline ────────────────────────────────────────────────────────────────

function buildAirlinePricing(
  rawService: any,
  nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "airline" }> {
  const sectors: any[] = rawService?.airlineV2?.sectors ?? [];
  const sector         = sectors[0];

  // Prefer explicit USD fields; convert NPR fallback with live rate
  const pricePerPerson =
    sector?.economySellingUSD    != null ? Number(sector.economySellingUSD)    :
    sector?.commissionSellingUSD != null ? Number(sector.commissionSellingUSD) :
    sector?.economySellingNPR    != null ? toUSD(Number(sector.economySellingNPR), "NPR", nprPerUsd) :
    0;

  return { type: "airline", pricePerPerson };
}

// ── Guide ──────────────────────────────────────────────────────────────────

function buildGuidePricing(
  rawService: any,
  _nprPerUsd?: number | null,
): Extract<SelectionPricing, { type: "guide" }> {
  const rates: any[] = rawService?.guideStaffRates ?? [];
  const rate         = rates[0];

  // Guide rates are stored in USD already
  const pricePerGuide = rate?.totalUsd ?? rate?.baseRateWithMarkup ?? rate?.paymentPerDay ?? 0;

  return { type: "guide", pricePerGuide, maxCapacity: null };
}

// ── Permit ─────────────────────────────────────────────────────────────────

function buildPermitPricing(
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

  return { type: "permit", pricePerPerson };
}

// ── Activity ───────────────────────────────────────────────────────────────

function buildActivityPricing(
  rawActivity: any,
): Extract<SelectionPricing, { type: "activity" }> {
  return { type: "activity", pricePerPerson: Number(rawActivity?.sellingPrice ?? 0) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cost calculation (used by pricing page)
// ─────────────────────────────────────────────────────────────────────────────

export function costPerPax(
  pricing: SelectionPricing,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentIds?: string[] | null,
): number {
  if (pax <= 0) return 0;

  switch (pricing.type) {
    case "hotel":     return hotelCostPerPax(pricing, sel, pax, gitFitType, selectedAgentIds);
    case "transport": return transportCostPerPax(pricing, sel, pax, selectedAgentIds);
    case "airline":   return pricing.pricePerPerson;
    case "guide":     return guideCostPerPax(pricing, sel, pax);
    case "permit":    return pricing.pricePerPerson;
    case "activity":  return pricing.pricePerPerson;
  }
}

function hotelCostPerPax(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentIds?: string[] | null,
): number {
  const assigned: any[] = sel._assignedRoomTypes ?? sel._assignedRooms ?? [];
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";
  const nprRate: number = pricing.nprPerUsd ?? sel._nprPerUsd ?? 134;

  // Resolve agent markup from the hotel selection's stored agentPricing
  const agentPricingArr = sel.agentPricing as Array<{ agent: string; currency: string; markup: number }> | null | undefined;
  const agentMarkupPct: number | null =
    selectedAgentIds?.length
      ? (agentPricingArr?.find(ap => selectedAgentIds.includes(ap.agent))?.markup ?? null)
      : null;

  let totalRoomCost = 0;

  for (const ar of assigned) {
    const qty  = ar._quantity ?? 1;
    const line = pricing.roomPrices[ar.roomTypeName];
    if (!line) continue;

    let rawPrice: number;
    if (agentMarkupPct != null) {
      // Agent pricing: always base on nett, apply agent markup.
      // This is the agent's specific selling price, independent of GIT/FIT.
      rawPrice = line.nett * (1 + agentMarkupPct / 100);
    } else {
      rawPrice =
        isGit && line.git > 0 ? line.git :
        isFit && line.fit > 0 ? line.fit :
        line.nett;
    }

    // Always convert to USD regardless of what was stored
    const usdPrice = rawPrice > 500
      ? Math.ceil(rawPrice / nprRate)  // looks like NPR, convert it
      : rawPrice;                       // already USD

    totalRoomCost += usdPrice * qty;
  }

  return Math.ceil(totalRoomCost / pax);
}

function transportCostPerPax(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentIds?: string[] | null,
): number {
  const { pricePerVehicle, vehicleCap, isReserved } = pricing;
  const qty = sel._vehicleQty ?? 1;

  // Resolve agent-specific price per vehicle:
  // 1. Prefer explicit agentPricePerVehicle stored at build-time (from agentTotalUsd on the rate)
  // 2. Fall back to applying the matched agent markup% to the base pricePerVehicle
  let effectivePricePerVehicle = pricePerVehicle;
  if (selectedAgentIds?.length) {
    if (pricing.agentPricePerVehicle != null) {
      effectivePricePerVehicle = pricing.agentPricePerVehicle;
    } else {
      // Try to resolve markup from sel.agentPricing (same shape as hotels)
      const agentPricingArr: Array<{ agent: string; currency: string; markup: number }> | null | undefined =
        sel.agentPricing ?? null;
      const matchedMarkup = agentPricingArr?.find(ap => selectedAgentIds.includes(ap.agent))?.markup ?? null;
      if (matchedMarkup != null) {
        effectivePricePerVehicle = pricePerVehicle * (1 + matchedMarkup / 100);
      }
    }
  }

  if (!vehicleCap) {
    return (effectivePricePerVehicle * qty) / pax;
  }

  if (isReserved) {
    return (effectivePricePerVehicle * qty) / pax;
  }

  const needed = Math.ceil(pax / vehicleCap);
  return (effectivePricePerVehicle * needed) / pax;
}

function guideCostPerPax(
  pricing: Extract<SelectionPricing, { type: "guide" }>,
  sel: any,
  pax: number,
): number {
  const { pricePerGuide }     = pricing;
  const guideRole             = sel._guideRole ?? null;
  const maxCap: number | null = guideRole?.maxCapacity ?? null;
  const qty                   = sel._guideQty ?? 1;

  if (!maxCap) {
    return (pricePerGuide * qty) / pax;
  }

  const needed = Math.ceil(pax / maxCap);
  return (pricePerGuide * needed) / pax;
}