'use client';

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
  partnerType?:     string | null;
  markupPercentage?: number | null;
  /** Permit-specific: price is already in USD, skip NPR→USD conversion */
  isUsd?:           boolean | null;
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

export interface PermitRow {
  id:               string;
  name:             string;
  shortDescription: string;
  basePrice:        number;
  markupPercentage: number;
  totalNpr:         number;
  totalUsd:         number;
  validFrom?:       string | null;   // ← NEW
  validUntil?:      string | null;   // ← NEW
}

export interface S4Permit {
  rows: PermitRow[];
}

export interface VehicleRouteRate { nett: number; fit: number; git: number; }
export type VehicleRateGrid = Record<string, Record<string, VehicleRouteRate>>;

export interface TransportAdditionalProduct {
  id:         string;
  name:       string;
  unit:       string;
  currency:   string;
  fitRate:    number;
  gitRate:    number;
}

// ── Transport vendor rate row (used in the step form) ─────────────────────────
export interface TransportVendorRate {
  id:              string;
  vehicleTypeName: string;
  serviceName:     string;
  baseRate:        number;
  markupPercentage: number;
  totalNpr:        number;
  totalUsd:        number;
  validFrom?:      string | null;   // ← NEW
  validUntil?:     string | null;   // ← NEW
}

export interface S4Transport {
  vehicleRates:       VehicleRateGrid;
  additionalProducts: TransportAdditionalProduct[];
  // Flat vendor-rate rows used in step forms (mirrors what the API stores)
  vendorRates?:       TransportVendorRate[];
}

// ── Guide / Staff ─────────────────────────────────────────────────────────────
export interface GuideStaffRow {
  id:            string;
  roleId:        string;
  roleName:      string;
  paymentPerDay: number;
  validFrom?:    string | null;
  validUntil?:   string | null;
  /** Number of people (pax) this rate applies to */
  pax?:          number | null;
}

export interface S4GuideStaff {
  rows: GuideStaffRow[];
  /**
   * "Guide transport" toggle. When ON, this guide service is a guide-transport
   * service: on the itinerary Pricing Sheet its per-pax price cells become
   * editable (and Super Admin can delete the row). Saved as `isGuideTransport`
   * on every entry of `guideStaffRates` (JSONB — no DB migration needed).
   */
  isGuideTransport?: boolean;
}

export const EMPTY_S4_GUIDE_STAFF: S4GuideStaff = { rows: [] };

export const EMPTY_S4_AIRLINE: S4Airline = {
  sectors:            [],
  baggageAllowance:   20,
  commissionPct:      0,
  additionalProducts: [],
};

export const EMPTY_S4_TRANSPORT: S4Transport = {
  vehicleRates:       {},
  additionalProducts: [],
  vendorRates:        [],
};

export const EMPTY_S4_PERMIT: S4Permit = { rows: [] };

// ── Validity helpers ──────────────────────────────────────────────────────────

export type ValidityStatus = 'expired' | 'expiring-soon' | 'valid' | 'no-date';

export function getValidityStatus(validUntil: string | null | undefined): ValidityStatus {
  if (!validUntil) return 'no-date';
  const end = new Date(validUntil);
  const now = new Date();
  if (isNaN(end.getTime())) return 'no-date';
  if (end < now) return 'expired';
  if (end.getTime() - now.getTime() <= 14 * 24 * 60 * 60 * 1000) return 'expiring-soon';
  return 'valid';
}

/** @deprecated use getValidityStatus instead */
export const getGuideRowValidityStatus = getValidityStatus;

export function fmtDateDisplay(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d ?? '—'; }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function calcFIT(nett: number, fitMargin: number): number {
  return fitMargin > 0 ? +(nett / (1 - fitMargin / 100)).toFixed(2) : nett;
}

export function calcGIT(nett: number, gitMargin: number): number {
  return gitMargin > 0 ? +(nett / (1 - gitMargin / 100)).toFixed(2) : nett;
}

