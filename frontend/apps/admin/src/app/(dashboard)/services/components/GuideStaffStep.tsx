'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Users, AlertTriangle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  calcGuideRate, uid,
  getGuideRowValidityStatus, fmtDateDisplay,
  type ValidityStatus,
} from './ServiceShared';
import { apiClient } from '@/lib/api/client';
import {
  NewValidityForm, PeriodTag,
  buildGroupedOrder, countPeriodsByGroup, countLineExpiry, insertIndexAfterGroup,
  periodTagOf, dateOnly,
  type ValidityFormGroup, type AddValidityArgs,
} from './ValidityShared';

interface SelectOption { id: string; name: string; }

export interface SimpleGuideRow {
  id:            string;
  roleId:        string;
  roleName:      string;
  paymentPerDay: number;
  validFrom?:    string | null;
  validUntil?:   string | null;
  pax?:          number | null;
}

function emptyRow(): SimpleGuideRow {
  return { id: uid(), roleId: '', roleName: '', paymentPerDay: 0, validFrom: null, validUntil: null, pax: null };
}

/** One role = one group of validity periods. Rows without a role stay on their own. */
const roleGroupKey = (r: SimpleGuideRow) => (r.roleId ? `role:${r.roleId}` : `row:${r.id}`);
/** One "line" = a role at a given pax count (each pax tier has its own rate per period). */
const roleLineKey  = (r: SimpleGuideRow) => `${roleGroupKey(r)}|${r.pax ?? ''}`;
const rowPeriodKey = (r: SimpleGuideRow) => `${dateOnly(r.validFrom)}\u0001${dateOnly(r.validUntil)}`;

// ── Pricing table ─────────────────────────────────────────────────────────────

