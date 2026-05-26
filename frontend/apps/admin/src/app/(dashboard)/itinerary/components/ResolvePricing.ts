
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
  nett:         number; // raw vendor currency (NPR or USD) — same base as AgentTab calcAgentPrice
  fit:          number; // raw vendor currency
  git:          number; // raw vendor currency
}

/** Stored as `sel._pricing` on every selection object */
export type SelectionPricing =
  | { type: "hotel";     roomPrices: Record<string, RoomPriceLine>; nprPerUsd: number; vendorCurrency: string }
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
  // Pass AGENT NAMES (not IDs) — vendor agentPricing[].agent stores the name string.
  selectedAgentNames?: string[] | null,
): number {
  if (pax <= 0) return 0;

  switch (pricing.type) {
    case "hotel":     return hotelCostPerPax(pricing, sel, pax, gitFitType, selectedAgentNames);
    case "transport": return transportCostPerPax(pricing, sel, pax, selectedAgentNames);
    case "airline":   return pricing.pricePerPerson * pax;
    case "guide":     return guideCostPerPax(pricing, sel, pax);
    case "permit":    return pricing.pricePerPerson * pax;
    case "activity":  return pricing.pricePerPerson;
  }
}

/**
 * Auto-select a default room assignment from roomPrices when none are stored.
 * Mirrors the plan-page autoAssignRooms logic:
 *   - groupSize=1 → prefer capacity-1, else capacity-2, else first
 *   - otherwise   → prefer capacity-2, else smallest capacity>=2, else first
 */
function defaultAssignedRooms(
  roomPrices: Record<string, RoomPriceLine>,
  pax: number,
): Array<{ roomTypeName: string; capacity: number; _quantity: number }> {
  const lines = Object.values(roomPrices);
  if (!lines.length) return [];

  if (pax === 1) {
    const room =
      lines.find(r => r.capacity === 1) ??
      lines.find(r => r.capacity === 2) ??
      lines[0];
    return [{ roomTypeName: room.roomTypeName, capacity: room.capacity, _quantity: 1 }];
  }

  // Prefer capacity-2 (double room)
  const doubleRoom = lines.find(r => r.capacity === 2);
  if (doubleRoom) {
    const qty = Math.ceil(pax / 2);
    return [{ roomTypeName: doubleRoom.roomTypeName, capacity: doubleRoom.capacity, _quantity: qty }];
  }

  // Fallback: smallest capacity >= 2, else largest available
  const sorted = [...lines].sort((a, b) => a.capacity - b.capacity);
  const best = sorted.find(r => r.capacity >= 2) ?? sorted[sorted.length - 1];
  const qty = Math.ceil(pax / (best.capacity || 1));
  return [{ roomTypeName: best.roomTypeName, capacity: best.capacity, _quantity: qty }];
}

function hotelCostPerPax(
  pricing: Extract<SelectionPricing, { type: "hotel" }>,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
  selectedAgentNames?: string[] | null,
): number {
  // Use stored assignment only to determine *which* room type was chosen,
  // but always recompute _quantity based on the current pax being evaluated.
  const storedAssigned: any[] = sel._assignedRoomTypes ?? sel._assignedRooms ?? [];
  const baseAssigned: any[] = storedAssigned.length > 0
    ? storedAssigned
    : defaultAssignedRooms(pricing.roomPrices, pax);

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

  let totalRoomCost = 0;

  for (const ar of baseAssigned) {
    const line = pricing.roomPrices[ar.roomTypeName];
    if (!line) continue;

    // ✅ Always recompute how many rooms are needed for THIS pax count,
    //    based on the room's actual capacity — ignore the stored _quantity.
    const capacity = line.capacity > 0 ? line.capacity : 2;
    const qty = Math.ceil(pax / capacity);

    let vendorPrice: number;
    if (agentMarkupPct != null) {
      vendorPrice = Math.ceil(line.nett * (1 + agentMarkupPct / 100));
    } else {
      vendorPrice =
        isGit && line.git > 0 ? line.git :
        isFit && line.fit > 0 ? line.fit :
        line.nett;
    }

    const usdPrice = isVendorNPR ? vendorPrice / nprRate : vendorPrice;

    totalRoomCost += usdPrice * qty;
  }

  // ✅ Divide by pax (people), not by room count
  return Math.ceil(totalRoomCost);
}

function transportCostPerPax(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
  selectedAgentNames?: string[] | null,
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