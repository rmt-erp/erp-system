// ─────────────────────────────────────────────────────────────────────────────
// package-days — expands a multi-day HOTEL PACKAGE into real booking days.
//
// A hotel vendor's package has a duration such as "2N/3D" and a `days[]` list
// (title + activities per package day). On an itinerary the package is picked
// on ONE day (hotelSelections[].packages / _assignedPackages), so a 2N/3D
// package used to occupy a single day in the booking even though it really
// covers three. This helper fixes that:
//
//   • Package Day 1 stays on the itinerary day that carries the package
//     (its activities are added to that day).
//   • Package Day 2..N get a brand-new day each, inserted right after it,
//     titled / filled from the package's own day list.
//   • Every following day shifts down and the whole list is renumbered 1..N,
//     so the booking's number of days grows with the package.
//
// Nothing about pricing changes: the package is still priced from the hotel
// selection (_assignedPackages) on its original day; the new days only carry
// the package's day titles + activities (as unpriced "custom" activities).
//
// The same algorithm exists on the backend
// (modules/bookings/utils/package-days.util.ts) — the booking snapshot is
// built there at create time, and day numbers (e.g. deletedDayNumbers) must
// line up with what the New Booking page previews. KEEP THE TWO IN SYNC.
//
// Idempotent: each hotel selection that has been expanded is stamped with
// `_expandedPackageIds`, so running this again on an already-expanded list
// (e.g. when the Edit page loads a saved booking) never adds days twice —
// even if the office later merged, moved or deleted some of those days.
// ─────────────────────────────────────────────────────────────────────────────

/** Display data for one package day, attached to the day it landed on (`day._packageDays`). */
export interface PackageDayInfo {
  packageId: string;
  packageName: string;
  vendorId?: string;
  vendorName?: string;
  /** 1-based position of this day inside the package. */
  dayIndex: number;
  /** How many days the package covers in total. */
  totalDays: number;
  /** Nights, when the duration says so (e.g. 2 for "2N/3D"). */
  nights: number | null;
  /** Raw duration text from the vendor, e.g. "2N/3D". */
  duration: string | null;
  title: string | null;
  activities: string[];
}

export interface ExpandPackageDaysResult<T> {
  days: T[];
  /** Number of brand-new days inserted. */
  added: number;
  /** True when anything at all changed (days inserted and/or package info attached). */
  changed: boolean;
}

/**
 * Reads "2N/3D", "3D/2N", "2 Nights / 3 Days", "2N3D", "3D", "3 Days", "2N" …
 * Days win when present; with only nights it's nights + 1.
 */
export function parsePackageDuration(duration?: string | null): { nights: number | null; days: number | null } {
  const s = String(duration ?? "");
  const n = s.match(/(\d+)\s*n(?:ights?)?(?![a-z])/i);
  const d = s.match(/(\d+)\s*d(?:ays?)?(?![a-z])/i);
  const nights = n ? parseInt(n[1], 10) : null;
  let days = d ? parseInt(d[1], 10) : null;
  if (days == null && nights != null) days = nights + 1;
  return { nights, days };
}

/** How many calendar days a vendor package covers (>= 1). */
export function packageSpanDays(pkg: any): number {
  const parsed = parsePackageDuration(pkg?.duration).days;
  if (parsed && parsed > 0) return parsed;
  const listed = Array.isArray(pkg?.days) ? pkg.days.length : 0;
  return Math.max(1, listed);
}

const isGenericDayTitle = (t: string) => /^day\s*\d+$/i.test(t.trim());

const dayPkgId = (d: any): string | undefined => d?._packageItineraryId ?? d?.packageItineraryId ?? undefined;

