/**
 * resolvePricing.ts
 *
 * Single source of truth for per-person cost calculation.
 *
 * The plan page calls `buildSelectionPricing(type, sel, raw)` at add-time
 * and stores the result as `sel._pricing`. It also calls `rebuildHotelPricing`
 * whenever room assignments change.
 *
 * The pricing page calls `costPerPax(sel._pricing, pax, gitFitType)` — nothing else.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Shared types
// ─────────────────────────────────────────────────────────────────────────────

export type GitFitType = "git" | "fit" | "nett";

export interface RoomPriceLine {
  roomTypeName: string;
  capacity:     number;
  nett:         number;
  fit:          number;
  git:          number;
  // quantity is NOT stored here — it lives on _assignedRoomTypes and is read at cost-time
}

/** Stored as `sel._pricing` on every selection object */
export type SelectionPricing =
  | { type: "hotel";     roomPrices: Record<string, RoomPriceLine> }
  | { type: "transport"; pricePerVehicle: number; vehicleCap: number | null; isReserved: boolean }
  | { type: "airline";   pricePerPerson: number }
  | { type: "guide";     pricePerGuide: number; maxCapacity: number | null }
  | { type: "permit";    pricePerPerson: number }
  | { type: "activity";  pricePerPerson: number };

// ─────────────────────────────────────────────────────────────────────────────
// Build pricing snapshot at add-time
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called in handleItemSelected for every type.
 * `rawApiData` is the full vendor/service/activity object from the API.
 * `sel` is the selection object being built (already has _assignedRoomTypes etc).
 */
export function buildSelectionPricing(
  type: "hotel" | "transport" | "airline" | "guide" | "permit" | "activity",
  sel: any,
  rawApiData: any,
): SelectionPricing {
  switch (type) {
    case "hotel":     return buildHotelPricing(sel);
    case "transport": return buildTransportPricing(sel, rawApiData);
    case "airline":   return buildAirlinePricing(rawApiData);
    case "guide":     return buildGuidePricing(rawApiData);
    case "permit":    return buildPermitPricing(rawApiData);
    case "activity":  return buildActivityPricing(rawApiData);
  }
}

// ── Hotel ──────────────────────────────────────────────────────────────────

/**
 * Extracts a flat map of roomTypeName → {nett, fit, git} from the active season.
 * Call this both at add-time AND whenever room assignment changes (inventory/season switch).
 */
export function buildHotelPricing(sel: any): Extract<SelectionPricing, { type: "hotel" }> {
  const inventory: any[]  = sel.hotelInventory ?? [];
  const activeInv          = inventory.find((s: any) => s.name === sel.selectedInventoryName) ?? inventory[0];
  const seasons: any[]     = activeInv?.seasons ?? [];

  // Use _selectedSeasonName if stored, else first season
  const activeSeason       = seasons.find((s: any) => s.name === sel._selectedSeasonName) ?? seasons[0];
  const roomTypes: any[]   = activeSeason?.roomTypes ?? [];

  const roomPrices: Record<string, RoomPriceLine> = {};

  for (const rt of roomTypes) {
    // nettPayable/fit/git are Records like { "Double": 75 }
    // The key that matches this tier is rt.roomTypeName
    const key  = rt.roomTypeName;
    const nett = extractRecordValue(rt.nettPayable, key);
    const fit  = extractRecordValue(rt.fit,         key);
    const git  = extractRecordValue(rt.git,         key);

    roomPrices[key] = {
      roomTypeName: key,
      capacity:     rt.capacity ?? 2,
      nett,
      fit,
      git,
    };
  }

  // Fallback: if no season room types, try flat rooms array
  if (Object.keys(roomPrices).length === 0) {
    for (const r of sel.rooms ?? []) {
      roomPrices[r.roomTypeName] = {
        roomTypeName: r.roomTypeName,
        capacity:     r.capacity ?? 2,
        nett:         r.nettPayable ?? 0,
        fit:          r.fitPrice   ?? 0,
        git:          r.gitPrice   ?? 0,
      };
    }
  }

  return { type: "hotel", roomPrices };
}

function extractRecordValue(record: Record<string, any> | undefined | null, key: string): number {
  if (!record) return 0;
  // Direct key match
  if (record[key] != null) return Number(record[key]);
  // First value fallback
  const first = Object.values(record)[0];
  return first != null ? Number(first) : 0;
}

// ── Transport ──────────────────────────────────────────────────────────────

