'use client';

/**
 * ValidityShared
 * ──────────────
 * Shared "validity period" helpers + the "Add new validity" form used by the
 * Guide / Staff, Permit and Activities steps (edit mode).
 *
 * It mirrors what Airline ("New validity" on a sector card) and Transport
 * ("Add New Validity Pricing") already do:
 *   • pick an existing item, review its current rate
 *   • choose the new valid-from / valid-until dates
 *   • type the rate for the new period
 *   • the item is copied into a new row for that period and shown newest-first,
 *     tagged Current / Upcoming / Previous when it has more than one period.
 */

import { useMemo, useState } from 'react';
import { CopyPlus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getValidityStatus, type ValidityStatus } from './ServiceShared';

// ── Date helpers ──────────────────────────────────────────────────────────────

/** <input type="date"> only takes YYYY-MM-DD; saved rows may carry a full ISO timestamp. */
export const dateOnly = (d: string | null | undefined): string => (d ? String(d).slice(0, 10) : '');

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface ValidityDated {
  validFrom?:  string | null;
  validUntil?: string | null;
}

const periodKeyOf = (r: ValidityDated) => `${dateOnly(r.validFrom)}\u0001${dateOnly(r.validUntil)}`;

// ── Period tag (same look as the Transport pricing tab) ───────────────────────

export type PeriodTagValue = 'current' | 'upcoming' | 'previous';

export function periodTagOf(r: ValidityDated): PeriodTagValue {
  const t = todayISO();
  const from  = dateOnly(r.validFrom);
  const until = dateOnly(r.validUntil);
  if (from  && from  > t) return 'upcoming';
  if (until && until < t) return 'previous';
  return 'current';
}

export function PeriodTag({ tag }: { tag: PeriodTagValue }) {
  const cls = tag === 'current'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : tag === 'upcoming'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-stone-100 text-stone-500 border-stone-200';
  return (
    <span className={cn('inline-block text-[9px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-wide', cls)}>
      {tag}
    </span>
  );
}

// ── Grouping / ordering ───────────────────────────────────────────────────────

/**
 * Display order only (the stored order is never touched): groups stay in the order they first
 * appear; inside a group the newest validity (latest valid-from) comes first. Rows of the same
 * period keep their stored order. Returns indexes into `rows`.
 */
export function buildGroupedOrder<T extends ValidityDated>(
  rows: T[],
  groupKeyOf: (r: T) => string,
): number[] {
  const groups = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const k = groupKeyOf(r);
    const arr = groups.get(k);
    if (arr) arr.push(i); else groups.set(k, [i]);
  });
  const out: number[] = [];
  groups.forEach(idxs => {
    idxs.sort((a, b) => {
      const fa = dateOnly(rows[a].validFrom);
      const fb = dateOnly(rows[b].validFrom);
      if (fa !== fb) return fb.localeCompare(fa);
      const ua = dateOnly(rows[a].validUntil);
      const ub = dateOnly(rows[b].validUntil);
      if (ua !== ub) return ub.localeCompare(ua);
      return a - b;
    });
    out.push(...idxs);
  });
  return out;
}

/** group key → number of distinct validity periods in that group. */
export function countPeriodsByGroup<T extends ValidityDated>(
  rows: T[],
  groupKeyOf: (r: T) => string,
): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = groupKeyOf(r);
    const s = sets.get(k) ?? new Set<string>();
    s.add(periodKeyOf(r));
    sets.set(k, s);
  }
  const out = new Map<string, number>();
  sets.forEach((s, k) => out.set(k, s.size));
  return out;
}

/**
 * Expiry counts per "line" (e.g. one role, one permit). A line with several validity periods is
 * only flagged when none of its periods is still usable — an expired older period is fine.
 * Same rule the Transport pricing tab uses.
 */
