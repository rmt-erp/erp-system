// ─────────────────────────────────────────────────────────────────────────────
// booking-days — pure helpers for the booking Edit page's editable day list.
//
// The Edit page used to layer its changes on top of a frozen itinerary
// (deletedDayNumbers + inserted days + addedItems), and combined itineraries
// with an automatic "no hotel → fold this day into the previous one" rule.
// It now works on ONE plain, ordered list of days (numbered 1..N) that the
// office edits directly — merge any days they choose, move / add / delete
// days, add or remove items — and that list is what gets auto-saved.
//
// Every function here is pure (never mutates its input) so the page can keep
// an undo history of whole day lists.
// ─────────────────────────────────────────────────────────────────────────────

import type { Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { expandHotelPackageDays } from "@/lib/package-days";
import { buildNightDays, findStaySourceDay, hotelNamesOf, type NightKind } from "@/lib/booking-nights";

/** Per-day selection arrays (everything except custom `activities`). */
export const SELECTION_KEYS = [
  "hotelSelections",
  "transportSelections",
  "airlineSelections",
  "guideSelections",
  "permitSelections",
  "activitySelections",
  "activitySupplierSelections",
] as const;

// Loose on purpose: SELECTION_KEYS are indexed dynamically, and writing through a
// union of keys on the strict ItineraryDay type collapses to an impossible
// intersection of the selection array types.
type AnyDay = Record<string, any>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function emptyDay(dayNumber: number): ItineraryDay {
  return {
    // Marks a day the office created by hand (not from an itinerary), so
    // removing the last itinerary never takes it away.
    _manualDay: true,
    dayNumber,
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
  } as ItineraryDay;
}

/** Which package a day belongs to (frontend + backend spellings). */
export function dayPackageId(day: any): string | undefined {
  return day?._packageItineraryId ?? day?.packageItineraryId ?? undefined;
}

export function dayPackageTitle(day: any): string | undefined {
  return day?._packageTitle ?? day?.packageTitle ?? undefined;
}

/** Number of selections + custom activities on a day. */
export function countDayItems(day: any): number {
  // Hotel-package day activities (lib/package-days.ts) are descriptive text, not items.
  let n = (day?.activities ?? []).filter((a: any) => a?.type === "custom" && !a?._fromPackage).length;
  for (const key of SELECTION_KEYS) n += (day?.[key] ?? []).length;
  return n;
}

/** Distinct source-package titles of the items on a day (used to badge mixed days). */
export function daySourceTitles(day: any): string[] {
  const titles: string[] = [];
  const push = (it: any) => {
    const t = it?._sourcePackageTitle;
    if (t && !titles.includes(t)) titles.push(t);
  };
  for (const key of SELECTION_KEYS) (day?.[key] ?? []).forEach(push);
  (day?.activities ?? []).forEach(push);
  return titles;
}

function tagList(list: any[] | undefined, pkgId: string | undefined, pkgTitle: string | undefined) {
  return (list ?? []).map((item) =>
    item?._sourcePackageId || !pkgId
      ? item
      : { ...item, _sourcePackageId: pkgId, _sourcePackageTitle: item?._sourcePackageTitle ?? pkgTitle },
  );
}

/**
 * Sorts by dayNumber, renumbers 1..N, makes sure every selection array
 * exists, mirrors the package tags under both spellings and tags every item
 * with the package it came from (so a package can be removed later without
 * touching days/items that belong to another one).
 */
export function normalizeDays(days: ItineraryDay[] | null | undefined): ItineraryDay[] {
  return [...(days ?? [])]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((raw, i) => {
      const d = raw as AnyDay;
      const pkgId = dayPackageId(d);
      const pkgTitle = dayPackageTitle(d);
      // Items are tagged with their itinerary exactly once per day (the flag
      // keeps items the office adds later from being re-tagged on reload).
      const shouldTag = !!pkgId && !d._itemsTagged;
      const next: AnyDay = { ...d, dayNumber: i + 1 };
      next.activities = shouldTag ? tagList(d.activities, pkgId, pkgTitle) : d.activities ?? [];
      for (const key of SELECTION_KEYS) next[key] = shouldTag ? tagList(d[key], pkgId, pkgTitle) : d[key] ?? [];
      if (shouldTag) next._itemsTagged = true;
      if (!Array.isArray(next.images)) next.images = [];
      if (pkgId) {
        next._packageItineraryId = pkgId;
        next.packageItineraryId = pkgId;
      }
      if (pkgTitle) {
        next._packageTitle = pkgTitle;
        next.packageTitle = pkgTitle;
      }
      return next as ItineraryDay;
    });
}

function renumber(days: ItineraryDay[]): ItineraryDay[] {
  return days.map((d, i) => (d.dayNumber === i + 1 ? d : ({ ...d, dayNumber: i + 1 } as ItineraryDay)));
}

// ── Day operations ───────────────────────────────────────────────────────────

/**
 * Merges the chosen days into the EARLIEST chosen one: their hotels,
 * transport, flights, guides, permits, activities, photos and notes are all
 * kept, the other chosen days disappear and everything after renumbers.
 * Any days may be merged — adjacent or not, from the same or different
 * itineraries.
 */
export function mergeDays(
  days: ItineraryDay[],
  numbers: number[],
): { days: ItineraryDay[]; removed: number; targetDayNumber: number } {
  const sel = Array.from(new Set(numbers))
    .filter((n) => days.some((d) => d.dayNumber === n))
    .sort((a, b) => a - b);
  if (sel.length < 2) return { days, removed: 0, targetDayNumber: sel[0] ?? 0 };

  const targetNo = sel[0];
  const absorbed = new Set(sel.slice(1));
  const byNo = new Map(days.map((d) => [d.dayNumber, d] as const));
  const target = clone(byNo.get(targetNo)) as AnyDay;

  const titles: string[] = target.title ? [target.title] : [];
  const notes: string[] = target.notes ? [target.notes] : [];

  for (const n of sel.slice(1)) {
    const src = clone(byNo.get(n)) as AnyDay;
    for (const key of SELECTION_KEYS) target[key] = [...(target[key] ?? []), ...(src[key] ?? [])];
    target.activities = [...(target.activities ?? []), ...(src.activities ?? [])];
    target.images = [...(target.images ?? []), ...(src.images ?? [])];
    // Keep the hotel-package day info (lib/package-days.ts) of every merged day.
    if (src._packageDays?.length) target._packageDays = [...(target._packageDays ?? []), ...src._packageDays];
    if (src.title && !titles.includes(src.title)) titles.push(src.title);
    if (src.notes) notes.push(src.notes);
  }

  target.title = titles.length ? titles.join(" / ") : null;
  target.notes = notes.length ? notes.join("\n\n") : null;
  // A custom drag-order only covered the original items — fall back to the
  // default order for the combined day.
  delete target._itemOrder;
  // The handover marker of an old auto-folded day no longer describes this day.
  delete target._overlapPackageItineraryId;
  delete target._overlapPackageTitle;

  const out = days.filter((d) => !absorbed.has(d.dayNumber)).map((d) => (d.dayNumber === targetNo ? (target as ItineraryDay) : d));
  return { days: renumber(out), removed: absorbed.size, targetDayNumber: targetNo };
}

export function deleteDay(days: ItineraryDay[], dayNumber: number): ItineraryDay[] {
  return renumber(days.filter((d) => d.dayNumber !== dayNumber));
}

export function replaceDay(days: ItineraryDay[], updated: ItineraryDay): ItineraryDay[] {
  return days.map((d) => (d.dayNumber === updated.dayNumber ? updated : d));
}

/** Moves the day currently at `from` so it ends up at position `to` (both 1-based). */
export function moveDay(days: ItineraryDay[], from: number, to: number): ItineraryDay[] {
  const arr = [...days];
  const fi = arr.findIndex((d) => d.dayNumber === from);
  const ti = arr.findIndex((d) => d.dayNumber === to);
  if (fi < 0 || ti < 0 || fi === ti) return days;
  const [moved] = arr.splice(fi, 1);
  arr.splice(ti, 0, moved);
  return renumber(arr);
}

/** Inserts a blank day so it becomes Day `position`; later days move one later. */
export function insertEmptyDay(days: ItineraryDay[], position: number): ItineraryDay[] {
  const idx = Math.max(0, Math.min(days.length, position - 1));
  const arr = [...days];
  arr.splice(idx, 0, emptyDay(idx + 1));
  return renumber(arr);
}

/**
 * Pre night / Post night: extends the stay at the hotel(s) of the FIRST day
 * (pre) or the LAST day THAT HAS A HOTEL (post — see findStaySourceDay) by
 * `nights` nights. Each night is one new day that
 * carries a copy of that hotel, placed before the first day / after the last
 * day, and everything renumbers. Returns the list unchanged (added: 0) when
 * there are no days or the day has no hotel. The caller moves the travel dates.
 */
export function extendStay(
  days: ItineraryDay[],
  kind: NightKind,
  nights: number,
): { days: ItineraryDay[]; added: number; hotelNames: string[] } {
  if (!days.length) return { days, added: 0, hotelNames: [] };
  const source = findStaySourceDay(days, kind);
  const extra = buildNightDays(source, kind, nights);
  if (!extra.length) return { days, added: 0, hotelNames: [] };
  const merged = kind === "pre" ? [...extra, ...days] : [...days, ...extra];
  return { days: renumber(merged), added: extra.length, hotelNames: hotelNamesOf(source) };
}

// ── Itinerary (package) operations ───────────────────────────────────────────

/**
 * The days of `src` (a full itinerary), ready to be dropped into a booking:
 * deep-cloned, nested ids prefixed so two itineraries can never collide,
 * and every day/item tagged with the itinerary it came from.
 */
export function daysFromItinerary(src: Itinerary): ItineraryDay[] {
  const prefix = `p${String(src.id).replace(/-/g, "").slice(0, 8)}`;
  const srcDays = [...((src as any).days ?? [])].sort((a: any, b: any) => a.dayNumber - b.dayNumber);
  const mapped = srcDays.map((day: any) => {
    const c = clone(day) as AnyDay;
    c.activities = (c.activities ?? []).map((a: any) => ({ ...a, id: `${prefix}-${a.id}` }));
    c.images = (c.images ?? []).map((img: any) => ({ ...img, id: `${prefix}-${img.id}` }));
    c._packageItineraryId = src.id;
    c.packageItineraryId = src.id;
    c._packageTitle = src.title;
    c.packageTitle = src.title;
    return c as ItineraryDay;
  });
  // A multi-day hotel package (e.g. 2N/3D) on one of these days brings its
  // remaining days along (lib/package-days.ts). Nothing to expand → unchanged.
  return expandHotelPackageDays(mapped).days;
}

/** Adds an itinerary's days at the start or end of the booking (keeps every other edit). */
export function addItineraryDays(
  days: ItineraryDay[],
  src: Itinerary,
  position: "start" | "end",
): { days: ItineraryDay[]; added: number } {
  const incoming = normalizeDays(daysFromItinerary(src));
  const merged = position === "start" ? [...incoming, ...days] : [...days, ...incoming];
  return { days: renumber(merged), added: incoming.length };
}

/**
 * Every itinerary that still contributes to `days` — as the owner of a day or
 * through items carried on a merged day. Used to keep the same itinerary from
 * being added to a booking twice.
 */
export function collectPackageIds(days: ItineraryDay[] | null | undefined): string[] {
  const out: string[] = [];
  const push = (id?: string) => {
    if (id && !out.includes(id)) out.push(id);
  };
  for (const d of (days ?? []) as AnyDay[]) {
    push(dayPackageId(d));
    for (const key of SELECTION_KEYS) (d[key] ?? []).forEach((it: any) => push(it?._sourcePackageId));
    (d.activities ?? []).forEach((a: any) => push(a?._sourcePackageId));
  }
  return out;
}

/**
 * Adds an itinerary (package) AT a given day instead of at the start / end.
 *
 *  - The package's Day 1 is MERGED into `dayNumber` (hotels, transport,
 *    flights, guides, permits, activities, photos and notes are all kept).
 *  - The package's Day 2..M become new days placed right after it.
 *  - Every existing day after `dayNumber` moves down by M - 1, so the order is
 *    e.g. current Day 1 + package Day 1 → package Day 2 → package Day 3 →
 *    current Day 2 → current Day 3 …
 *
 * Pure: never mutates `days`. When `dayNumber` doesn't exist (or the booking
 * has no days yet) the package is simply appended at the end instead.
 * `added` is the number of NEW days created (M - 1 when merged, M when appended).
 */
export function insertItineraryAtDay(
  days: ItineraryDay[],
  src: Itinerary,
  dayNumber: number,
): { days: ItineraryDay[]; added: number; targetDayNumber: number; merged: boolean } {
  const incoming = normalizeDays(daysFromItinerary(src));
  if (!incoming.length) return { days, added: 0, targetDayNumber: dayNumber, merged: false };

  const idx = days.findIndex((d) => d.dayNumber === dayNumber);
  if (idx < 0) {
    const appended = addItineraryDays(days, src, "end");
    return { days: appended.days, added: appended.added, targetDayNumber: days.length + 1, merged: false };
  }

  // Lay the package's days out right after the chosen day, number everything,
  // then fold the package's Day 1 into the chosen day with the same routine
  // the "merge days" action uses — so both behave identically.
  const laidOut = renumber([...days.slice(0, idx + 1), ...incoming, ...days.slice(idx + 1)]);
  const target = laidOut[idx].dayNumber;
  const result = mergeDays(laidOut, [target, target + 1]);
  return { days: result.days, added: incoming.length - 1, targetDayNumber: target, merged: true };
}

/**
 * Removes one itinerary from the booking: its items are taken off every day,
 * and days that only held its items (or nothing at all) are dropped. Days
 * you merged other itineraries' items into stay, with those items intact.
 */
export function removeItineraryDays(
  days: ItineraryDay[],
  pkgId: string,
  /** True when this is the last itinerary on the booking: untagged (older) days that weren't added by hand go with it. */
  isLastItinerary = false,
): { days: ItineraryDay[]; removed: number } {
  const kept: ItineraryDay[] = [];
  let removed = 0;
  for (const raw of days) {
    const d = clone(raw) as AnyDay;
    if (isLastItinerary && !dayPackageId(d) && !d._manualDay) {
      removed += 1;
      continue;
    }
    for (const key of SELECTION_KEYS) d[key] = (d[key] ?? []).filter((it: any) => it?._sourcePackageId !== pkgId);
    d.activities = (d.activities ?? []).filter((it: any) => it?._sourcePackageId !== pkgId);

    if (dayPackageId(d) === pkgId) {
      if (countDayItems(d) === 0) {
        removed += 1;
        continue;
      }
      // Still holds another itinerary's items → it now belongs to that one.
      let owner: any;
      for (const key of SELECTION_KEYS) owner = owner ?? (d[key] ?? []).find((it: any) => it?._sourcePackageId);
      owner = owner ?? (d.activities ?? []).find((it: any) => it?._sourcePackageId);
      if (owner) {
        d._packageItineraryId = owner._sourcePackageId;
        d.packageItineraryId = owner._sourcePackageId;
        d._packageTitle = owner._sourcePackageTitle;
        d.packageTitle = owner._sourcePackageTitle;
      } else {
        delete d._packageItineraryId;
        delete d.packageItineraryId;
        delete d._packageTitle;
        delete d.packageTitle;
      }
    }
    kept.push(d as ItineraryDay);
  }
  return { days: renumber(kept), removed };
}

/**
 * Re-orders days to follow a new itinerary order. Days keep their relative
 * order inside an itinerary (so any day you moved stays where you put it
 * within it); days with no itinerary (added by hand) stay attached to the
 * itinerary above them.
 */
export function reorderDaysByPackages(days: ItineraryDay[], orderedIds: string[]): ItineraryDay[] {
  let carry = -1;
  const keyed = days.map((d, i) => {
    const pid = dayPackageId(d);
    const idx = pid ? orderedIds.indexOf(pid) : -1;
    if (idx >= 0) carry = idx;
    return { d, key: idx >= 0 ? idx : carry, i };
  });
  keyed.sort((a, b) => a.key - b.key || a.i - b.i);
  return renumber(keyed.map((k) => k.d));
}

/** How many of the current days belong to each itinerary. */
export function countDaysByPackage(days: ItineraryDay[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of days) {
    const pid = dayPackageId(d);
    if (pid) out[pid] = (out[pid] ?? 0) + 1;
  }
  return out;
}

// ── Dates ────────────────────────────────────────────────────────────────────

/** yyyy-MM-dd shifted by `delta` calendar days (local time, no timezone drift). */
export function shiftIsoDate(iso: string, delta: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Inclusive number of calendar days between two yyyy-MM-dd dates (0 when unset / invalid). */
export function isoSpanDays(dep: string | null, ret: string | null): number {
  if (!dep || !ret) return 0;
  const diff = Math.round((new Date(ret + "T00:00:00").getTime() - new Date(dep + "T00:00:00").getTime()) / 86400000) + 1;
  return diff > 0 ? diff : 0;
}

// ── Loading bookings saved before this editor existed ────────────────────────

/**
 * Builds the current day list for a booking that still uses the older layered
 * model (frozen snapshot + deletedDayNumbers + blank inserted days + added
 * items + extra days implied by the travel dates). The result is exactly
 * what the old Edit page showed and priced, so opening such a booking looks
 * identical — it just becomes one plain editable list.
 */
export function buildLegacyWorkingDays(opts: {
  frozenDays: ItineraryDay[];
  deletedDayNumbers: number[];
  insertedDayNumbers: number[];
  addedDays: Record<number, ItineraryDay>;
  departureDate: string | null;
  returnDate: string | null;
}): ItineraryDay[] {
  const { frozenDays, deletedDayNumbers, insertedDayNumbers, addedDays, departureDate, returnDate } = opts;

  const sorted = [...frozenDays].sort((a, b) => a.dayNumber - b.dayNumber);
  const dropped = new Set(deletedDayNumbers);
  const base = sorted.filter((d) => !dropped.has(d.dayNumber)).map((d, i) => ({ ...d, dayNumber: i + 1 }));

  let display: ItineraryDay[] = base;
  if (insertedDayNumbers.length) {
    const inserted = new Set(insertedDayNumbers);
    const total = base.length + inserted.size;
    const out: ItineraryDay[] = [];
    let next = 0;
    for (let n = 1; n <= total && next < base.length; n++) {
      if (inserted.has(n)) continue;
      out.push({ ...base[next++], dayNumber: n });
    }
    display = out;
  }

  const originalMax = display.length + insertedDayNumbers.length;
  const span = isoSpanDays(departureDate, returnDate) || originalMax;
  const impliedMax = Math.max(originalMax, span);
  const nums = new Set<number>();
  for (let n = 1; n <= impliedMax; n++) nums.add(n);
  for (const k of Object.keys(addedDays)) nums.add(Number(k));

  const byNumber = new Map(display.map((d) => [d.dayNumber, d] as const));
  const merged = Array.from(nums)
    .sort((a, b) => a - b)
    .map((n) => {
      const original = byNumber.get(n);
      const added = addedDays[n];
      if (!original) return added ?? emptyDay(n);
      if (!added) return original;
      const out: AnyDay = { ...original };
      for (const key of SELECTION_KEYS) out[key] = [...((original as any)[key] ?? []), ...((added as any)[key] ?? [])];
      return out as ItineraryDay;
    });

  return normalizeDays(merged);
}