function buildTransportPricing(sel: any, rawService: any): Extract<SelectionPricing, { type: "transport" }> {
  const rates: any[]   = sel.allVehicleRates ?? rawService?.transportVendorRates ?? [];
  const selectedId     = sel.vehicleTypeId ?? null;
  const isReserved     = sel.isReserved ?? false;

  const rate = (selectedId ? rates.find((r: any) => r.vehicleTypeId === selectedId) : null) ?? rates[0];

  const pricePerVehicle = rate?.reservationTotalUsd ?? rate?.totalUsd ?? 0;
  const vehicleCap      = rate?._inventoryCap ?? sel._vehicleCap ?? null;

  return { type: "transport", pricePerVehicle, vehicleCap, isReserved };
}

// ── Airline ────────────────────────────────────────────────────────────────

function buildAirlinePricing(rawService: any): Extract<SelectionPricing, { type: "airline" }> {
  // rawService is the full service object fetched in handleItemSelected
  const sectors: any[] = rawService?.airlineV2?.sectors ?? [];
  const sector          = sectors[0]; // will be matched by sectorId later if needed

  const pricePerPerson =
    sector?.economySellingUSD    ??
    sector?.commissionSellingUSD ??
    sector?.economySellingNPR    ?? 0;

  return { type: "airline", pricePerPerson };
}

// ── Guide ──────────────────────────────────────────────────────────────────

function buildGuidePricing(rawService: any): Extract<SelectionPricing, { type: "guide" }> {
  const rates: any[]  = rawService?.guideStaffRates ?? [];
  const rate           = rates[0];

  const pricePerGuide  = rate?.totalUsd ?? rate?.baseRateWithMarkup ?? rate?.paymentPerDay ?? 0;
  const maxCapacity    = null; // comes from _guideRole.maxCapacity, resolved separately

  return { type: "guide", pricePerGuide, maxCapacity };
}

// ── Permit ─────────────────────────────────────────────────────────────────

function buildPermitPricing(rawService: any): Extract<SelectionPricing, { type: "permit" }> {
  const rates: any[]   = rawService?.permitRates ?? [];
  const rate            = rates[0];
  const pricePerPerson  = rate?.totalUsd ?? 0;

  return { type: "permit", pricePerPerson };
}

// ── Activity ───────────────────────────────────────────────────────────────

function buildActivityPricing(rawActivity: any): Extract<SelectionPricing, { type: "activity" }> {
  return { type: "activity", pricePerPerson: rawActivity?.sellingPrice ?? 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cost calculation (used by pricing page)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns the per-person cost for a given group size.
 *
 * @param pricing   The `_pricing` stored on the selection object
 * @param sel       The full selection object (needed for _assignedRoomTypes, _guideQty, etc.)
 * @param pax       Group size to price for
 * @param gitFitType "git" | "fit" | "nett"
 */
export function costPerPax(
  pricing: SelectionPricing,
  sel: any,
  pax: number,
  gitFitType: GitFitType,
): number {
  if (pax <= 0) return 0;

  switch (pricing.type) {
    case "hotel":     return hotelCostPerPax(pricing, sel, pax, gitFitType);
    case "transport": return transportCostPerPax(pricing, sel, pax);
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
): number {
  const assigned: any[] = sel._assignedRoomTypes ?? sel._assignedRooms ?? [];
  const isGit = gitFitType === "git";
  const isFit = gitFitType === "fit";

  let totalRoomCost = 0;

  for (const ar of assigned) {
    const qty       = ar._quantity ?? 1;
    const line      = pricing.roomPrices[ar.roomTypeName];
    if (!line) continue;

    const unitPrice = isGit && line.git > 0 ? line.git
      : isFit && line.fit > 0               ? line.fit
      : line.nett;

    totalRoomCost += unitPrice * qty;
  }

  return totalRoomCost / pax;
}

function transportCostPerPax(
  pricing: Extract<SelectionPricing, { type: "transport" }>,
  sel: any,
  pax: number,
): number {
  const { pricePerVehicle, vehicleCap, isReserved } = pricing;
  const qty = sel._vehicleQty ?? 1;

  if (!vehicleCap) {
    // No capacity info — treat as reserved cost split across pax
    return (pricePerVehicle * qty) / pax;
  }

  if (isReserved) {
    // Fixed cost per vehicle, split across actual pax
    return (pricePerVehicle * qty) / pax;
  }

  // Per-trip: calc how many vehicles needed for this pax count
  const needed = Math.ceil(pax / vehicleCap);
  return (pricePerVehicle * needed) / pax;
}

function guideCostPerPax(
  pricing: Extract<SelectionPricing, { type: "guide" }>,
  sel: any,
  pax: number,
): number {
  const { pricePerGuide } = pricing;
  const guideRole          = sel._guideRole ?? null;
  const maxCap: number | null = guideRole?.maxCapacity ?? null;
  const qty                = sel._guideQty ?? 1;

  if (!maxCap) {
    return (pricePerGuide * qty) / pax;
  }

  const needed = Math.ceil(pax / maxCap);
  return (pricePerGuide * needed) / pax;
}