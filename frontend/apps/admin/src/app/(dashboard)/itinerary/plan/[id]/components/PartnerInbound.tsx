// ─────────────────────────────────────────────────────────────────────────────
// Partner Inbound — per-day-item pricing helpers
//
// A Partner Inbound item lives in the day's `activitySupplierSelections`
// array (flagged `_isPartnerInbound: true`) so every existing pipeline that
// walks that array (booking combine / amend / revision / vendor email / PDF…)
// keeps carrying it without any change. Only the Add Item list and the row UI
// present it as its own "Partner Inbound" type.
//
// Fields stored on the selection (ALL are per day-item — nothing here is ever
// written back to the vendor record):
//   _isPartnerInbound : true
//   _vendorMarginPct  : margin % pulled from the vendor (reference only)
//   _marginPct        : effective margin % used for THIS item (Super Admin
//                       can override it; defaults to the vendor margin)
//   _paxBasePrices    : (number | null)[] — index i = base price per person
//                       for a group of (i + 1) pax, BEFORE margin. Length is
//                       always the itinerary group size.
//   _singleSupplement : number — single supplement amount (USD)
//   _pricingOverrides : (number | null)[] — OPTIONAL, set by a Super Admin on
//                       the Pricing Sheet. Index i = final price per person
//                       (margin already included) for a group of (i + 1) pax.
//                       null / missing = use base price × (1 + margin %).
// ─────────────────────────────────────────────────────────────────────────────

export interface PartnerInboundFields {
  _isPartnerInbound?: boolean;
  _vendorMarginPct?: number | null;
  _marginPct?: number | null;
  _paxBasePrices?: Array<number | null> | null;
  _singleSupplement?: number | null;
  _pricingOverrides?: Array<number | null> | null;
}

/** True for a selection created through the Partner Inbound picker. */
export function isPartnerInboundSelection(sel: any): boolean {
  return !!sel && sel._isPartnerInbound === true;
}

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Margin % saved on the vendor record (Vendors → Partner Inbound). It's stored
 * as `activityVendorRates[0].markup` (see vendors/add/page.tsx).
 */
export function getVendorMarginPct(vendor: any): number {
  const rates: any[] = Array.isArray(vendor?.activityVendorRates) ? vendor.activityVendorRates : [];
  const m = Number(rates[0]?.markup ?? 0);
  return Number.isFinite(m) && m > 0 ? m : 0;
}

/** Effective margin % for this item: the item's own override, else the vendor's. */
export function getEffectiveMarginPct(sel: any): number {
  const own = sel?._marginPct;
  if (own != null && Number.isFinite(Number(own)) && Number(own) >= 0) return Number(own);
  const vendor = Number(sel?._vendorMarginPct ?? 0);
  return Number.isFinite(vendor) && vendor > 0 ? vendor : 0;
}

/** Returns exactly `paxCount` entries (padding with null / trimming extras). */
export function normalizePaxBasePrices(
  prices: Array<number | null> | null | undefined,
  paxCount: number,
): Array<number | null> {
  const n = Math.max(1, Math.floor(paxCount || 1));
  const src = Array.isArray(prices) ? prices : [];
  return Array.from({ length: n }, (_, i) => {
    const v = src[i];
    return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  });
}

/** Base price per person for a pax column (1-based), BEFORE margin. 0 when not entered. */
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

/**
 * Manual per-pax-column price typed on the Pricing Sheet by a Super Admin
 * (final price per person, margin included). Returns null when this column
 * has no override.
 */
export function getPriceOverrideForPax(sel: any, pax: number): number | null {
  const arr: Array<number | null> = Array.isArray(sel?._pricingOverrides) ? sel._pricingOverrides : [];
  const v = arr[Math.max(1, pax) - 1];
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * The price per person actually charged for a pax column (1-based): a Pricing
 * Sheet override when one exists, otherwise base × (1 + margin %).
 */
export function getPaxPrice(sel: any, pax: number): number {
  const override = getPriceOverrideForPax(sel, pax);
  return override !== null ? round2(override) : getPriceWithMargin(sel, pax);
}

/** Single supplement amount (USD). Added as entered — margin is NOT applied to it. */
export function getSingleSupplement(sel: any): number {
  const v = Number(sel?._singleSupplement ?? 0);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** How many pax columns still have no price entered. */
export function countMissingPaxPrices(sel: any, paxCount: number): number {
  const arr = normalizePaxBasePrices(sel?._paxBasePrices, paxCount);
  return arr.filter((v) => v == null || v <= 0).length;
}

/**
 * Interim `_pricing` snapshot. It keeps the existing "activitySupplier"
 * shape so every consumer that reads `_pricing.pricePerPerson` keeps working;
 * the figure is the margin-inclusive price for the FULL group size column.
 * (The Pricing sheet gets true per-pax-column pricing in Phase 2.)
 */
export function buildPartnerInboundPricing(sel: any, groupSize: number) {
  const size = Math.max(1, Math.floor(groupSize || 1));
  return {
    type: "activitySupplier" as const,
    pricePerPerson: getPaxPrice(sel, size),
    agentPricePerPerson: null as number | null,
    isPartnerInbound: true,
  };
}

/**
 * Applies a patch of Partner Inbound fields to a selection and refreshes
 * `_pricing` / `totalUsd` so they never go stale.
 */
export function applyPartnerInboundPatch(sel: any, patch: PartnerInboundFields, groupSize: number): any {
  const size = Math.max(1, Math.floor(groupSize || 1));
  // `_vendorMarginPct` is a read-only snapshot of the vendor's margin taken when
  // the item was added. A Super Admin's margin edit only ever touches `_marginPct`
  // on THIS itinerary's item — a patch can never overwrite the vendor reference.
  const { _vendorMarginPct: _ignoredVendorMargin, ...safePatch } = patch;
  const merged: any = { ...sel, ...safePatch, _isPartnerInbound: true };
  merged._paxBasePrices = normalizePaxBasePrices(merged._paxBasePrices, size);
  merged._pricing = buildPartnerInboundPricing(merged, size);
  merged.totalUsd = round2(merged._pricing.pricePerPerson * size);
  merged.currency = "USD";
  return merged;
}

/** Fresh selection for a just-picked Partner Inbound vendor. */
export function buildPartnerInboundSelection(opts: {
  vendor: any;
  vendorId: string;
  vendorName: string;
  instanceKey: string;
  groupSize: number;
  nprPerUsd?: number | null;
}): any {
  const vendorMargin = getVendorMarginPct(opts.vendor);
  const base: any = {
    vendorId: opts.vendorId,
    vendorName: opts.vendorName,
    _instanceKey: opts.instanceKey,
    activityName: null,
    totalUsd: 0,
    currency: "USD",
    _isPartnerInbound: true,
    _vendorMarginPct: vendorMargin,
    _marginPct: vendorMargin,
    _paxBasePrices: normalizePaxBasePrices(null, opts.groupSize),
    _singleSupplement: 0,
    _nprPerUsd: opts.nprPerUsd ?? null,
  };
  return applyPartnerInboundPatch(base, {}, opts.groupSize);
}