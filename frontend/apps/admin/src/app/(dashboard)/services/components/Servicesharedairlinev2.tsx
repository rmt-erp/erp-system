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
  // NOTE: commissionSelling* now stores the AGENT price
  // (selling price minus commission deducted from selling price)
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
//  LOCAL airline  → rates in NPR, selling price in NPR
//  FOREIGNER airline → rates in USD, selling price in USD directly
//                      (no NPR conversion at all)
//
//  Non-commission:
//    vatOnBase  = baseFare × vat%
//    vatOnFuel  = fuelSurcharge × vat%
//    selling    = base + vatOnBase + fuel + vatOnFuel + airport
//
//  Commission:
//    selling price is UNCHANGED — same formula as non-commission
//    commissionAmount  = sellingPrice × markup%      ← commission on TOTAL selling
//    agentPrice        = sellingPrice − commissionAmount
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
  commissionAmount:     number;   // commission deducted from selling price (markupPct% of selling)
  agentPriceNPR:        number;   // selling − commission (NPR)
  agentPriceUSD:        number;   // selling − commission (USD)
  // kept for backward compat — same as agentPrice*
  commissionSellingNPR: number;
  commissionSellingUSD: number;
} {
  const {
    baseFareRate, fuelSurchargeRate, airportTaxRate,
    vatPct, markupPct, usdRate, airlineType,
  } = opts;

  const vatOnBase = r2(baseFareRate      * vatPct / 100);
  const vatOnFuel = r2(fuelSurchargeRate * vatPct / 100);
  const rawTotal  = baseFareRate + vatOnBase + fuelSurchargeRate + vatOnFuel + airportTaxRate;

  if (airlineType === 'foreigner') {
    // All in USD — math.ceil the final prices
    const sellingUSD       = Math.ceil(rawTotal);
    // Commission is markupPct% of the selling price
    const commissionAmount = r2((sellingUSD * markupPct / 100) / 2);
    const agentPriceUSD    = Math.ceil(sellingUSD - commissionAmount);
    return {
      vatOnBase, vatOnFuel,
      sellingNPR: 0, sellingUSD,
      commissionAmount,
      agentPriceNPR: 0, agentPriceUSD,
      commissionSellingNPR: 0,
      commissionSellingUSD: agentPriceUSD,
    };
  }

  // Local — all in NPR, math.ceil on NPR; USD equivalent also ceiled
  const sellingNPR = Math.ceil(rawTotal);
  const sellingUSD = usdRate && usdRate > 0
    ? Math.ceil(rawTotal / usdRate)
    : 0;

  // Commission is markupPct% of the NPR selling price
  const commissionAmount = r2((sellingNPR * markupPct / 100) / 2);
  const agentPriceNPR    = Math.ceil(sellingNPR - commissionAmount);
  const agentPriceUSD    = usdRate && usdRate > 0
    ? Math.ceil((sellingNPR - commissionAmount) / usdRate)
    : 0;

  return {
    vatOnBase, vatOnFuel,
    sellingNPR, sellingUSD,
    commissionAmount,
    agentPriceNPR, agentPriceUSD,
    commissionSellingNPR: agentPriceNPR,
    commissionSellingUSD: agentPriceUSD,
  };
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
        // economy/business store the full selling price
        economySellingNPR:    calc.sellingNPR,
        economySellingUSD:    calc.sellingUSD,
        businessSellingNPR:   calc.sellingNPR,
        businessSellingUSD:   calc.sellingUSD,
        // commission* stores agent price (selling − commission)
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
  const vat = r2(nett * vatRatePct / 100), fuel = r2(nett * fuelSurchargePct / 100),
        airport = r2(nett * airportTaxPct / 100);
  const total = nett + vat + fuel + airport;
  return { vat, fuel, airport,
    selling: isInternational && usdRate && usdRate > 0 ? Math.ceil(total / usdRate) : r2(total) };
}