// ─────────────────────────────────────────────────────────────────────────────
// booking-markup — per-itinerary markup on a booking made from several itineraries.
//
// An itinerary's markup belongs to THAT itinerary's items only.
//
//   • Every itinerary on the booking has the same markup (including "none"), or
//     there is only one itinerary → nothing changes: `hasMarkup` /
//     `markupPercent` apply to the whole sheet exactly as before.
//   • The itineraries differ → `markupPackages` is set (and `markupPercent` is
//     null), and every cost item is marked up at the rate of the itinerary it
//     came from.
//
// Keep in sync with backend itinerary/utils/booking-markup.util.ts.
// ─────────────────────────────────────────────────────────────────────────────

export interface MarkupPackage {
  id: string;
  title: string;
  /** 0 = this itinerary has no markup. */
  percent: number;
  /** The source itinerary's own days — only used to recognise items that carry no package tag. */
  days: any[];
}

export interface MarkupFields {
  hasMarkup: boolean;
  markupPercent: number | null;
  markupPackages?: MarkupPackage[];
}

/** Fraction (0.2 = 20%) to add on top of the item at `days[dayIndex][key][selIndex]`. */
export type MarkupRateResolver = (dayIndex: number, key: string, selIndex: number) => number;

const KEYS = [
  "hotelSelections",
  "transportSelections",
  "airlineSelections",
  "guideSelections",
  "permitSelections",
  "activitySelections",
  "activitySupplierSelections",
];

const ID_FIELDS = ["vendorId", "serviceId", "sectorId", "vehicleTypeId", "roleId", "activityId", "permitName", "activityName"];

function percentOf(source: any): number {
  return source?.hasMarkup && Number(source.markupPercent) > 0 ? Number(source.markupPercent) : 0;
}

function identityOf(key: string, item: any): string {
  return [key, ...ID_FIELDS.map((f) => item?.[f] ?? "")].join("|");
}

function dayPackageId(day: any): string | undefined {
  return day?._packageItineraryId ?? day?.packageItineraryId ?? undefined;
}

/** Itineraries whose first day was folded into another itinerary's day. */
export function overlapPackageIds(days: any[] | null | undefined): string[] {
  const ids = (days ?? []).map((d) => d?._overlapPackageItineraryId).filter(Boolean) as string[];
  return Array.from(new Set(ids));
}

/**
 * @param expectedIds every itinerary id on the booking. One that could not be
 * loaded counts as "no markup", so another itinerary's % never spreads onto it.
 */
export function packageMarkupFields(sources: any[], expectedIds: string[] = []): MarkupFields {
  const byId = new Map<string, any>(sources.map((s) => [s.id, s]));
  const ids = Array.from(new Set<string>([...sources.map((s) => s.id), ...expectedIds]));
  const packages: MarkupPackage[] = ids.map((id) => {
    const s = byId.get(id);
    return { id, title: s?.title ?? "Itinerary", percent: percentOf(s), days: s?.days ?? [] };
  });
  const rates = new Set(packages.map((p) => p.percent));
  if (rates.size <= 1) {
    const percent = packages[0]?.percent ?? 0;
    return { hasMarkup: percent > 0, markupPercent: percent || null, markupPackages: undefined };
  }
  return { hasMarkup: true, markupPercent: null, markupPackages: packages };
}

/** `meta` (the booking's combined pricing flags) with the markup worked out for this booking's days. */
export function withBookingMarkup<T extends object>(
  meta: T,
  sourcesById: (id: string) => any,
  bookingIds: string[],
  days: any[] | null | undefined,
): T & MarkupFields {
  const ids = Array.from(new Set([...bookingIds, ...overlapPackageIds(days)]));
  const sources = ids.map(sourcesById).filter(Boolean);
  if (!sources.length) return meta as T & MarkupFields;
  return { ...meta, ...packageMarkupFields(sources, ids) };
}

/** Null when one markup (or none) applies to the whole sheet — the caller then prices as before. */
export function createMarkupRateResolver(itinerary: any): MarkupRateResolver | null {
  const packages: MarkupPackage[] | undefined = itinerary?.markupPackages;
  if (!packages?.length) return null;

  const days: any[] = itinerary.days ?? [];
  const byId = new Map(packages.map((p) => [p.id, p] as const));
  const owned = new Map<string, Set<string>>(
    packages.map((p) => {
      const set = new Set<string>();
      for (const d of p.days) for (const key of KEYS) for (const it of d?.[key] ?? []) set.add(identityOf(key, it));
      return [p.id, set] as const;
    }),
  );
  /** The only itinerary (other than `except`) that has this item, if exactly one does. */
  const soleOwner = (identity: string, except?: string): string | undefined => {
    const hits = packages.filter((p) => p.id !== except && owned.get(p.id)!.has(identity));
    return hits.length === 1 ? hits[0].id : undefined;
  };
  // Very old bookings carry no package information at all.
  const nothingTagged = !days.some((d) => dayPackageId(d));
  const cache = new Map<string, Array<string | undefined>>();

  const resolveList = (dayIndex: number, key: string): Array<string | undefined> => {
    const day = days[dayIndex];
    const list: any[] = day?.[key] ?? [];
    const owner = dayPackageId(day);
    const ids: Array<string | undefined> = list.map((it) => it?._sourcePackageId ?? owner);

    if (nothingTagged) {
      list.forEach((it, i) => {
        if (!ids[i]) ids[i] = soleOwner(identityOf(key, it));
      });
    }

    // A shared handover day: the folded-in itinerary's items may carry no tag
    // (or the day owner's), so recognise them from that itinerary's first day.
    const overlapId: string | undefined = day?._overlapPackageItineraryId;
    if (overlapId && overlapId !== owner) {
      const unclaimed = (i: number) => !list[i]?._sourcePackageId || list[i]._sourcePackageId === owner;
      const wanted = new Map<string, number>();
      for (const it of byId.get(overlapId)?.days?.[0]?.[key] ?? []) {
        const identity = identityOf(key, it);
        wanted.set(identity, (wanted.get(identity) ?? 0) + 1);
      }
      list.forEach((it, i) => {
        if (ids[i] !== overlapId) return;
        const identity = identityOf(key, it);
        wanted.set(identity, (wanted.get(identity) ?? 0) - 1);
      });
      // Folded-in items were appended after the owner's, so match from the end.
      for (let i = list.length - 1; i >= 0; i--) {
        if (!unclaimed(i) || ids[i] === overlapId) continue;
        const identity = identityOf(key, list[i]);
        if ((wanted.get(identity) ?? 0) > 0) {
          ids[i] = overlapId;
          wanted.set(identity, wanted.get(identity)! - 1);
        } else if (owner && !owned.get(owner)?.has(identity)) {
          ids[i] = soleOwner(identity, owner) ?? ids[i];
        }
      }
    }
    return ids;
  };

  return (dayIndex, key, selIndex) => {
    const cacheKey = `${dayIndex}:${key}`;
    let ids = cache.get(cacheKey);
    if (!ids) cache.set(cacheKey, (ids = resolveList(dayIndex, key)));
    const id = ids[selIndex];
    return id ? (byId.get(id)?.percent ?? 0) / 100 : 0;
  };
}