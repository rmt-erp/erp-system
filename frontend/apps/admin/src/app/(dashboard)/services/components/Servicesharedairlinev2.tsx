'use client';

export type AirlineServiceType = 'international' | 'national';

// Inventory items pulled from backend
export interface InventoryFuelSurcharge {
  id:              string;
  sectorName:      string;  // e.g. "KTM-DEL"
  surchargeMarkup: number;  // percentage e.g. 20 means 20%
}

export interface InventoryAirportTax {
  id:          string;
  airportName: string;
  taxMarkup:   number;  // percentage e.g. 15 means 15%
}

export interface AirlineSectorV2 {
  id:                    string;
  // Inventory references
  fuelSurchargeId:       string;   // ref to InventoryFuelSurcharge
  sectorName:            string;   // display: e.g. "KTM-DEL"
  fuelSurchargeMarkup:   number;   // snapshot from inventory
  airportTaxId:          string;   // ref to InventoryAirportTax
  airportName:           string;   // display
  airportTaxMarkup:      number;   // snapshot from inventory
  // User input
  economyNett:           number;
  businessNett:          number;
  // Calculated (saved)
  economyVat:            number;
  economySelling:        number;
  businessVat:           number;
  businessSelling:       number;
  vatRateSnapshot:       number;
  currency:              string;
}

export interface AirlineV2 {
  serviceType: AirlineServiceType;
  sectors:     AirlineSectorV2[];
  vatRate:     number;
}

export interface S4AirlineV2 {
  sectors: AirlineSectorV2[];
}

export const EMPTY_S4_AIRLINE_V2: S4AirlineV2 = { sectors: [] };

export function emptyAirlineSectorV2(): AirlineSectorV2 {
  return {
    id:                  uid(),
    fuelSurchargeId:     '',
    sectorName:          '',
    fuelSurchargeMarkup: 0,
    airportTaxId:        '',
    airportName:         '',
    airportTaxMarkup:    0,
    economyNett:         0,
    businessNett:        0,
    economyVat:          0,
    economySelling:      0,
    businessVat:         0,
    businessSelling:     0,
    vatRateSnapshot:     0,
    currency:            'USD',
  };
}

/**
 * Calculation:
 * vat     = nett * vatRatePct / 100
 * fuel    = nett * fuelSurchargePct / 100
 * airport = nett * airportTaxPct / 100
 * total   = nett + vat + fuel + airport
 * selling = international → Math.ceil(total / usdRate), national → total (NPR)
 */
export function calcAirlineSellingPrice(opts: {
  nett:             number;
  vatRatePct:       number;
  fuelSurchargePct: number;
  airportTaxPct:    number;
  isInternational:  boolean;
  usdRate:          number | null;
}): { vat: number; fuel: number; airport: number; selling: number } {
  const { nett, vatRatePct, fuelSurchargePct, airportTaxPct, isInternational, usdRate } = opts;
  const vat     = roundTwo(nett * vatRatePct       / 100);
  const fuel    = roundTwo(nett * fuelSurchargePct / 100);
  const airport = roundTwo(nett * airportTaxPct    / 100);
  const total   = nett + vat + fuel + airport;
  const selling = isInternational && usdRate && usdRate > 0
    ? Math.ceil(total / usdRate)
    : roundTwo(total);
  return { vat, fuel, airport, selling };
}

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildAirlineV2ServicePayload(opts: {
  catId:            string;
  partnerGroupId:   string;
  partnerGroupName: string;
  serviceName:      string;
  serviceType:      AirlineServiceType;
  sectors:          AirlineSectorV2[];
  vatRate:          number;
  usdRate:          number | null;
}) {
  const { catId, partnerGroupId, partnerGroupName, serviceName, serviceType, sectors, vatRate, usdRate } = opts;
  const isIntl = serviceType === 'international';

  const processedSectors: AirlineSectorV2[] = sectors
    .filter(s => s.fuelSurchargeId && s.airportTaxId)
    .map(s => {
      const eco = calcAirlineSellingPrice({
        nett: s.economyNett, vatRatePct: vatRate,
        fuelSurchargePct: s.fuelSurchargeMarkup,
        airportTaxPct: s.airportTaxMarkup,
        isInternational: isIntl, usdRate,
      });
      const biz = calcAirlineSellingPrice({
        nett: s.businessNett, vatRatePct: vatRate,
        fuelSurchargePct: s.fuelSurchargeMarkup,
        airportTaxPct: s.airportTaxMarkup,
        isInternational: isIntl, usdRate,
      });
      return {
        ...s,
        economyVat:      eco.vat,
        economySelling:  eco.selling,
        businessVat:     biz.vat,
        businessSelling: biz.selling,
        vatRateSnapshot: vatRate,
        currency:        isIntl ? 'USD' : 'NPR',
      };
    });

  return {
    status:           'active' as const,
    categoryId:       catId,
    partnerGroupId:   partnerGroupId || undefined,
    partnerGroupName: partnerGroupName || undefined,
    name:             serviceName.trim() || 'Airline Service',
    airlineV2: {
      serviceType,
      sectors:  processedSectors,
      vatRate,
    } satisfies AirlineV2,
  };
}

export function hydrateAirlineV2Sectors(airlineV2: AirlineV2 | null | undefined): AirlineSectorV2[] {
  if (!airlineV2?.sectors?.length) return [];
  return airlineV2.sectors.map(s => ({ ...s }));
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}