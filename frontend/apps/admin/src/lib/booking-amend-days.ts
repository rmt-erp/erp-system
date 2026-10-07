/**
 * Pure helpers for the amend editor (no React, no network) so the rules that
 * decide "did this day change?" and "what changed in the price?" can be tested
 * on their own.
 *
 * The change test mirrors the server's (booking-revision.util.ts → daysEqual):
 * keys are compared in sorted order, `undefined` values are ignored and the
 * UI-only `_uid` key never counts.
 */

const IGNORED_KEYS = new Set(['_uid']);

const SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

export function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => !IGNORED_KEYS.has(k) && value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/**
 * A deep copy of the day with every list the day editor expects present.
 * Used for DISPLAY and for the change test only: it lets an older day that is
 * missing an empty list compare equal to the same day with `[]`, so merely
 * opening a day never counts as editing it.
 */
export function withDayDefaults<T extends Record<string, any>>(day: T): T {
  const copy: Record<string, any> = JSON.parse(JSON.stringify(day ?? {}));
  for (const key of SELECTION_KEYS) if (!Array.isArray(copy[key])) copy[key] = [];
  if (!Array.isArray(copy.activities)) copy.activities = [];
  if (!Array.isArray(copy.images)) copy.images = [];
  return copy as T;
}

/** True when `edited` differs from `original` in real content. */
export function dayContentChanged(original: any, edited: any): boolean {
  return stableStringify(withDayDefaults(original)) !== stableStringify(withDayDefaults(edited));
}

/**
 * The `dayUpdates` for the amendment request: ONLY days that are in the
 * selection AND really changed, keyed by day number. Days outside the
 * selection are never included, whatever the editor state holds.
 */
export function buildDayUpdates(
  originalDays: any[],
  edits: Record<number, any>,
  selectedDayNumbers: number[],
): Record<string, any> {
  const out: Record<string, any> = {};
  for (const n of selectedDayNumbers) {
    const original = originalDays.find((d) => Number(d?.dayNumber) === n);
    const edited = edits[n];
    if (!original || !edited) continue;
    if (dayContentChanged(original, edited)) out[String(n)] = { ...edited, dayNumber: original.dayNumber };
  }
  return out;
}

// ── Costing ─────────────────────────────────────────────────────────────────

export interface CostLineLike {
  category: string;
  currency: string;
  total: number;
}

export interface CategoryDiff {
  category: string;
  oldTotal: number;
  newTotal: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function sumByCategory(lines: CostLineLike[] | null | undefined, currency: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines ?? []) {
    if (l.currency !== currency) continue;
    m.set(l.category, r2((m.get(l.category) ?? 0) + Number(l.total || 0)));
  }
  return m;
}

/** Categories whose total differs between the old and new costing lines (one currency). */
export function diffCostingByCategory(
  oldLines: CostLineLike[] | null | undefined,
  newLines: CostLineLike[] | null | undefined,
  currency: string,
): CategoryDiff[] {
  const a = sumByCategory(oldLines, currency);
  const b = sumByCategory(newLines, currency);
  const cats = Array.from(new Set([...a.keys(), ...b.keys()]));
  return cats
    .map((category) => ({ category, oldTotal: a.get(category) ?? 0, newTotal: b.get(category) ?? 0 }))
    .filter((c) => c.oldTotal !== c.newTotal);
}

/** Total in `currency`, falling back to the first currency present (same rule as the server's pickTotal). */
export function pickTotal(totals: Record<string, number> | null | undefined, currency: string): number {
  const t = totals ?? {};
  return Number(t[currency] ?? Object.values(t)[0] ?? 0);
}

export function totalsOf(lines: CostLineLike[]): Record<string, number> {
  return lines.reduce<Record<string, number>>((acc, l) => {
    acc[l.currency] = r2((acc[l.currency] ?? 0) + Number(l.total || 0));
    return acc;
  }, {});
}

/**
 * Today's rates can differ from the rates the booking was priced at. This is
 * how far the recalculated price of the UNCHANGED days is from the stored
 * total: when it isn't ~0, part of any price change comes from rates, not
 * from the days the user edited, and the screen says so.
 */
export function rateDrift(storedTotal: number, baselineRecalculatedTotal: number): number {
  return r2(baselineRecalculatedTotal - storedTotal);
}