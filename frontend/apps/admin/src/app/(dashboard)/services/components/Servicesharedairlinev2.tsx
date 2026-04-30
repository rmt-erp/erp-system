'use client';

// ── Add these exports to your existing ServiceShared.ts ───────────────────────
// (everything below is NEW — copy it in at the bottom of ServiceShared.ts)

export type AirlineServiceType = 'international' | 'national';

export interface AirlineSectorV2 {
  id:                    string;
  from:                  string;
  to:                    string;
  airlineName:           string;
  economyNett:           number;
  economyVat:            number;
  economySelling:        number;
  businessNett:          number;
  businessVat:           number;
  businessSelling:       number;
  fuelSurchargeSnapshot: number;
  airportTaxSnapshot:    number;
  vatRateSnapshot:       number;
  currency:              string;  // 'USD' for international, 'NPR' for national
}

export interface AirlineV2 {
  serviceType:               AirlineServiceType;
  sectors:                   AirlineSectorV2[];
  partnerGroupFuelSurcharge: number;
  partnerGroupAirportTax:    number;
  vatRate:                   number;
}

export interface S4AirlineV2 {
  sectors: AirlineSectorV2[];
}

export const EMPTY_S4_AIRLINE_V2: S4AirlineV2 = { sectors: [] };

export function emptyAirlineSectorV2(): AirlineSectorV2 {
  return {
    id:                    uid(),
    from:                  '',
    to:                    '',
    airlineName:           '',
    economyNett:           0,
    economyVat:            0,
    economySelling:        0,
    businessNett:          0,
    businessVat:           0,
    businessSelling:       0,
    fuelSurchargeSnapshot: 0,
    airportTaxSnapshot:    0,
    vatRateSnapshot:       0,
    currency:              'USD',
  };
}

/**
 * Calculate selling price for a sector class.
 * - isInternational: ceil(totalNPR / usdRate) in USD
 * - national:        round to 2dp in NPR
 */
export function calcAirlineSellingPrice(opts: {
  nett:            number;
  vatRatePct:      number;
  fuelSurcharge:   number;  // percentage
  airportTax:      number;  // percentage
  isInternational: boolean;
  usdRate:         number | null;
}): { vat: number; selling: number } {
  const { nett, vatRatePct, fuelSurcharge, airportTax, isInternational, usdRate } = opts;

  const vat      = roundTwo(nett * vatRatePct  / 100);
  const fuel     = roundTwo(nett * fuelSurcharge / 100);
  const airport  = roundTwo(nett * airportTax   / 100);
  const totalNpr = nett + vat + fuel + airport;

  const selling = isInternational && usdRate && usdRate > 0
    ? Math.ceil(totalNpr / usdRate)
    : roundTwo(totalNpr);

  return { vat, selling };
}

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildAirlineV2ServicePayload(opts: {
  catId:            string;
  partnerGroupId:   string;
  partnerGroupName: string;
  airlineName:      string;
  serviceType:      AirlineServiceType;
  sectors:          AirlineSectorV2[];
  fuelSurcharge:    number;
  airportTax:       number;
  vatRate:          number;
  usdRate:          number | null;
}) {
  const {
    catId, partnerGroupId, partnerGroupName,
    airlineName, serviceType, sectors,
    fuelSurcharge, airportTax, vatRate, usdRate,
  } = opts;

  const isIntl = serviceType === 'international';

  const processedSectors: AirlineSectorV2[] = sectors
    .filter(s => s.from.trim() && s.to.trim())
    .map(s => {
      const eco = calcAirlineSellingPrice({
        nett: s.economyNett, vatRatePct: vatRate, fuelSurcharge, airportTax,
        isInternational: isIntl, usdRate,
      });
      const biz = calcAirlineSellingPrice({
        nett: s.businessNett, vatRatePct: vatRate, fuelSurcharge, airportTax,
        isInternational: isIntl, usdRate,
      });
      return {
        ...s,
        airlineName,
        economyVat:            eco.vat,
        economySelling:        eco.selling,
        businessVat:           biz.vat,
        businessSelling:       biz.selling,
        fuelSurchargeSnapshot: fuelSurcharge,
        airportTaxSnapshot:    airportTax,
        vatRateSnapshot:       vatRate,
        currency:              isIntl ? 'USD' : 'NPR',
      };
    });

  const sectorLabels = [...new Set(processedSectors.map(s => `${s.from}-${s.to}`))];
  const name = `${airlineName} ${sectorLabels.join(', ')}`.trim() || `${airlineName} Airline`;

  return {
    status:           'active' as const,
    categoryId:       catId,
    partnerGroupId:   partnerGroupId || undefined,
    partnerGroupName: partnerGroupName || undefined,
    name,
    airlineV2: {
      serviceType,
      sectors:                   processedSectors,
      partnerGroupFuelSurcharge: fuelSurcharge,
      partnerGroupAirportTax:    airportTax,
      vatRate,
    } satisfies AirlineV2,
  };
}

export function hydrateAirlineV2Sectors(airlineV2: AirlineV2 | null | undefined): AirlineSectorV2[] {
  if (!airlineV2?.sectors?.length) return [];
  return airlineV2.sectors.map(s => ({ ...s }));
}

// re-export uid from ServiceShared so this file can be used standalone
function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}