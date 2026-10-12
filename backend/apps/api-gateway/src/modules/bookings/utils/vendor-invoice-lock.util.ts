import { SupplierType } from '../entities/booking-supplier-status.entity';
import type { VendorEmailSection } from '../entities/booking-vendor-email.entity';

/**
 * A vendor on a booking is identified by section + (vendor id, or — for a line added by hand with
 * no id — the vendor name). A locked vendor is blocked by id AND by name, so a hand-added line for
 * the same vendor is blocked too.
 */
export const normalizeVendorName = (name: string | null | undefined): string => (name ?? '').trim().toLowerCase();

export const vendorKeyOf = (vendorId: string | null | undefined, vendorName: string | null | undefined): string =>
  vendorId ? vendorId : `name:${normalizeVendorName(vendorName)}`;

export const lockKey = (section: VendorEmailSection, vendorId: string | null | undefined, vendorName: string | null | undefined): string =>
  `${section}|${vendorKeyOf(vendorId, vendorName)}`;

/** Supplier-status line type → vendor section. Guides have no vendor invoice, so they are never locked. */
export function sectionOfSupplierType(type: SupplierType): VendorEmailSection | null {
  switch (type) {
    case SupplierType.HOTEL: return 'stay';
    case SupplierType.TRANSPORT: return 'transport';
    case SupplierType.FLIGHT: return 'flight';
    default: return null;
  }
}

/** The vendor selections of one itinerary day, as comparable strings per section+vendor. */
export function vendorSelectionFingerprints(days: any[] | null | undefined): Map<string, string> {
  const out = new Map<string, string[]>();
  const add = (section: VendorEmailSection, sels: any[] | undefined, dayNumber: number) => {
    for (const s of sels ?? []) {
      if (!s) continue;
      const key = lockKey(section, s.vendorId, s.vendorName);
      if (!out.has(key)) out.set(key, []);
      out.get(key)!.push(`${dayNumber}:${JSON.stringify(s)}`);
    }
  };
  (days ?? []).forEach((d, i) => {
    const n = Number(d?.dayNumber ?? i + 1);
    add('stay', d?.hotelSelections, n);
    add('transport', d?.transportSelections, n);
    add('flight', d?.airlineSelections, n);
    add('suppliers', d?.activitySupplierSelections, n);
  });
  return new Map([...out.entries()].map(([k, v]) => [k, v.sort().join('||')]));
}

/** Lock keys whose vendor selections differ between two versions of the itinerary (added, removed or edited). */
export function changedVendorKeys(before: any[] | null | undefined, after: any[] | null | undefined): Set<string> {
  const a = vendorSelectionFingerprints(before);
  const b = vendorSelectionFingerprints(after);
  const changed = new Set<string>();
  for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) changed.add(k);
  return changed;
}