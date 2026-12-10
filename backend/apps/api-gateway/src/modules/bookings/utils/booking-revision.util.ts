// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for booking amendments ("revisions").
//
// No Nest / TypeORM imports on purpose, so the rules that protect a locked
// booking can be unit tested in isolation (see booking-revision.util.spec.ts).
// ─────────────────────────────────────────────────────────────────────────────

export const REVISION_DAY_SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

export type RevisionScope = 'itinerary' | 'invoice' | 'both' | 'trip' | 'additional';

/** One line-by-line description of what changed on a day, e.g. "Hotel added: Hyatt". */
export interface RevisionDayChange {
  dayNumber: number;
  lines: string[];
}

export interface RevisionCostingChange {
  changed: boolean;
  currency: string;
  oldTotal: number;
  newTotal: number;
  oldTotalsByCurrency: Record<string, number>;
  newTotalsByCurrency: Record<string, number>;
}

export interface RevisionChanges {
  days: RevisionDayChange[];
  /** null when the amendment left the costing alone (itinerary details only). */
  costing: RevisionCostingChange | null;
  /** Trip-detail amendments only (dates / pax size / travellers): one before→after line per change. */
  trip?: { field: string; label: string; oldValue: string | number | null; newValue: string | number | null }[];
  /** "Additional booking" amendments only: the days that were added (pre night, post night, airport arrival / departure). */
  additional?: { dayNumber: number; kind: 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure'; title: string }[];
  /**
   * "Additional booking" amendments only: false when it was made on a booking that was NOT confirmed (draft / tentative).
   * Missing (older versions) or true = it was made on a confirmed booking and took it back to Tentative.
   */
  additionalFromConfirmed?: boolean;
}

/** Thrown for any rule violation; the service turns it into a 400. */
export class RevisionValidationError extends Error {}

// ── Stable comparison ───────────────────────────────────────────────────────

/**
 * Keys that are UI bookkeeping, not booking content — never count as a change.
 * `_stayFinalized` is the "Finalize Booking" marker of a Pre / Post night (see stay-finalize.util.ts): finalizing a night
 * is not a change to the booking, so it must not show up as one in a revision / amendment.
 */
const IGNORED_KEYS = new Set(['_uid', '_stayFinalized']);

function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => !IGNORED_KEYS.has(k) && value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export function daysEqual(a: any, b: any): boolean {
  return stableStringify(a) === stableStringify(b);
}

// ── Input parsing ───────────────────────────────────────────────────────────

/** Unique, ascending, positive integers. Throws if anything else is passed. */
export function parseDayNumbers(input: unknown): number[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new RevisionValidationError('Select at least one day to amend');
  }
  const out = new Set<number>();
  for (const raw of input) {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) {
      throw new RevisionValidationError(`"${String(raw)}" is not a valid day number`);
    }
    out.add(n);
  }
  return Array.from(out).sort((a, b) => a - b);
}

// ── The guard: only selected days may change ────────────────────────────────

export interface ApplyDayUpdatesResult {
  /** The full day list with the updates merged in. Input arrays are never mutated. */
  days: any[];
  /** Day numbers whose content actually differs after the merge (no-op edits are dropped). */
  changedDayNumbers: number[];
}

/**
 * Merges `updates` (keyed by day number) into `currentDays`.
 *
 * Why updates are keyed by day instead of the client sending the whole list:
 * the server never has to compare "the days you say you didn't touch" against
 * what is stored. Days that are not in `updates` are simply never read from
 * the request, so a stale or re-normalised client copy can't alter them.
 *
 * Rules enforced here:
 *  - every key must be one of `allowedDayNumbers` (what the user picked in the modal)
 *  - the day must already exist (amendments never add or remove days)
 *  - the day keeps its original dayNumber
 */
export function applyDayUpdates(
  currentDays: any[],
  updates: Record<string, any> | undefined | null,
  allowedDayNumbers: number[],
): ApplyDayUpdatesResult {
  const allowed = new Set(allowedDayNumbers);
  const entries = Object.entries(updates ?? {});
  const next = currentDays.map((d) => d);
  const changed: number[] = [];

  for (const [key, value] of entries) {
    const dayNumber = Number(key);
    if (!Number.isInteger(dayNumber) || !allowed.has(dayNumber)) {
      throw new RevisionValidationError(
        `Day ${key} was not selected for this amendment, so it cannot be changed`,
      );
    }
    const idx = currentDays.findIndex((d) => Number(d?.dayNumber) === dayNumber);
    if (idx < 0) {
      throw new RevisionValidationError(
        `Day ${dayNumber} does not exist on this booking (an amendment cannot add or remove days)`,
      );
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new RevisionValidationError(`Day ${dayNumber} must be a day object`);
    }
    const merged = { ...value, dayNumber: currentDays[idx].dayNumber };
    if (!daysEqual(currentDays[idx], merged)) {
      next[idx] = merged;
      changed.push(dayNumber);
    }
  }

  return { days: next, changedDayNumbers: changed.sort((a, b) => a - b) };
}