function blankPackageDay(origin: any): any {
  const day: any = {
    dayNumber: 0, // renumbered by the caller
    title: null,
    activities: [],
    notes: null,
    hotelSelections: [],
    transportSelections: [],
    airlineSelections: [],
    guideSelections: [],
    permitSelections: [],
    activitySelections: [],
    activitySupplierSelections: [],
    images: [],
    _packageDays: [],
    _generatedFromPackage: true,
  };
  // Belongs to the same itinerary as the day that carries the package.
  const pid = dayPkgId(origin);
  if (pid) {
    day._packageItineraryId = pid;
    day.packageItineraryId = pid;
  }
  const ptitle = origin?._packageTitle ?? origin?.packageTitle;
  if (ptitle) {
    day._packageTitle = ptitle;
    day.packageTitle = ptitle;
  }
  return day;
}

export interface ExpandPackageDaysOptions {
  /**
   * Only look for packages on the days with these day numbers (current
   * numbering). Used when the office has JUST picked a package on one day, so
   * older, not-yet-expanded packages elsewhere in the list are left alone.
   * Omit to check every day (the original behaviour).
   */
  onlyDayNumbers?: number[];
}

export function expandHotelPackageDays<T extends Record<string, any>>(
  input: T[] | null | undefined,
  opts?: ExpandPackageDaysOptions,
): ExpandPackageDaysResult<T> {
  const original = (input ?? []) as T[];
  if (!original.length) return { days: original, added: 0, changed: false };

  const work: any[] = [...original].sort((a, b) => a.dayNumber - b.dayNumber).map((d) => ({ ...d }));
  const only = opts?.onlyDayNumbers ? new Set<number>(opts.onlyDayNumbers) : null;
  const consumed = new Set<string>(); // `${dayIdx}|${vendorKey}|${packageId}`
  const insertsAfter = new Map<number, any[]>();
  let added = 0;
  let changed = false;

  const vendorKey = (h: any) => String(h?._instanceKey ?? h?.vendorId ?? "");
  const assignedIds = (h: any): string[] =>
    (Array.isArray(h?._assignedPackages) ? h._assignedPackages : []).map((a: any) => String(a?.packageId ?? ""));

  for (let i = 0; i < work.length; i++) {
    const day = work[i];
    if (only && !only.has(day.dayNumber)) continue;
    const hits: Array<{ h: any; a: any; pkg: any; span: number; covered: number }> = [];

    for (const h of day.hotelSelections ?? []) {
      if (!h?.vendorId) continue;
      const assigned: any[] = Array.isArray(h._assignedPackages) ? h._assignedPackages : [];
      for (const a of assigned) {
        if (!a?.packageId) continue;
        const pkgId = String(a.packageId);
        if (consumed.has(`${i}|${vendorKey(h)}|${pkgId}`)) continue;
        if (Array.isArray(h._expandedPackageIds) && h._expandedPackageIds.map(String).includes(pkgId)) continue;
        const pkg = (Array.isArray(h.packages) ? h.packages : []).find((p: any) => String(p?.id) === pkgId);
        if (!pkg) continue;
        const span = packageSpanDays(pkg);
        if (span <= 1) continue;

        // Following days of the SAME itinerary that already carry this very
        // package (the planner picked it again on day 2, 3…) already stand
        // in for package days 2, 3… — fill them instead of inserting.
        let covered = 0;
        while (covered < span - 1) {
          const next = work[i + covered + 1];
          if (!next || dayPkgId(next) !== dayPkgId(day)) break;
          const carries = (next.hotelSelections ?? []).some(
            (h2: any) => vendorKey(h2) === vendorKey(h) && assignedIds(h2).includes(pkgId),
          );
          if (!carries) break;
          covered += 1;
        }
        hits.push({ h, a, pkg, span, covered });
      }
    }
    if (!hits.length) continue;

    const coveredMax = Math.max(...hits.map((x) => x.covered));
    const tailNeeded = Math.max(...hits.map((x) => x.span - 1));
    const insertCount = Math.max(0, tailNeeded - coveredMax);

    for (const x of hits) {
      const pid = String(x.a.packageId);
      for (let c = 1; c <= x.covered; c++) {
        consumed.add(`${i + c}|${vendorKey(x.h)}|${pid}`);
        // Stamp the covered day's own selection too, so a later re-run
        // doesn't treat it as the start of a fresh package.
        const cd = work[i + c];
        cd.hotelSelections = (cd.hotelSelections ?? []).map((h2: any) =>
          vendorKey(h2) === vendorKey(x.h) && assignedIds(h2).includes(pid) && !(h2._expandedPackageIds ?? []).map(String).includes(pid)
            ? { ...h2, _expandedPackageIds: [...(h2._expandedPackageIds ?? []), pid] }
            : h2,
        );
      }
    }

    const created: any[] = Array.from({ length: insertCount }, () => blankPackageDay(day));
    const tail: any[] = [...work.slice(i + 1, i + 1 + coveredMax), ...created];

    // Stamp the selections so this package is never expanded twice.
    const stamp = new Map<any, string[]>();
    for (const x of hits) stamp.set(x.h, [...(stamp.get(x.h) ?? []), String(x.a.packageId)]);
    day.hotelSelections = (day.hotelSelections ?? []).map((h: any) =>
      stamp.has(h) ? { ...h, _expandedPackageIds: [...(h._expandedPackageIds ?? []), ...stamp.get(h)!] } : h,
    );

    for (const x of hits) {
      const pkgDays: any[] = [...(Array.isArray(x.pkg.days) ? x.pkg.days : [])].sort(
        (p: any, q: any) => (p?.dayNumber ?? 0) - (q?.dayNumber ?? 0),
      );
      const parsed = parsePackageDuration(x.pkg.duration);
      const packageName = String(x.a.packageName ?? x.pkg.name ?? "Package");

      for (let j = 0; j < x.span; j++) {
        const target: any = j === 0 ? day : tail[j - 1];
        if (!target) continue;
        const pd = pkgDays[j];
        const rawTitle = typeof pd?.title === "string" ? pd.title.trim() : "";
        const activities: string[] = (Array.isArray(pd?.activities) ? pd.activities : [])
          .map((s: any) => (typeof s === "string" ? s : s?.title ?? s?.name ?? ""))
          .map((s: string) => String(s).trim())
          .filter(Boolean);

        const info: PackageDayInfo = {
          packageId: String(x.a.packageId),
          packageName,
          vendorId: x.h.vendorId,
          vendorName: x.h.vendorName,
          dayIndex: j + 1,
          totalDays: x.span,
          nights: parsed.nights,
          duration: x.pkg.duration ? String(x.pkg.duration) : null,
          title: rawTitle && !isGenericDayTitle(rawTitle) ? rawTitle : null,
          activities,
        };
        target._packageDays = [...(target._packageDays ?? []), info];

        // Unpriced "custom" activities, so the day accordion / PDF / table
        // show them with no further work. Flagged so they can be told apart.
        // When the day already knows which itinerary it belongs to (Edit
        // page), tag them with it so "remove this itinerary" takes them too.
        const ownerId = dayPkgId(target);
        const ownerTitle = target?._packageTitle ?? target?.packageTitle;
        target.activities = [
          ...(target.activities ?? []),
          ...activities.map((title, k) => ({
            id: `pkgday-${x.h.vendorId}-${x.a.packageId}-${j + 1}-${k}`,
            type: "custom",
            title,
            description: null,
            time: null,
            _fromPackage: true,
            _packageName: packageName,
            _packageDayIndex: j + 1,
            ...(ownerId ? { _sourcePackageId: ownerId, _sourcePackageTitle: ownerTitle } : {}),
          })),
        ];

        // Newly created days get a readable title; existing days keep theirs.
        if (j > 0 && target._generatedFromPackage && !target.title) {
          target.title = info.title ?? `${packageName} — Day ${j + 1}`;
        }
      }
    }

    if (created.length) {
      insertsAfter.set(i + coveredMax, [...(insertsAfter.get(i + coveredMax) ?? []), ...created]);
      added += created.length;
    }
    changed = true;
  }

  if (!changed) return { days: original, added: 0, changed: false };

  const out: any[] = [];
  work.forEach((d, idx) => {
    out.push(d);
    for (const extra of insertsAfter.get(idx) ?? []) out.push(extra);
  });
  return { days: out.map((d, i) => ({ ...d, dayNumber: i + 1 })) as T[], added, changed: true };
}