'use client';

/**
 * serviceShared.tsx
 *
 * Minimal shared types, constants, and helpers for the Services module
 * (Transport and Airline only — no hotel/policy/document cruft).
 */

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ServicePartnerGroup {
  id:               string;
  name:             string;
  color:            string;
  description:      string;
  baseCommPct:      number;
  fitMargin:        number;
  gitMargin:        number;
  commissionMargin: number;
  code:             string;
  partnerType?:     string | null;      // FLAT_RATE | RATE_WITH_KM | LOCAL_VEHICLE
  markupPercentage?: number | null;
}

export interface AirlineSector {
  id:           string;
  from:         string;
  to:           string;
  economyNett:  number;
  economyFIT:   number;
  economyGIT:   number;
  businessNett: number;
  businessFIT:  number;
  businessGIT:  number;
}

export interface AirlineAdditionalProduct {
  id:       string;
  name:     string;
  unit:     string;
  currency: string;
  fitRate:  number;
  gitRate:  number;
}

export interface S4Airline {
  sectors:            AirlineSector[];
  baggageAllowance:   number;
  commissionPct:      number;
  additionalProducts: AirlineAdditionalProduct[];
}

export interface VehicleRouteRate { nett: number; fit: number; git: number; }
export type VehicleRateGrid = Record<string, Record<string, VehicleRouteRate>>;

export interface TransportAdditionalProduct {
  id:       string;
  name:     string;
  unit:     string;
  currency: string;
  fitRate:  number;
  gitRate:  number;
}

export interface S4Transport {
  vehicleRates:       VehicleRateGrid;
  additionalProducts: TransportAdditionalProduct[];
}

// ── Empty defaults ─────────────────────────────────────────────────────────────

export const EMPTY_S4_AIRLINE: S4Airline = {
  sectors:            [],
  baggageAllowance:   20,
  commissionPct:      0,
  additionalProducts: [],
};

export const EMPTY_S4_TRANSPORT: S4Transport = {
  vehicleRates:       {},
  additionalProducts: [],
};

// ── Helpers ───────────────────────────────────────────────────────────────────

export function calcFIT(nett: number, fitMargin: number): number {
  return fitMargin > 0 ? +(nett / (1 - fitMargin / 100)).toFixed(2) : nett;
}

export function calcGIT(nett: number, gitMargin: number): number {
  return gitMargin > 0 ? +(nett / (1 - gitMargin / 100)).toFixed(2) : nett;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Payload builders ──────────────────────────────────────────────────────────

/**
 * Build the CreateServicePayload / UpdateServicePayload for transport services.
 * Transport rates are stored as transportVendorRates on the service entity.
 */
export function buildTransportServicePayload(opts: {
  catId:         string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  transportRates?: any[];
}) {
  const { catId, partnerGroups, partnerGrpId, transportRates } = opts;
  const grp = partnerGroups.find(g => g.id === partnerGrpId);
  return {
    status:               'active' as const,
    categoryId:           catId,
    partnerGroupId:       partnerGrpId || undefined,
    partnerGroupName:     grp?.name || undefined,
    name:                 grp?.name ? `${grp.name} Transport` : 'Transport Service',
    transportVendorRates: transportRates && transportRates.length ? transportRates : undefined,
  };
}

/**
 * Build the CreateServicePayload / UpdateServicePayload for airline services.
 * Sector fares are stored as airlineServices (same shape as vendor).
 */
export function buildAirlineServicePayload(opts: {
  catId:         string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  s4Airline:     S4Airline;
}) {
  const { catId, partnerGroups, partnerGrpId, s4Airline } = opts;
  const grp = partnerGroups.find(g => g.id === partnerGrpId);

  const airlineRows: any[] = [];
  for (const s of s4Airline.sectors) {
    if (!s.from.trim() || !s.to.trim()) continue;
    const base = {
      unit:             'Per Person',
      currency:         'USD',
      baggageAllowance: s4Airline.baggageAllowance,
      commissionPct:    s4Airline.commissionPct,
    };
    airlineRows.push({
      ...base,
      name:        `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Economy`,
      sectorType:  'economy',
      sectorFrom:  s.from.toUpperCase(),
      sectorTo:    s.to.toUpperCase(),
      nettRate:    s.economyNett,
      fitRate:     s.economyFIT,
      gitRate:     s.economyGIT,
    });
    airlineRows.push({
      ...base,
      name:        `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Business`,
      sectorType:  'business',
      sectorFrom:  s.from.toUpperCase(),
      sectorTo:    s.to.toUpperCase(),
      nettRate:    s.businessNett,
      fitRate:     s.businessFIT,
      gitRate:     s.businessGIT,
    });
  }

  const additionalProducts = s4Airline.additionalProducts
    .filter(p => p.name.trim())
    .map(({ id: _, ...r }) => r);

  return {
    status:            'active' as const,
    categoryId:        catId,
    partnerGroupId:    partnerGrpId || undefined,
    partnerGroupName:  grp?.name || undefined,
    name:              grp?.name ? `${grp.name} Airline` : 'Airline Service',
    airlineServices: airlineRows.length ? airlineRows : undefined,
    additionalProducts: additionalProducts.length ? additionalProducts : undefined,
  };
}

/**
 * Hydrate airline sectors from the flat airlineServices rows stored in the DB.
 */
export function hydrateAirlineSectors(airlineServices: any[]): AirlineSector[] {
  if (!Array.isArray(airlineServices)) return [];
  const map: Record<string, AirlineSector> = {};
  for (const row of airlineServices) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!map[key]) {
      map[key] = {
        id: uid(), from, to,
        economyNett: 0, economyFIT: 0, economyGIT: 0,
        businessNett: 0, businessFIT: 0, businessGIT: 0,
      };
    }
    if (cls.toLowerCase() === 'economy') {
      map[key].economyNett = Number(row.nettRate ?? 0);
      map[key].economyFIT  = Number(row.fitRate  ?? 0);
      map[key].economyGIT  = Number(row.gitRate  ?? 0);
    } else {
      map[key].businessNett = Number(row.nettRate ?? 0);
      map[key].businessFIT  = Number(row.fitRate  ?? 0);
      map[key].businessGIT  = Number(row.gitRate  ?? 0);
    }
  }
  return Object.values(map);
}