function PricingTable({
  rows, markupPercentage, usdRate, vatPercentage,
}: {
  rows:             SimpleGuideRow[];
  markupPercentage: number;
  usdRate:          number | null;
  vatPercentage:    number;
}) {
  const valid = rows.filter(r => r.roleId && r.paymentPerDay > 0);
  if (!valid.length) return null;

  // Newest validity first inside each role; a role with several periods gets a Current /
  // Upcoming / Previous tag. Display order only — the stored rows are never reordered.
  const order        = buildGroupedOrder(valid, roleGroupKey);
  const periodCounts = countPeriodsByGroup(valid, roleGroupKey);

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Pricing summary</span>
        {usdRate && (
          <span className="ml-auto text-[10px] text-stone-400 font-mono">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[600px]">
          <thead>
            <tr className="border-b border-stone-100 bg-white">
              <th className="text-left   px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Role</th>
              <th className="text-center  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Pax</th>
              <th className="text-left   px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
              <th className="text-right  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Base / day</th>
              <th className="text-right  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">With markup</th>
              <th className="text-right  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-sky-600 uppercase">VAT ({vatPercentage}%)</th>
              <th className="text-right  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Total USD</th>
            </tr>
          </thead>
          <tbody>
            {order.map((rowIdx, idx) => {
              const row = valid[rowIdx];
              const { baseRateWithMarkup, vatAmount, totalUsd } = calcGuideRate({
                paymentPerDay:    row.paymentPerDay,
                numberOfDays:     1,
                markupPercentage,
                usdRate:          usdRate ?? 0,
                vatPercentage,
              });
              const vs = getGuideRowValidityStatus(row.validUntil);
              const tag = (periodCounts.get(roleGroupKey(row)) ?? 0) > 1 ? periodTagOf(row) : null;
              return (
                <tr
                  key={row.id}
                  className={cn(
                    'border-b border-stone-50 last:border-0',
                    vs === 'expired'       ? 'bg-red-50/50'    :
                    vs === 'expiring-soon' ? 'bg-amber-50/40'  :
                    idx % 2               ? 'bg-stone-50/40'   : 'bg-white',
                  )}
                >
                  <td className="px-4 py-3 text-sm font-medium text-stone-800">
                    {row.roleName || <span className="text-stone-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {row.pax ? (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-stone-100 text-xs font-semibold text-stone-700 border border-stone-200">
                        {row.pax}
                      </span>
                    ) : (
                      <span className="text-stone-300 text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-stone-400">
                    <ValidityCell vs={vs} validFrom={row.validFrom} validUntil={row.validUntil} tag={tag} />
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-stone-500 tabular-nums font-mono">
                    NPR {row.paymentPerDay.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={cn(
                      'text-xs font-semibold rounded-md px-2 py-0.5 tabular-nums border',
                      vs === 'expired'
                        ? 'bg-red-50 text-red-400 border-red-200 line-through'
                        : 'bg-amber-50 text-amber-700 border-amber-200',
                    )}>
                      NPR {Math.round(baseRateWithMarkup).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-sky-600 tabular-nums font-mono">
                    + NPR {Math.round(vatAmount).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {usdRate ? (
                      <span className={cn(
                        'text-xs font-semibold tabular-nums rounded-md px-2 py-0.5 border',
                        vs === 'expired'
                          ? 'bg-red-50 text-red-400 border-red-200 line-through'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                      )}>
                        ${totalUsd.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-stone-300 text-xs">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Small validity display ────────────────────────────────────────────────────

function ValidityCell({ vs, validFrom, validUntil, tag }: {
  vs:         ValidityStatus;
  validFrom:  string | null | undefined;
  validUntil: string | null | undefined;
  /** Only set when the role has more than one validity period. */
  tag?:       'current' | 'upcoming' | 'previous' | null;
}) {
  if (!validFrom && !validUntil) {
    return <span className="text-stone-300 text-[11px]">No dates set</span>;
  }
  return (
    <div className="flex flex-col gap-0.5">
      <span className={cn(
        'text-[11px] font-mono',
        vs === 'expired' ? 'text-red-400' : vs === 'expiring-soon' ? 'text-amber-500' : 'text-stone-400',
      )}>
        {validFrom ? fmtDateDisplay(validFrom) : '?'} → {validUntil ? fmtDateDisplay(validUntil) : '?'}
      </span>
      {vs === 'expired' && (
        <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-red-500 uppercase">
          <AlertTriangle className="w-2.5 h-2.5" />Expired
        </span>
      )}
      {vs === 'expiring-soon' && (
        <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-600 uppercase">
          <Clock className="w-2.5 h-2.5" />Expiring soon
        </span>
      )}
      {tag && <div><PeriodTag tag={tag} /></div>}
    </div>
  );
}

// ── Row editor ────────────────────────────────────────────────────────────────

function GuideRow({
  row, onChange, onChangeBatch, onRemove, guideRoles,
}: {
  row:           SimpleGuideRow;
  onChange:      (id: string, field: keyof SimpleGuideRow, value: any) => void;
  onChangeBatch: (id: string, fields: Partial<SimpleGuideRow>) => void;
  onRemove:      (id: string) => void;
  guideRoles:    SelectOption[];
}) {
  const vs = getGuideRowValidityStatus(row.validUntil);

  const inputCls = cn(
    'w-full h-9 text-sm text-stone-800 bg-white border border-stone-200',
    'rounded-lg px-3 transition-colors placeholder:text-stone-300',
    'hover:border-stone-300 focus:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-100',
  );

  const dateCls = cn(inputCls, 'text-stone-600');

  return (
    <div className={cn(
      'border rounded-xl bg-white overflow-hidden',
      vs === 'expired'       ? 'border-red-300'    :
      vs === 'expiring-soon' ? 'border-amber-300'  : 'border-stone-200',
    )}>
      {/* Row header */}
      <div className={cn(
        'flex items-center justify-between px-4 py-3 border-b',
        vs === 'expired'       ? 'bg-red-50/60 border-red-100'    :
        vs === 'expiring-soon' ? 'bg-amber-50/60 border-amber-100' : 'bg-stone-50/60 border-stone-100',
      )}>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold text-stone-400 uppercase tracking-widest">
            Staff rate
          </span>
          {vs === 'expired' && (
            <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
              <AlertTriangle className="w-2.5 h-2.5" />Expired
            </span>
          )}
          {vs === 'expiring-soon' && (
            <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
              <Clock className="w-2.5 h-2.5" />Expiring soon
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRemove(row.id)}
          className="w-6 h-6 rounded-md flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 grid grid-cols-3 gap-3">
        {/* Role */}
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Role <span className="text-red-400 normal-case font-normal">*</span>
          </label>
          <div className="relative">
            <select
              value={row.roleId}
              onChange={e => {
                const opt = guideRoles.find(r => r.id === e.target.value);
                onChangeBatch(row.id, { roleId: e.target.value, roleName: opt?.name ?? '' });
              }}
              className={cn(inputCls, 'appearance-none pr-8 cursor-pointer')}
            >
              <option value="">Select role…</option>
              {guideRoles.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
              <svg className="w-3.5 h-3.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
        </div>

        {/* Pax */}
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            No. of People (Pax)
          </label>
          <input
            type="number"
            min={1}
            value={row.pax === null || row.pax === undefined ? '' : row.pax}
            onChange={e => onChange(row.id, 'pax', e.target.value === '' ? null : +e.target.value)}
            placeholder="e.g. 10"
            className={cn(inputCls, 'tabular-nums')}
          />
        </div>

        {/* Payment / day */}
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Payment / day (NPR) <span className="text-red-400 normal-case font-normal">*</span>
          </label>
          <input
            type="number"
            min={0}
            value={row.paymentPerDay === 0 ? '' : row.paymentPerDay}
            onChange={e => onChange(row.id, 'paymentPerDay', e.target.value === '' ? 0 : +e.target.value)}
            placeholder="e.g. 3500"
            className={cn(inputCls, 'tabular-nums')}
          />
        </div>

        {/* Valid from */}
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
            Valid from
          </label>
          <input
            type="date"
            value={row.validFrom ?? ''}
            onChange={e => onChange(row.id, 'validFrom', e.target.value || null)}
            className={dateCls}
          />
        </div>

        {/* Valid until */}
        <div>
          <label className={cn(
            'block text-[10px] font-semibold uppercase tracking-widest mb-1.5',
            vs === 'expired' ? 'text-red-500' : vs === 'expiring-soon' ? 'text-amber-500' : 'text-stone-400',
          )}>
            Valid until
            {vs === 'expired'       && <span className="ml-1 normal-case font-normal text-red-400">· expired</span>}
            {vs === 'expiring-soon' && <span className="ml-1 normal-case font-normal text-amber-400">· expiring soon</span>}
          </label>
          <input
            type="date"
            value={row.validUntil ?? ''}
            onChange={e => onChange(row.id, 'validUntil', e.target.value || null)}
            className={cn(
              dateCls,
              vs === 'expired'       ? 'border-red-300 bg-red-50/40 focus:border-red-400' :
              vs === 'expiring-soon' ? 'border-amber-300 bg-amber-50/40 focus:border-amber-400' : '',
            )}
          />
        </div>
      </div>
    </div>
  );
}

// ── Public types ──────────────────────────────────────────────────────────────

export interface SimpleS4GuideStaff {
  rows: SimpleGuideRow[];
  /** "Guide transport" toggle — see S4GuideStaff.isGuideTransport in ServiceShared. */
  isGuideTransport?: boolean;
}

export const EMPTY_SIMPLE_GUIDE_STAFF: SimpleS4GuideStaff = { rows: [] };

// ── Main component ────────────────────────────────────────────────────────────

export function GuideStaffStep({
  data, onChange, markupPercentage, usdRate, vatPercentage = 0, allowAddValidity = false,
}: {
  data:             SimpleS4GuideStaff;
  onChange:         (next: SimpleS4GuideStaff) => void;
  markupPercentage: number;
  usdRate:          number | null;
  /** VAT % from Settings → Financial Policy. Defaults to 0 if not supplied. */
  vatPercentage?:   number;
  /** Edit mode only — shows the "Add new validity" form (new dates + new rate for an existing role). */
  allowAddValidity?: boolean;
}) {
  const [guideRoles, setGuideRoles] = useState<SelectOption[]>([]);

  useEffect(() => {
    apiClient
      .get<SelectOption[]>('/inventory/guide-roles')
      .then(r => setGuideRoles(r.data ?? []))
      .catch(() => {});
  }, []);

  const addRow    = () => onChange({ ...data, rows: [...data.rows, emptyRow()] });
  const removeRow = (id: string) => onChange({ ...data, rows: data.rows.filter(r => r.id !== id) });

  const updateRow = (id: string, field: keyof SimpleGuideRow, value: any) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, [field]: value } : r) });

  const updateRowBatch = (id: string, fields: Partial<SimpleGuideRow>) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, ...fields } : r) });

  // One count per role + pax line. A line with several validity periods is only flagged when none
  // of its periods is still usable (an expired older period is expected once a new one is added).
  const { expiredCount, expiringSoonCount } = countLineExpiry(data.rows, roleLineKey);

  // ── Add new validity (edit mode) ─────────────────────────────────────────
  // Groups = roles; periods = distinct valid-from / valid-until pairs (newest first);
  // lines = the pax tiers of that role inside the period.
  const validityGroups = useMemo<ValidityFormGroup[]>(() => {
    const byRole = new Map<string, SimpleGuideRow[]>();
    for (const r of data.rows) {
      if (!r.roleId || !(r.paymentPerDay > 0)) continue;
      const k = roleGroupKey(r);
      const list = byRole.get(k);
      if (list) list.push(r); else byRole.set(k, [r]);
    }
    const out: ValidityFormGroup[] = [];
    byRole.forEach((rows, key) => {
      const byPeriod = new Map<string, SimpleGuideRow[]>();
      for (const r of rows) {
        const pk = rowPeriodKey(r);
        const list = byPeriod.get(pk);
        if (list) list.push(r); else byPeriod.set(pk, [r]);
      }
      const periods = Array.from(byPeriod.entries()).map(([pk, prs]) => ({
        key:        pk,
        validFrom:  prs[0].validFrom  ?? null,
        validUntil: prs[0].validUntil ?? null,
        lines: prs.map(r => ({
          key:   r.id,
          label: r.pax ? `${r.pax} pax` : 'Per day',
          rate:  r.paymentPerDay,
          unit:  'NPR',
        })),
      }));
      periods.sort((a, b) =>
        dateOnly(b.validFrom).localeCompare(dateOnly(a.validFrom))
        || dateOnly(b.validUntil).localeCompare(dateOnly(a.validUntil)));
      out.push({ key, label: rows[0].roleName || 'Unnamed role', periods });
    });
    return out;
  }, [data.rows]);

  /** Copy the chosen period of a role into a new period with the new dates + new rate(s). */
  const addValidity = ({ groupKey, periodKey, validFrom, validUntil, rates }: AddValidityArgs): string | null => {
    const source = data.rows.filter(r =>
      roleGroupKey(r) === groupKey && r.roleId && r.paymentPerDay > 0 && rowPeriodKey(r) === periodKey);
    if (!source.length) return 'The rate you are copying from no longer exists.';

    const copies: SimpleGuideRow[] = source
      .filter(r => rates[r.id] != null)
      .map(r => ({ ...r, id: uid(), paymentPerDay: rates[r.id], validFrom, validUntil }));
    if (!copies.length) return 'Enter the rate for the new validity period.';

    // Insert right after the role's last row so nothing else shifts position.
    const rows = [...data.rows];
    rows.splice(insertIndexAfterGroup(data.rows, roleGroupKey, groupKey), 0, ...copies);
    onChange({ ...data, rows });
    return null;
  };

  return (
    <div className="space-y-4">

      {/* Header */}
      <div>
        <h2 className="text-sm font-semibold text-stone-900">Guide / staff pricing</h2>
        <p className="text-xs text-stone-500 mt-0.5">
          Add role-based daily rates with optional validity dates.
          {markupPercentage > 0 && (
            <span className="ml-1 text-amber-600 font-medium">{markupPercentage}% markup applied.</span>
          )}
        </p>
      </div>

      {/* Guide transport toggle */}
      <div className={cn(
        'flex items-start justify-between gap-4 px-4 py-3.5 rounded-xl border transition-colors',
        data.isGuideTransport ? 'bg-amber-50 border-amber-200' : 'bg-white border-stone-200',
      )}>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-stone-900">Guide transport</p>
          <p className="text-xs text-stone-500 mt-0.5">
            Turn on if this guide service is a guide transport. In an itinerary&apos;s pricing sheet,
            the price of a guide transport can be edited in every pax column
            (and deleted by a Super Admin).
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!data.isGuideTransport}
          aria-label="Guide transport"
          onClick={() => onChange({ ...data, isGuideTransport: !data.isGuideTransport })}
          className={cn(
            'relative shrink-0 inline-flex h-6 w-11 items-center rounded-full border border-transparent transition-colors',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300',
            data.isGuideTransport ? 'bg-amber-500' : 'bg-stone-300',
          )}
        >
          <span className={cn(
            'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
            data.isGuideTransport ? 'translate-x-5' : 'translate-x-0.5',
          )} />
        </button>
      </div>

      {/* Expiry banners */}
      {expiredCount > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <p className="text-xs text-red-700">
            <span className="font-semibold">
              {expiredCount === 1 ? '1 rate has expired' : `${expiredCount} rates have expired`}
            </span>
            {' — '}update the validity dates before saving.
          </p>
        </div>
      )}
      {expiringSoonCount > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700">
            <span className="font-semibold">
              {expiringSoonCount === 1 ? '1 rate expires' : `${expiringSoonCount} rates expire`} within 14 days
            </span>
            {' — '}consider refreshing before they lapse.
          </p>
        </div>
      )}

      {/* Markup info */}
      {markupPercentage > 0 && (
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
          <span className="text-xs text-amber-700">
            <span className="font-semibold">{markupPercentage}% markup</span> — rate with markup = payment/day × {(1 + markupPercentage / 100).toFixed(2)}
          </span>
        </div>
      )}

      {/* VAT info */}
      {vatPercentage > 0 && (
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-sky-50 border border-sky-200 rounded-lg">
          <div className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
          <span className="text-xs text-sky-700">
            <span className="font-semibold">{vatPercentage}% VAT</span> (from Settings → Financial Policy) is added on top of the marked-up rate for the selling price.
          </span>
        </div>
      )}

      {/* Rows */}
      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border border-dashed border-stone-200 rounded-xl bg-stone-50/50">
          <div className="w-10 h-10 rounded-xl border border-stone-200 bg-white flex items-center justify-center mb-3">
            <Users className="w-5 h-5 text-stone-400" />
          </div>
          <p className="text-sm font-medium text-stone-600 mb-1">No rates added</p>
          <p className="text-xs text-stone-400 mb-4 text-center max-w-xs">
            Add at least one role-based daily rate to continue.
          </p>
          <button
            type="button"
            onClick={addRow}
            className="flex items-center gap-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Add first rate
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {data.rows.map(row => (
            <GuideRow
              key={row.id}
              row={row}
              onChange={updateRow}
              onChangeBatch={updateRowBatch}
              onRemove={removeRow}
              guideRoles={guideRoles}
            />
          ))}
          <button
            type="button"
            onClick={addRow}
            className="w-full flex items-center justify-center gap-1.5 px-3.5 py-2.5 border border-dashed border-stone-300 hover:border-stone-400 hover:bg-stone-50 text-stone-500 hover:text-stone-700 text-xs font-medium rounded-xl transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Add rate
          </button>
        </div>
      )}

      {/* Add new validity (edit mode) */}
      {allowAddValidity && (
        <NewValidityForm
          title="Add new validity pricing"
          subtitle="Pick an existing role, review its current rate, then enter the rate for a new validity period. The role (and its pax tiers) is copied into new rate rows and shown newest-first in the pricing summary."
          groupLabel="Role"
          groups={validityGroups}
          onAdd={addValidity}
        />
      )}

      {/* Pricing summary */}
      <PricingTable rows={data.rows} markupPercentage={markupPercentage} usdRate={usdRate} vatPercentage={vatPercentage} />
    </div>
  );
}