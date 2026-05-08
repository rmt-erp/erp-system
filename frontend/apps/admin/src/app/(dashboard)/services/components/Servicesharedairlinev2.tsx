// Servicesharedairlinev2.ts  (frontend shared file)
'use client';

export type AirlineType        = 'local' | 'foreigner';
export type AirlineServiceType = 'commission' | 'non-commission';
export type AirlineRouteType   = 'national' | 'international';

// ── Inventory sector — NOW only id + name (rates live on the service sector) ──
export interface InventoryAirlineSector {
  id:   string;
  name: string;   // e.g. "KTM-DEL"
}

export function normalizeInventorySector(raw: any): InventoryAirlineSector {
  return {
    id:   raw.id   ?? '',
    name: raw.sectorName ?? raw.name ?? '',
  };
}

// ── Per-sector pricing row ────────────────────────────────────────────────────
export interface AirlineSectorV2 {
  id:                string;
  inventorySectorId: string;
  sectorName:        string;

  // Editable rates stored on the service itself
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportTaxRate:    number;
  validFrom?:        string | null;
  validUntil?:       string | null;

  vatRateSnapshot:   number;
  routeType:         AirlineRouteType;

  economySellingNPR:    number;
  economySellingUSD:    number;
  businessSellingNPR:   number;
  businessSellingUSD:   number;
  // NOTE: commissionSelling* stores the AGENT price
  // (selling price minus half-commission deducted from base fare)
  commissionSellingNPR: number;
  commissionSellingUSD: number;

  currency: string;

  // legacy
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

export interface AirlineV2 {
  airlineType:  AirlineType;
  serviceType:  AirlineServiceType;
  sectors:      AirlineSectorV2[];
  vatRate:      number;
  markupPct?:   number;
}

// ── Price calculation ─────────────────────────────────────────────────────────
//
//  SELLING PRICE (unchanged for both local & foreigner):
//    vatOnBase  = baseFare × vat%          ← no intermediate rounding
//    vatOnFuel  = fuelSurcharge × vat%     ← no intermediate rounding
//    selling    = Math.ceil(base + vatOnBase + fuel + vatOnFuel + airport)
//
//  AGENT PRICE (commission mode only):
//    commissionAmount = (baseFare × markupPct / 100) / 2   ← half of commission on base fare
//    reducedBase      = baseFare − commissionAmount
//    agentVatOnBase   = reducedBase × vat%                 ← no intermediate rounding
//    agentVatOnFuel   = fuelSurcharge × vat%               ← unchanged
//    agentPrice       = Math.ceil(reducedBase + agentVatOnBase + fuel + agentVatOnFuel + airport)
//
//  LOCAL airline  → rates in NPR, Math.ceil on NPR total; USD = Math.ceil(total / usdRate)
//  FOREIGNER      → rates in USD, Math.ceil on USD total; NPR = 0
//
export function calcAirlineSectorPrices(opts: {
  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportTaxRate:    number;
  vatPct:            number;
  markupPct:         number;
  usdRate:           number | null;
  airlineType:       AirlineType;
}): {
  vatOnBase:            number;
  vatOnFuel:            number;
  sellingNPR:           number;
  sellingUSD:           number;
  commissionAmount:     number;   // half of (markupPct% of base fare)
  reducedBaseFare:      number;   // baseFare − commissionAmount
  agentVatOnBase:       number;   // VAT on reducedBase
  agentPriceNPR:        number;
  agentPriceUSD:        number;
  // kept for backward compat
  commissionSellingNPR: number;
  commissionSellingUSD: number;
} {
  const {
    baseFareRate, fuelSurchargeRate, airportTaxRate,
    vatPct, markupPct, usdRate, airlineType,
  } = opts;

  // ── Selling price — no intermediate rounding ──────────────────────────────
  const vatOnBase  = baseFareRate      * vatPct / 100;
  const vatOnFuel  = fuelSurchargeRate * vatPct / 100;
  const rawSelling = baseFareRate + vatOnBase + fuelSurchargeRate + vatOnFuel + airportTaxRate;

  // ── Agent price — reduced base fare ───────────────────────────────────────
  // commissionAmount = half of (markupPct% of base fare)
  const commissionAmount = (baseFareRate * markupPct / 100) / 2;
  const reducedBaseFare  = baseFareRate - commissionAmount;
  const agentVatOnBase   = reducedBaseFare  * vatPct / 100;   // VAT on reduced base
  const agentVatOnFuel   = fuelSurchargeRate * vatPct / 100;  // fuel VAT unchanged
  const rawAgent         = reducedBaseFare + agentVatOnBase + fuelSurchargeRate + agentVatOnFuel + airportTaxRate;

  if (airlineType === 'foreigner') {
    const sellingUSD    = Math.ceil(rawSelling);
    const agentPriceUSD = Math.ceil(rawAgent);
    return {
      vatOnBase, vatOnFuel,
      sellingNPR: 0, sellingUSD,
      commissionAmount, reducedBaseFare, agentVatOnBase,
      agentPriceNPR: 0, agentPriceUSD,
      commissionSellingNPR: 0,
      commissionSellingUSD: agentPriceUSD,
    };
  }

  // Local — NPR with optional USD equivalent
  const sellingNPR    = Math.ceil(rawSelling);
  const sellingUSD    = usdRate && usdRate > 0 ? Math.ceil(rawSelling / usdRate) : 0;
  const agentPriceNPR = Math.ceil(rawAgent);
  const agentPriceUSD = usdRate && usdRate > 0 ? Math.ceil(rawAgent   / usdRate) : 0;

  return {
    vatOnBase, vatOnFuel,
    sellingNPR, sellingUSD,
    commissionAmount, reducedBaseFare, agentVatOnBase,
    agentPriceNPR, agentPriceUSD,
    commissionSellingNPR: agentPriceNPR,
    commissionSellingUSD: agentPriceUSD,
  };
}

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
  const { catId, partnerGroupId, partnerGroupName, serviceName,
          airlineType, serviceType, sectors, vatRate, markupPct, usdRate } = opts;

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
        airlineType,
      });
      return {
        ...s,
        vatRateSnapshot:      vatRate,
        currency:             airlineType === 'foreigner' ? 'USD' : 'NPR',
        economySellingNPR:    calc.sellingNPR,
        economySellingUSD:    calc.sellingUSD,
        businessSellingNPR:   calc.sellingNPR,
        businessSellingUSD:   calc.sellingUSD,
        commissionSellingNPR: calc.agentPriceNPR,
        commissionSellingUSD: calc.agentPriceUSD,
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

export function hydrateAirlineV2Sectors(airlineV2: AirlineV2 | null | undefined): AirlineSectorV2[] {
  if (!airlineV2?.sectors?.length) return [];
  return airlineV2.sectors.map(s => ({ ...s }));
}

// legacy compat
export function calcAirlineSellingPrice(opts: {
  nett: number; vatRatePct: number; fuelSurchargePct: number;
  airportTaxPct: number; isInternational: boolean; usdRate: number | null;
}): { vat: number; fuel: number; airport: number; selling: number } {
  const { nett, vatRatePct, fuelSurchargePct, airportTaxPct, isInternational, usdRate } = opts;
  const vat     = nett * vatRatePct     / 100;
  const fuel    = nett * fuelSurchargePct / 100;
  const airport = nett * airportTaxPct  / 100;
  const total   = nett + vat + fuel + airport;
  return { vat, fuel, airport,
    selling: isInternational && usdRate && usdRate > 0 ? Math.ceil(total / usdRate) : Math.ceil(total) };
}