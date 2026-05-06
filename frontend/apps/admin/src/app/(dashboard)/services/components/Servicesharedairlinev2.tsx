'use client';

// ── Airline type (local / foreigner) ─────────────────────────────────────────
export type AirlineType        = 'local' | 'foreigner';
export type AirlineServiceType = 'commission' | 'non-commission';
export type AirlineRouteType   = 'national' | 'international';

// ── Inventory items ───────────────────────────────────────────────────────────

/**
 * Frontend shape for a sector pulled from /inventory/airport-sectors.
 *
 * Backend AirportSector entity  →  frontend field
 *   sector_name (sectorName)   →  name
 *   base_fare_rate              →  baseFareRate   (absolute amount, NPR/USD)
 *   fuel_surcharge_rate         →  fuelSurchargeRate (absolute amount, NOT %)
 *   airport_rate                →  airportTaxRate (absolute amount, NOT %)
 *
 * Always run raw API rows through normalizeInventorySector() before storing.
 */
export interface InventoryAirlineSector {
  id:                string;
  name:              string;   // backend: sectorName e.g. "KTM-DEL"
  baseFareRate:      number;   // absolute NPR amount
  fuelSurchargeRate: number;   // absolute NPR amount (NOT a percentage)
  airportTaxRate:    number;   // absolute NPR amount (NOT a %) — backend: airportRate
}

/**
 * Map a raw backend AirportSector row into the InventoryAirlineSector shape.
 * Idempotent — safe to call on already-normalised rows.
 */
export function normalizeInventorySector(raw: any): InventoryAirlineSector {
  return {
    id:                raw.id ?? '',
    name:              raw.sectorName  ?? raw.name              ?? '',
    baseFareRate:      Number(raw.baseFareRate      ?? 0),
    fuelSurchargeRate: Number(raw.fuelSurchargeRate ?? 0),
    airportTaxRate:    Number(raw.airportRate       ?? raw.airportTaxRate ?? 0),
  };
}

// ── Per-sector pricing row (state + saved) ────────────────────────────────────

export interface AirlineSectorV2 {
  id:                string;

  inventorySectorId: string;
  sectorName:        string;   // snapshot of InventoryAirlineSector.name

  // Absolute rate snapshots copied from inventory at save time
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportTaxRate:    number;

  vatRateSnapshot:   number;   // % from financial policy

  routeType:         AirlineRouteType;

  // Non-commission selling prices
  economySellingNPR:  number;
  economySellingUSD:  number;
  businessSellingNPR: number;
  businessSellingUSD: number;

  // Commission selling prices
  commissionSellingNPR: number;
  commissionSellingUSD: number;

  currency: string;  // 'USD' | 'NPR'

  // Legacy fields kept for backward compat
  fuelSurchargeId?:     string;
  airportTaxId?:        string;
  fuelSurchargeMarkup?: number;
  airportTaxMarkup?:    number;
  economyNett?:         number;
  businessNett?:        number;
  economyVat?:          number;
  economySelling?:      number;
  businessVat?:         number;
  businessSelling?:     number;
}

// ── Top-level AirlineV2 saved shape ──────────────────────────────────────────

export interface AirlineV2 {
  airlineType:  AirlineType;
  serviceType:  AirlineServiceType;
  sectors:      AirlineSectorV2[];
  vatRate:      number;
  markupPct?:   number;
}

// ── Price calculation ─────────────────────────────────────────────────────────

/**
 * IMPORTANT: fuelSurchargeRate and airportTaxRate are ABSOLUTE amounts (NPR),
 * NOT percentages — confirmed by the backend entity comment:
 *   "fuelSurchargeRate — absolute rate, NOT a percentage markup"
 *   "airportRate       — absolute rate, NOT a percentage markup"
 *
 * Non-commission formula:
 *   vatOnBase    = baseFareRate × vatPct / 100
 *   vatOnFuel    = fuelSurchargeRate × vatPct / 100
 *   sellingNPR   = baseFareRate + vatOnBase + fuelSurchargeRate + vatOnFuel + airportTaxRate
 *   sellingUSD   = ceil(sellingNPR ÷ usdRate)  [international only]
 *
 * Commission formula:
 *   commissionDeduction  = baseFareRate × markupPct / 100
 *   commissionSellingNPR = sellingNPR − commissionDeduction
 *   commissionSellingUSD = ceil(commissionSellingNPR ÷ usdRate)  [international only]
 */