// ── Human-readable diff ─────────────────────────────────────────────────────

const NAME_KEYS = [
  'hotelName', 'vendorName', 'supplierName', 'activityName', 'name', 'title',
  'vehicleTypeName', 'airlineName', 'guideName', 'permitName', 'label', 'refName',
];

const KEY_LABEL: Record<string, string> = {
  hotelSelections: 'Hotel',
  transportSelections: 'Transport',
  airlineSelections: 'Flight',
  guideSelections: 'Guide',
  permitSelections: 'Permit',
  activitySelections: 'Activity',
  activitySupplierSelections: 'Activity supplier',
};

function labelOf(item: any): string {
  for (const k of NAME_KEYS) {
    const v = item?.[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return 'item';
}

/** Multiset difference of two label lists (so two identical items count twice). */
function listDiff(before: string[], after: string[]): { added: string[]; removed: string[] } {
  const pool = new Map<string, number>();
  for (const b of before) pool.set(b, (pool.get(b) ?? 0) + 1);
  const added: string[] = [];
  for (const a of after) {
    const left = pool.get(a) ?? 0;
    if (left > 0) pool.set(a, left - 1);
    else added.push(a);
  }
  const removed: string[] = [];
  for (const [label, count] of pool) for (let i = 0; i < count; i++) removed.push(label);
  return { added, removed };
}

const clip = (s: unknown, n = 60) => {
  const t = String(s ?? '').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function summarizeDayChange(before: any, after: any): string[] {
  const lines: string[] = [];

  if ((before?.title ?? '') !== (after?.title ?? '')) {
    lines.push(`Title: "${clip(before?.title) || '—'}" → "${clip(after?.title) || '—'}"`);
  }
  if ((before?.notes ?? '') !== (after?.notes ?? '')) lines.push('Notes edited');

  const actDiff = listDiff(
    (before?.activities ?? []).map((a: any) => a?.title ?? 'Activity'),
    (after?.activities ?? []).map((a: any) => a?.title ?? 'Activity'),
  );
  actDiff.added.forEach((t) => lines.push(`Program item added: ${clip(t)}`));
  actDiff.removed.forEach((t) => lines.push(`Program item removed: ${clip(t)}`));

  for (const key of REVISION_DAY_SELECTION_KEYS) {
    const b = (before?.[key] ?? []) as any[];
    const a = (after?.[key] ?? []) as any[];
    const d = listDiff(b.map(labelOf), a.map(labelOf));
    d.added.forEach((l) => lines.push(`${KEY_LABEL[key]} added: ${clip(l)}`));
    d.removed.forEach((l) => lines.push(`${KEY_LABEL[key]} removed: ${clip(l)}`));
    // Items that exist before AND after (same name) but whose details differ
    // (room lines, rates, quantities…).
    const canonByLabel = (items: any[]) => {
      const m = new Map<string, string[]>();
      for (const it of items) {
        const l = labelOf(it);
        m.set(l, [...(m.get(l) ?? []), stableStringify(it)].sort());
      }
      return m;
    };
    const bm = canonByLabel(b);
    const am = canonByLabel(a);
    for (const [label, afterCanon] of am) {
      const beforeCanon = bm.get(label);
      if (beforeCanon && beforeCanon.length === afterCanon.length && beforeCanon.join('|') !== afterCanon.join('|')) {
        lines.push(`${KEY_LABEL[key]} details changed: ${clip(label)}`);
      }
    }
  }

  if (lines.length === 0 && !daysEqual(before, after)) lines.push('Day details edited');
  return lines;
}

// ── Costing ─────────────────────────────────────────────────────────────────

export interface CostingLike {
  totalsByCurrency?: Record<string, number> | null;
}

export function pickTotal(
  totalsByCurrency: Record<string, number> | null | undefined,
  currency: string,
): number {
  const t = totalsByCurrency ?? {};
  return Number(t[currency] ?? Object.values(t)[0] ?? 0);
}

export function buildCostingChange(
  oldCosting: CostingLike | null | undefined,
  newCosting: CostingLike | null | undefined,
  oldTotal: number,
  newTotal: number,
  currency: string,
): RevisionCostingChange {
  return {
    changed: Number(oldTotal) !== Number(newTotal) || !daysEqual(oldCosting ?? null, newCosting ?? null),
    currency,
    oldTotal: Number(oldTotal),
    newTotal: Number(newTotal),
    oldTotalsByCurrency: { ...(oldCosting?.totalsByCurrency ?? {}) },
    newTotalsByCurrency: { ...(newCosting?.totalsByCurrency ?? {}) },
  };
}