export function countLineExpiry<T extends ValidityDated>(
  rows: T[],
  lineKeyOf: (r: T) => string,
): { expiredCount: number; expiringSoonCount: number } {
  const byLine = new Map<string, ValidityStatus[]>();
  for (const r of rows) {
    const k = lineKeyOf(r);
    const st = getValidityStatus(r.validUntil);
    const list = byLine.get(k);
    if (list) list.push(st); else byLine.set(k, [st]);
  }
  let expiredCount = 0;
  let expiringSoonCount = 0;
  byLine.forEach(list => {
    if (list.every(st => st === 'expired')) expiredCount++;
    else if (!list.some(st => st === 'valid' || st === 'no-date') && list.includes('expiring-soon')) expiringSoonCount++;
  });
  return { expiredCount, expiringSoonCount };
}

/**
 * Index at which new rows for `groupKey` should be inserted: right after the last existing member
 * of the group, so nothing else shifts position (and `rows[0]` consumers elsewhere are unaffected).
 */
export function insertIndexAfterGroup<T>(
  rows: T[],
  groupKeyOf: (r: T) => string,
  groupKey: string,
): number {
  let last = -1;
  rows.forEach((r, i) => { if (groupKeyOf(r) === groupKey) last = i; });
  return last === -1 ? rows.length : last + 1;
}

// ── Generic "Add new validity" form ───────────────────────────────────────────

export interface ValidityFormLine {
  key:   string;
  /** e.g. "5 pax" — shown next to the rate input. */
  label: string;
  /** Current rate of this line in the source period (pre-fills the input). */
  rate:  number;
  /** Currency / unit prefix shown in the input, e.g. "NPR", "$". */
  unit?: string;
}

export interface ValidityFormPeriod {
  key:        string;
  validFrom:  string | null;
  validUntil: string | null;
  lines:      ValidityFormLine[];
}

export interface ValidityFormGroup {
  key:     string;
  label:   string;
  /** Newest validity first. */
  periods: ValidityFormPeriod[];
}

export interface AddValidityArgs {
  groupKey:   string;
  periodKey:  string;
  validFrom:  string;
  validUntil: string;
  /** line key → new rate. Lines left blank are not included. */
  rates:      Record<string, number>;
}

const inputCls = cn(
  'w-full h-9 text-sm text-stone-800 bg-white border border-stone-200 rounded-lg px-3 transition-colors',
  'placeholder:text-stone-300 hover:border-stone-300 focus:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-100',
);
const labelCls = 'block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5';

function fmtPeriod(p: { validFrom: string | null; validUntil: string | null }): string {
  const f = dateOnly(p.validFrom);
  const u = dateOnly(p.validUntil);
  return f || u ? `${f || '?'} → ${u || '?'}` : 'No validity dates';
}

