// ─────────────────────────────────────────────────────────────────────────────
// vendorValidity
//
// Hotel vendors can carry several rate validities (see the vendor edit page):
//   • the "base" rates   → vendor.roomTypeRates / mealExtraServices / additionalProducts,
//                          valid for vendor.rateValidityFrom → rateValidityTo
//   • extra validities   → vendor.rateValidities[], each with its own copy of those fields
//
// Itinerary costing reads rates straight off `vendor.roomTypeRates` etc. Rather than
// teach every consumer about validities, we hand them an "effective vendor": the same
// vendor with the chosen validity's rates swapped in. Vendors without extra validities
// (and selections without a validity id) get the vendor back untouched.
// ─────────────────────────────────────────────────────────────────────────────

const BASE_ID = "base";

function isoDay(v: unknown): string {
  return String(v ?? "").slice(0, 10);
}

function inRange(date: string, from: string, to: string): boolean {
  if (!from && !to) return false;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/** ISO date (YYYY-MM-DD) of itinerary day N, or null when the itinerary has no start date. */
export function itineraryDayDate(startDate: string | null | undefined, dayNumber: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(startDate ?? ""));
  if (!m || !Number.isFinite(dayNumber)) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (dayNumber - 1)));
  return d.toISOString().slice(0, 10);
}

/**
 * Which validity covers `date`? Returns the validity's id, or null for the base rates.
 * Always null (= base, i.e. the old behaviour) when there is no date, no extra
 * validities, or no validity covers the date.
 */
export function pickValidityIdForDate(vendor: any, date: string | null | undefined): string | null {
  const extra: any[] = Array.isArray(vendor?.rateValidities) ? vendor.rateValidities : [];
  const day = isoDay(date);
  if (extra.length === 0 || !day) return null;

  if (inRange(day, isoDay(vendor?.rateValidityFrom), isoDay(vendor?.rateValidityTo))) return null;
  const hit = extra.find((v) => v?.id && inRange(day, isoDay(v.validFrom), isoDay(v.validTo)));
  return hit ? String(hit.id) : null;
}

/** The vendor with the given validity's rates swapped in. Unknown / empty id → the vendor as-is. */
export function applyRateValidity(vendor: any, validityId?: string | null): any {
  if (!vendor || !validityId || validityId === BASE_ID) return vendor;
  const extra: any[] = Array.isArray(vendor.rateValidities) ? vendor.rateValidities : [];
  const v = extra.find((x) => x?.id === validityId);
  if (!v) return vendor;
  return {
    ...vendor,
    roomTypeRates: v.roomTypeRates ?? [],
    mealExtraServices: v.mealExtraServices ?? [],
    additionalProducts: v.additionalProducts ?? [],
    checkInTime: v.checkInTime ?? vendor.checkInTime ?? null,
    checkOutTime: v.checkOutTime ?? vendor.checkOutTime ?? null,
    isTrekkingLodge: !!v.isTrekkingLodge,
  };
}