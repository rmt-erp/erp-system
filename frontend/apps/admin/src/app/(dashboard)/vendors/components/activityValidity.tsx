// Rate validities for Activity Suppliers (activity pricing + offer packages)
// and Partner Inbound vendors (margin only). Stored in the same vendors.rate_validities
// column the hotel validities use; the base rates stay on the vendor's own fields.

import { uid, type VendorPackage } from './vendorShared';
import { serializeActivityPackages, type ActivityVendorRate } from './ActivityStep4';

export interface ActivityValidityState {
  id: string;
  validFrom: string;
  validTo: string;
  /** Activity Supplier: activity pricing rows */
  rates: ActivityVendorRate[];
  /** Activity Supplier: offer packages */
  packages: VendorPackage[];
  packagesEnabled: boolean;
  /** Partner Inbound: margin % */
  margin: number;
}

/**
 * New validity as a deep copy of the current (base) activity data. Ids are regenerated.
 * Row / package validity windows that were filled in move to the new validity's dates.
 */
export function cloneActivityValidity(
  source: { rates: ActivityVendorRate[]; packages: VendorPackage[]; packagesEnabled: boolean; margin: number },
  validFrom: string,
  validTo: string,
): ActivityValidityState {
  return {
    id: uid(),
    validFrom, validTo,
    rates: source.rates.map(r => ({
      ...r,
      _key: crypto.randomUUID(),
      validFrom: r.validFrom ? validFrom : r.validFrom,
      validTo:   r.validTo   ? validTo   : r.validTo,
    })),
    packages: source.packages.map(p => ({
      ...p, id: uid(),
      inclusions: [...(p.inclusions ?? [])],
      pricing: p.pricing.map(r => ({ ...r, id: uid() })),
      days: p.days.map(d => ({ ...d, id: uid(), activities: [...d.activities] })),
      validFrom:  p.validFrom  ? validFrom : p.validFrom,
      validUntil: p.validUntil ? validTo   : p.validUntil,
    })),
    packagesEnabled: source.packagesEnabled,
    margin: source.margin,
  };
}

/** API shape for one validity (same field names the vendor itself uses). */
export function serializeActivityValidity(
  v: ActivityValidityState,
  opts: { isPartnerInbound: boolean; vendorName: string },
) {
  if (opts.isPartnerInbound) {
    // Same margin-only entry the vendor itself stores (see edit page / add page)
    return {
      id: v.id, validFrom: v.validFrom, validTo: v.validTo,
      activityVendorRates: v.margin > 0
        ? [{
            name: opts.vendorName.trim() || 'Margin',
            validFrom: '', validTo: '',
            baseRate: 0, sellingRate: 0, totalUsd: 0,
            markup: v.margin,
          }]
        : [],
    };
  }
  return {
    id: v.id, validFrom: v.validFrom, validTo: v.validTo,
    activityVendorRates: v.rates,
    additionalProducts: v.packagesEnabled ? serializeActivityPackages(v.packages) : [],
  };
}