export function calcPermitTotals(opts: {
  basePrice:        number;
  markupPercentage: number;
  usdRate?:         number;
  isUsd?:           boolean;
}): { totalNpr: number; totalUsd: number } {
  const { basePrice, markupPercentage, usdRate = 0, isUsd = false } = opts;

  if (isUsd) {
    // Base price is already USD — just apply markup, no conversion needed.
    return { totalNpr: 0, totalUsd: Math.ceil(basePrice * (1 + markupPercentage / 100)) };
  }

  // Base price is in NPR — apply markup in NPR, then convert to USD.
  const totalNpr = basePrice * (1 + markupPercentage / 100);
  const totalUsd = usdRate > 0 ? Math.ceil(totalNpr / usdRate) : 0;
  return { totalNpr, totalUsd };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function calcGuideRate(opts: {
  paymentPerDay:    number;
  numberOfDays:     number;
  markupPercentage: number;
  usdRate:          number;
  /** VAT % from Settings → Financial Policy. Applied on top of the marked-up
   *  rate (base + markup, then + VAT), same order as the Airline VAT calc. */
  vatPercentage?:   number;
}): { baseRateWithMarkup: number; vatAmount: number; totalNpr: number; totalUsd: number } {
  const { paymentPerDay, numberOfDays, markupPercentage, usdRate, vatPercentage = 0 } = opts;
  const baseRateWithMarkup = paymentPerDay * (1 + markupPercentage / 100);
  const vatAmount          = baseRateWithMarkup * (vatPercentage / 100);
  const totalNpr           = (baseRateWithMarkup + vatAmount) * numberOfDays;
  const totalUsd           = usdRate > 0 ? Math.ceil(totalNpr / usdRate) : 0;
  return { baseRateWithMarkup, vatAmount, totalNpr, totalUsd };
}

// ── Payload builders ──────────────────────────────────────────────────────────

export function buildTransportServicePayload(opts: {
  catId:          string;
  partnerGroups:  ServicePartnerGroup[];
  partnerGrpId:   string;
  transportRates?: any[];
  serviceName?:   string;
}) {
  const { catId, partnerGroups, partnerGrpId, transportRates, serviceName } = opts;
  const grp = partnerGroups.find(g => g.id === partnerGrpId);
  return {
    status:               'active' as const,
    categoryId:           catId,
    partnerGroupId:       partnerGrpId || undefined,
    partnerGroupName:     grp?.name || undefined,
    name:                 serviceName || 'Transport Service',
    transportVendorRates: transportRates?.length ? transportRates : undefined,
  };
}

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
    airlineRows.push({ ...base, name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Economy`,  sectorType: 'economy',  sectorFrom: s.from.toUpperCase(), sectorTo: s.to.toUpperCase(), nettRate: s.economyNett,  fitRate: s.economyFIT,  gitRate: s.economyGIT  });
    airlineRows.push({ ...base, name: `${s.from.toUpperCase()}-${s.to.toUpperCase()} / Business`, sectorType: 'business', sectorFrom: s.from.toUpperCase(), sectorTo: s.to.toUpperCase(), nettRate: s.businessNett, fitRate: s.businessFIT, gitRate: s.businessGIT });
  }

  const additionalProducts = s4Airline.additionalProducts
    .filter(p => p.name.trim())
    .map(({ id: _, ...r }) => r);

  return {
    status:             'active' as const,
    categoryId:         catId,
    partnerGroupId:     partnerGrpId || undefined,
    partnerGroupName:   grp?.name || undefined,
    name:               grp?.name ? `${grp.name} Airline` : 'Airline Service',
    airlineServices:    airlineRows.length ? airlineRows : undefined,
    additionalProducts: additionalProducts.length ? additionalProducts : undefined,
  };
}

export function buildGuideStaffServicePayload(opts: {
  catId:         string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  s4Guide:       S4GuideStaff;
  usdRate:       number;
  /** VAT % from Settings → Financial Policy (fp.vatRate ?? 13). */
  vatRate?:      number;
}) {
  const { catId, partnerGroups, partnerGrpId, s4Guide, usdRate, vatRate = 0 } = opts;
  const grp              = partnerGroups.find(g => g.id === partnerGrpId);
  const markupPercentage = grp?.markupPercentage ?? 0;

  const guideStaffRates = s4Guide.rows
    .filter(r => r.roleId && r.paymentPerDay > 0)
    .map(r => {
      const { baseRateWithMarkup, vatAmount, totalNpr, totalUsd } = calcGuideRate({
        paymentPerDay:    r.paymentPerDay,
        numberOfDays:     1,
        markupPercentage,
        usdRate,
        vatPercentage:    vatRate,
      });
      return {
        roleId:             r.roleId,
        roleName:           r.roleName,
        paymentPerDay:      r.paymentPerDay,
        markupPercentage,
        baseRateWithMarkup,
        // VAT snapshot — the % actually applied at save time, and the NPR
        // amount it added. Kept for audit/display; the itinerary costing
        // engine and the Service Detail page recompute VAT live from
        // paymentPerDay + markupPercentage + the *current* rate instead of
        // trusting this snapshot, so older rows without it still work.
        vatRateSnapshot:    vatRate,
        vatAmount,
        totalNpr,
        totalUsd,
        validFrom:  r.validFrom  ?? null,
        validUntil: r.validUntil ?? null,
        pax:        r.pax        ?? null,
        isGuideTransport: !!s4Guide.isGuideTransport,
      };
    });

  const roleNames   = guideStaffRates[0]?.roleName ?? '';
  const serviceName = roleNames || (grp?.name ? `${grp.name} Guide/Staff` : 'Guide/Staff Service');

  return {
    status:           'active' as const,
    categoryId:       catId,
    partnerGroupId:   partnerGrpId || undefined,
    partnerGroupName: grp?.name || undefined,
    name:             serviceName,
    guideStaffRates:  guideStaffRates.length ? guideStaffRates : undefined,
  };
}

export function hydrateAirlineSectors(airlineServices: any[]): AirlineSector[] {
  if (!Array.isArray(airlineServices)) return [];
  const map: Record<string, AirlineSector> = {};
  for (const row of airlineServices) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!map[key]) {
      map[key] = { id: uid(), from, to, economyNett: 0, economyFIT: 0, economyGIT: 0, businessNett: 0, businessFIT: 0, businessGIT: 0 };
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

export function hydrateGuideStaffRows(guideStaffRates: any[]): GuideStaffRow[] {
  if (!Array.isArray(guideStaffRates)) return [];
  return guideStaffRates.map(r => ({
    id:            uid(),
    roleId:        r.roleId        ?? '',
    roleName:      r.roleName      ?? '',
    paymentPerDay: Number(r.paymentPerDay ?? 0),
    validFrom:     r.validFrom     ?? null,
    validUntil:    r.validUntil    ?? null,
    pax:           r.pax != null ? Number(r.pax) : null,
  }));
}

/** True when a saved guide service was flagged as "guide transport" (any rate row carries the flag). */
export function hydrateGuideTransportFlag(guideStaffRates: any[]): boolean {
  return Array.isArray(guideStaffRates) && guideStaffRates.some(r => !!r?.isGuideTransport);
}

export function hydrateTransportVendorRates(vendorRates: any[]): TransportVendorRate[] {
  if (!Array.isArray(vendorRates)) return [];
  return vendorRates.map(r => ({
    id:               r.id ?? uid(),
    vehicleTypeName:  r.vehicleTypeName ?? '',
    serviceName:      r.serviceName     ?? '',
    baseRate:         Number(r.baseRate         ?? 0),
    markupPercentage: Number(r.markupPercentage ?? 0),
    totalNpr:         Number(r.totalNpr         ?? 0),
    totalUsd:         Number(r.totalUsd         ?? 0),
    validFrom:        r.validFrom  ?? null,   // ← NEW
    validUntil:       r.validUntil ?? null,   // ← NEW
  }));
}

export function buildPermitServicePayload(opts: {
  catId:         string;
  partnerGroups: ServicePartnerGroup[];
  partnerGrpId:  string;
  s4Permit:      S4Permit;
  usdRate:       number;
}) {
  const { catId, partnerGroups, partnerGrpId, s4Permit, usdRate } = opts;
  const grp              = partnerGroups.find(g => g.id === partnerGrpId);
  const markupPercentage = grp?.markupPercentage ?? 0;
  const isUsd            = grp?.isUsd ?? false;

  const permitRates = s4Permit.rows
    .filter(r => r.name.trim() && r.basePrice > 0)
    .map(r => {
  const { totalNpr, totalUsd } = calcPermitTotals({
    basePrice:        r.basePrice,
    markupPercentage: r.markupPercentage,
    usdRate,
    isUsd,
  });
  return {
    id:               r.id,
    name:             r.name.trim(),
    shortDescription: r.shortDescription || null,
    basePrice:        r.basePrice,
    markupPercentage: r.markupPercentage,
    totalNpr,
    totalUsd,
    isUsd,   // reflect the group's actual currency setting, not a hardcoded true
    validFrom:        r.validFrom  ?? null,
    validUntil:       r.validUntil ?? null,
  };
});

  // Unique names only — a permit with several validity periods has several rows with the same name.
  const serviceNames = [...new Set(permitRates.map(r => r.name).filter(Boolean))].join(', ');

  return {
    status:           'active' as const,
    categoryId:       catId,
    partnerGroupId:   partnerGrpId || undefined,
    partnerGroupName: grp?.name || undefined,
    name:             serviceNames || (grp?.name ? `${grp.name} Permit` : 'Permit Service'),
    permitRates:      permitRates.length ? permitRates : undefined,
  };
}

export function hydratePermitRows(permitRates: any[]): PermitRow[] {
  if (!Array.isArray(permitRates)) return [];
  return permitRates.map(r => ({
    id:               r.id ?? uid(),
    name:             r.name ?? '',
    shortDescription: r.shortDescription ?? '',
    basePrice:        Number(r.basePrice ?? 0),
    markupPercentage: Number(r.markupPercentage ?? 0),
    totalNpr:         Number(r.totalNpr ?? 0),
    totalUsd:         Number(r.totalUsd ?? 0),
    validFrom:        r.validFrom  ?? null,   // ← NEW
    validUntil:       r.validUntil ?? null,   // ← NEW
  }));
}