export function calcAirlineSectorPrices(opts: {
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportTaxRate:    number;
  vatPct:            number;
  markupPct:         number;
  usdRate:           number | null;
  routeType:         AirlineRouteType;
}): {
  vatOnBase:            number;
  vatOnFuel:            number;
  sellingNPR:           number;
  sellingUSD:           number;
  commissionDeduction:  number;
  commissionSellingNPR: number;
  commissionSellingUSD: number;
} {
  const { baseFareRate, fuelSurchargeRate, airportTaxRate, vatPct, markupPct, usdRate, routeType } = opts;
  const isIntl = routeType === 'international';

  const vatOnBase = r2(baseFareRate      * vatPct / 100);
  const vatOnFuel = r2(fuelSurchargeRate * vatPct / 100);

  const sellingNPR = r2(baseFareRate + vatOnBase + fuelSurchargeRate + vatOnFuel + airportTaxRate);
  const sellingUSD = isIntl && usdRate && usdRate > 0 ? Math.ceil(sellingNPR / usdRate) : 0;

  const commissionDeduction  = r2(baseFareRate * markupPct / 100);
  const commissionSellingNPR = r2(sellingNPR - commissionDeduction);
  const commissionSellingUSD = isIntl && usdRate && usdRate > 0
    ? Math.ceil(commissionSellingNPR / usdRate)
    : 0;

  return { vatOnBase, vatOnFuel, sellingNPR, sellingUSD, commissionDeduction, commissionSellingNPR, commissionSellingUSD };
}

function r2(n: number): number { return Math.round(n * 100) / 100; }

// ── Payload builder ───────────────────────────────────────────────────────────

export function buildAirlineV2ServicePayload(opts: {
  catId:            string;
  partnerGroupId:   string;
  partnerGroupName: string;
  serviceName:      string;
  airlineType:      AirlineType;
  serviceType:      AirlineServiceType;
  sectors:          AirlineSectorV2[];
  vatRate:          number;
  markupPct:        number;
  usdRate:          number | null;
}) {
  const { catId, partnerGroupId, partnerGroupName, serviceName, airlineType, serviceType, sectors, vatRate, markupPct, usdRate } = opts;

  const processedSectors: AirlineSectorV2[] = sectors
    .filter(s => s.inventorySectorId)
    .map(s => {
      const calc = calcAirlineSectorPrices({
        baseFareRate:      s.baseFareRate,
        fuelSurchargeRate: s.fuelSurchargeRate,
        airportTaxRate:    s.airportTaxRate,
        vatPct:            vatRate,
        markupPct,
        usdRate,
        routeType:         s.routeType,
      });
      const isIntl = s.routeType === 'international';
      return {
        ...s,
        vatRateSnapshot:      vatRate,
        currency:             isIntl ? 'USD' : 'NPR',
        economySellingNPR:    calc.sellingNPR,
        economySellingUSD:    calc.sellingUSD,
        businessSellingNPR:   calc.sellingNPR,
        businessSellingUSD:   calc.sellingUSD,
        commissionSellingNPR: calc.commissionSellingNPR,
        commissionSellingUSD: calc.commissionSellingUSD,
      };
    });

  return {
    status:           'active' as const,
    categoryId:       catId,
    partnerGroupId:   partnerGroupId || undefined,
    partnerGroupName: partnerGroupName || undefined,
    name:             serviceName.trim() || 'Airline Service',
    airlineV2: { airlineType, serviceType, sectors: processedSectors, vatRate, markupPct } satisfies AirlineV2,
  };
}

// ── Hydrate ───────────────────────────────────────────────────────────────────

export function hydrateAirlineV2Sectors(airlineV2: AirlineV2 | null | undefined): AirlineSectorV2[] {
  if (!airlineV2?.sectors?.length) return [];
  return airlineV2.sectors.map(s => ({ ...s }));
}

// ── Backward compat ───────────────────────────────────────────────────────────

export function calcAirlineSellingPrice(opts: {
  nett: number; vatRatePct: number; fuelSurchargePct: number;
  airportTaxPct: number; isInternational: boolean; usdRate: number | null;
}): { vat: number; fuel: number; airport: number; selling: number } {
  const { nett, vatRatePct, fuelSurchargePct, airportTaxPct, isInternational, usdRate } = opts;
  const vat = r2(nett * vatRatePct / 100), fuel = r2(nett * fuelSurchargePct / 100), airport = r2(nett * airportTaxPct / 100);
  const total = nett + vat + fuel + airport;
  return { vat, fuel, airport, selling: isInternational && usdRate && usdRate > 0 ? Math.ceil(total / usdRate) : r2(total) };
}