export function NewValidityForm({
  title = 'Add new validity pricing',
  subtitle,
  groupLabel,
  groups,
  onAdd,
}: {
  title?:      string;
  subtitle:    string;
  /** What the picker chooses, e.g. "Role", "Permit", "Activity". */
  groupLabel:  string;
  groups:      ValidityFormGroup[];
  /** Return an error message to show, or null when the new period was added. */
  onAdd:       (args: AddValidityArgs) => string | null;
}) {
  const [groupKey,  setGroupKey]  = useState('');
  const [periodKey, setPeriodKey] = useState('');
  const [rates,     setRates]     = useState<Record<string, string>>({});
  const [from,      setFrom]      = useState('');
  const [until,     setUntil]     = useState('');
  const [error,     setError]     = useState<string | null>(null);
  const [done,      setDone]      = useState<string | null>(null);

  const group  = useMemo(() => groups.find(g => g.key === groupKey) ?? null, [groups, groupKey]);
  const period = useMemo(() => group?.periods.find(p => p.key === periodKey) ?? null, [group, periodKey]);

  const loadPeriod = (p: ValidityFormPeriod | undefined) => {
    setPeriodKey(p?.key ?? '');
    const next: Record<string, string> = {};
    p?.lines.forEach(l => { next[l.key] = l.rate ? String(l.rate) : ''; });
    setRates(next);
    setError(null);
    setDone(null);
  };

  const pickGroup = (key: string) => {
    setGroupKey(key);
    setFrom(''); setUntil('');
    const g = groups.find(x => x.key === key);
    loadPeriod(g?.periods[0]);          // newest period first
  };

  const pickPeriod = (key: string) => {
    loadPeriod(group?.periods.find(p => p.key === key));
  };

  const submit = () => {
    setDone(null);
    if (!group || !period)  { setError(`Choose a ${groupLabel.toLowerCase()} first.`); return; }
    if (!from || !until)    { setError('Enter both the new valid from and valid until dates.'); return; }
    if (until < from)       { setError('Valid until must be on or after valid from.'); return; }
    if (group.periods.some(p => dateOnly(p.validFrom) === from && dateOnly(p.validUntil) === until)) {
      setError(`This ${groupLabel.toLowerCase()} already has a validity period with exactly these dates.`);
      return;
    }

    const parsed: Record<string, number> = {};
    for (const line of period.lines) {
      const raw = (rates[line.key] ?? '').trim();
      if (raw === '') continue;
      const n = parseFloat(raw);
      if (!(n > 0)) { setError('Rates must be greater than 0.'); return; }
      parsed[line.key] = n;
    }
    if (Object.keys(parsed).length === 0) { setError('Enter the rate for the new validity period.'); return; }

    const err = onAdd({
      groupKey:   group.key,
      periodKey:  period.key,
      validFrom:  from,
      validUntil: until,
      rates:      parsed,
    });
    if (err) { setError(err); return; }

    setError(null);
    setDone(`Added ${group.label} for ${from} → ${until}.`);
    setFrom(''); setUntil('');
  };

  if (groups.length === 0) return null;

  return (
    <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-stone-100 bg-stone-50/60">
        <div className="flex items-center gap-2">
          <CopyPlus className="w-4 h-4 text-stone-500" />
          <span className="text-xs font-semibold text-stone-700 uppercase tracking-wider">{title}</span>
        </div>
        <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">{subtitle}</p>
      </div>

      <div className="p-4 space-y-3">
        <div className={cn('grid gap-3', (group?.periods.length ?? 0) > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          <div>
            <label className={labelCls}>{groupLabel}</label>
            <select value={groupKey} onChange={e => pickGroup(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
              <option value="">Select {groupLabel.toLowerCase()}…</option>
              {groups.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
            </select>
          </div>

          {group && group.periods.length > 1 && (
            <div>
              <label className={labelCls}>Copy rates from</label>
              <select value={periodKey} onChange={e => pickPeriod(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
                {group.periods.map(p => <option key={p.key} value={p.key}>{fmtPeriod(p)}</option>)}
              </select>
            </div>
          )}
        </div>

        {group && period && (
          <>
            {/* Rates — pre-filled from the source period, edit to set the new rate */}
            <div className={cn('grid gap-3', period.lines.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
              {period.lines.map(line => (
                <div key={line.key}>
                  <label className={labelCls}>
                    New rate{period.lines.length > 1 || line.label ? ` · ${line.label}` : ''}
                  </label>
                  <div className="relative">
                    {line.unit && (
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none select-none">
                        {line.unit}
                      </span>
                    )}
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={rates[line.key] ?? ''}
                      placeholder="0"
                      onChange={e => { setRates(r => ({ ...r, [line.key]: e.target.value })); setError(null); }}
                      className={cn(inputCls, 'tabular-nums', line.unit ? (line.unit.length > 1 ? 'pl-12' : 'pl-7') : '')}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* New validity dates */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>New valid from</label>
                <input type="date" value={from} onChange={e => { setFrom(e.target.value); setError(null); }} className={cn(inputCls, 'text-stone-600')} />
              </div>
              <div>
                <label className={labelCls}>New valid until</label>
                <input type="date" value={until} onChange={e => { setUntil(e.target.value); setError(null); }} className={cn(inputCls, 'text-stone-600')} />
              </div>
            </div>

            {error && <p className="text-[11px] text-red-600 font-medium">{error}</p>}
            {done && !error && <p className="text-[11px] text-emerald-600 font-medium">{done}</p>}

            <button
              type="button"
              onClick={submit}
              className="w-full flex items-center justify-center gap-2 bg-stone-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-stone-700 transition-colors"
            >
              <Plus className="w-4 h-4" /> Add new validity
            </button>
          </>
        )}
      </div>
    </div>
  );
}