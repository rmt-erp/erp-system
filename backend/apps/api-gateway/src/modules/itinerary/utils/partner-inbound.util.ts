// ─────────────────────────────────────────────────────────────────────────────
// Backend mirror of frontend/app/(dashboard)/itinerary/plan/[id]/components/PartnerInbound.ts
// (only the pricing-related helpers). Pure functions, no dependencies — keep
// the two copies in sync if either changes.
//
// A Partner Inbound item lives in a day's `activitySupplierSelections` array
// flagged `_isPartnerInbound: true`, and carries (per day item only):
//   _marginPct / _vendorMarginPct : margin %
//   _paxBasePrices[i]             : base price per person for (i + 1) pax
//   _singleSupplement             : single supplement amount (USD, no margin)
//   _pricingOverrides[i]          : OPTIONAL Super Admin override typed on the
//                                   Pricing Sheet — final price per person
//                                   (margin included) for (i + 1) pax
// ─────────────────────────────────────────────────────────────────────────────

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

export function isPartnerInboundSelection(sel: any): boolean {
  return !!sel && sel._isPartnerInbound === true;
}

export function getEffectiveMarginPct(sel: any): number {
  const own = sel?._marginPct;
  if (own != null && Number.isFinite(Number(own)) && Number(own) >= 0) return Number(own);
  const vendor = Number(sel?._vendorMarginPct ?? 0);
  return Number.isFinite(vendor) && vendor > 0 ? vendor : 0;
}

export function getBasePriceForPax(sel: any, pax: number): number {
  const arr: Array<number | null> = Array.isArray(sel?._paxBasePrices) ? sel._paxBasePrices : [];
  const v = arr[Math.max(1, pax) - 1];
  const n = Number(v);
  return v == null || !Number.isFinite(n) || n < 0 ? 0 : n;
}

/** Price per person for a pax column (1-based) AFTER margin: base × (1 + margin/100). */
export function getPriceWithMargin(sel: any, pax: number): number {
  return round2(getBasePriceForPax(sel, pax) * (1 + getEffectiveMarginPct(sel) / 100));
}

/** Manual per-pax-column price (Pricing Sheet, Super Admin). null when the column has no override. */
export function getPriceOverrideForPax(sel: any, pax: number): number | null {
  const arr: Array<number | null> = Array.isArray(sel?._pricingOverrides) ? sel._pricingOverrides : [];
  const v = arr[Math.max(1, pax) - 1];
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Price per person actually charged for a pax column: the override when set, else base × (1 + margin %). */
export function getPaxPrice(sel: any, pax: number): number {
  const override = getPriceOverrideForPax(sel, pax);
  return override !== null ? round2(override) : getPriceWithMargin(sel, pax);
}

/** Single supplement amount (USD), added as entered — margin is NOT applied. */
export function getSingleSupplement(sel: any): number {
  const v = Number(sel?._singleSupplement ?? 0);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** `_pricing` snapshot kept in the existing "activitySupplier" shape (full-group-size figure). */
export function buildPartnerInboundPricing(sel: any, groupSize: number) {
  const size = Math.max(1, Math.floor(groupSize || 1));
  return {
    type: 'activitySupplier' as const,
    pricePerPerson: getPaxPrice(sel, size),
    agentPricePerPerson: null as number | null,
    isPartnerInbound: true,
  };
}