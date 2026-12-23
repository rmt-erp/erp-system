/**
 * Locked columns of the budget (Qty, Days, Base rate). Only Super Admin / Admin change them freely;
 * everyone else needs an approved request, applied through BookingBudgetEditRequestService#apply.
 * TDS and TDS % are open to everyone who may edit the budget.
 */
export const LOCKED_BUDGET_FIELDS = ['quantity', 'days', 'rate'] as const;
export type LockedBudgetField = (typeof LOCKED_BUDGET_FIELDS)[number];

type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const own = (o: Obj, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** What a row typed by hand starts with (same as "add custom row" on the budget page). */
const CUSTOM_DEFAULTS: Obj = { quantity: 1, days: 1, rate: 0 };

/**
 * The budget a non-admin asked to save, with every locked value put back:
 *   • a value already saved on the booking stays as it is (also when the request leaves it out),
 *   • a new value is only kept when it copies the preliminary budget ("Start from preliminary" / "Restore"),
 *   • a new hand-typed row starts with the default figures.
 */
export function keepLockedValues(incoming: Obj, stored: Obj | null, preliminary: Obj | null): Obj {
  const storedEdits = obj(stored?.edits);
  const prelimEdits = obj(preliminary?.edits);

  const inEdits = obj(incoming.edits);
  const edits: Obj = {};
  for (const key of new Set([...Object.keys(inEdits), ...Object.keys(storedEdits)])) {
    const next: Obj = { ...obj(inEdits[key]) };
    const was = obj(storedEdits[key]);
    const prelim = obj(prelimEdits[key]);
    for (const f of LOCKED_BUDGET_FIELDS) {
      if (own(was, f)) { next[f] = was[f]; continue; }
      if (!own(next, f)) continue;
      if (!(own(prelim, f) && prelim[f] === next[f])) delete next[f];
    }
    edits[key] = next;
  }

  const byKey = (rows: Obj[]) => new Map(rows.map((r) => [r.key, r]));
  const storedCustom = byKey(list(stored?.custom));
  const prelimCustom = byKey(list(preliminary?.custom));
  const custom = list(incoming.custom).map((row) => {
    const was = storedCustom.get(row.key);
    const fixed = was ?? prelimCustom.get(row.key) ?? CUSTOM_DEFAULTS;
    const next: Obj = { ...row };
    for (const f of LOCKED_BUDGET_FIELDS) next[f] = fixed[f];
    return next;
  });

  return { ...incoming, edits, custom };
}