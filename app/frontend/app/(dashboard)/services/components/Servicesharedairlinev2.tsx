// Servicesharedairlinev2.ts  (frontend shared file)
'use client';

export type AirlineType = 'local' | 'foreigner' | 'international';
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

  // Per-sector markup — used for international type (local/foreigner read from partner group)
  markupPct?:        number | null;
  // Per-sector terms & conditions — available for all airline types
  termAndCondition?: string | null;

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
  airlineType:       AirlineType;
  serviceType:       AirlineServiceType;
  sectors:           AirlineSectorV2[];
  vatRate:           number;
  markupPct?:        number;          // default 10 for international (top-level fallback)
}

// In calcAirlineSectorPrices, add international branch:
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
  commissionAmount:     number;
  reducedBaseFare:      number;
  agentVatOnBase:       number;
  agentPriceNPR:        number;
  agentPriceUSD:        number;
  commissionSellingNPR: number;
  commissionSellingUSD: number;
} {
  const {
    baseFareRate, fuelSurchargeRate, airportTaxRate,
    vatPct, markupPct, usdRate, airlineType,
  } = opts;

  // ── International sector: base (USD) + markup% = selling USD, no VAT, no conversion ──
  if (airlineType === 'international') {
    const markupAmount = baseFareRate * markupPct / 100;
    const sellingUSD   = Math.ceil(baseFareRate + markupAmount);

    return {
      vatOnBase: 0, vatOnFuel: 0,
      sellingNPR: 0, sellingUSD,
      commissionAmount: 0, reducedBaseFare: baseFareRate, agentVatOnBase: 0,
      agentPriceNPR: 0, agentPriceUSD: 0,
      commissionSellingNPR: 0, commissionSellingUSD: 0,
    };
  }

  // ── Selling price — no intermediate rounding ──────────────────────────────
  const vatOnBase  = baseFareRate      * vatPct / 100;
  const vatOnFuel  = fuelSurchargeRate * vatPct / 100;
  const rawSelling = baseFareRate + vatOnBase + fuelSurchargeRate + vatOnFuel + airportTaxRate;

  // ── Agent price — reduced base fare ───────────────────────────────────────
  const commissionAmount = (baseFareRate * markupPct / 100) / 2;
  const reducedBaseFare  = baseFareRate - commissionAmount;
  const agentVatOnBase   = reducedBaseFare  * vatPct / 100;
  const agentVatOnFuel   = fuelSurchargeRate * vatPct / 100;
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

  // Local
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
      // For international, use the per-sector markupPct; for others use the group markupPct
      const effectiveMarkup = airlineType === 'international'
        ? (s.markupPct ?? 10)
        : markupPct;

      const calc = calcAirlineSectorPrices({
        baseFareRate:      s.baseFareRate,
        fuelSurchargeRate: s.fuelSurchargeRate,
        airportTaxRate:    s.airportTaxRate,
        vatPct:            vatRate,
        markupPct:         effectiveMarkup,
        usdRate,
        airlineType,
      });
      return {
        ...s,
        markupPct:            airlineType === 'international' ? effectiveMarkup : undefined,
        termAndCondition:     s.termAndCondition ?? null,
        vatRateSnapshot:      vatRate,
        currency: airlineType === 'foreigner' || airlineType === 'international' ? 'USD' : 'NPR',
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