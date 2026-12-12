'use client';

/**
 * ActivitiesStep
 * ──────────────
 * Step-2 tab shown when the user is adding/editing a service and clicks the
 * "Activities" tab in the Classification step.  No partner group is required.
 *
 * Fields per row:
 *   • name        – free-form text (required)
 *   • description – optional textarea
 *   • group       – select pulled from /inventory/activities  (required)
 *
 * The "group" value is the inventory activity's `productName`.
 * We also store `activityId` and `activityName` so the detail page can
 * display a rich label without extra lookups.
 *
 * Optional pricing (all optional, so existing activities keep working):
 *   • rate / currency    – what this activity costs for the validity period
 *   • validFrom / validUntil – the validity period the rate applies to
 * In edit mode (`allowAddValidity`) an "Add new validity pricing" form copies an
 * activity into a new validity period with a new rate, same as Airline / Transport.
 */

import { useEffect, useState } from 'react';
import { Plus, Trash2, Activity, ChevronDown, AlertTriangle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ServiceActivityRecord } from '@/lib/api/serviceApi';
import { serviceInventoryApi } from '@/lib/api/serviceApi';
import { getValidityStatus, fmtDateDisplay } from './ServiceShared';
import {
  NewValidityForm, PeriodTag,
  buildGroupedOrder, countPeriodsByGroup, countLineExpiry, insertIndexAfterGroup,
  periodTagOf, dateOnly,
  type ValidityFormGroup, type AddValidityArgs,
} from './ValidityShared';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InventoryActivity {
  id:          string;
  productName: string;
  description: string | null;
  isActive:    boolean;
}

export interface ActivitiesStepProps {
  /** Current list of activity rows */
  activities:  ServiceActivityRecord[];
  onChange:    (next: ServiceActivityRecord[]) => void;
  /** Edit mode only — shows the "Add new validity pricing" form (new dates + new rate for an existing activity). */
  allowAddValidity?: boolean;
}

type ActivityCurrency = 'USD' | 'NPR';
const currencyUnit = (c: string | null | undefined) => ((c ?? 'USD') === 'NPR' ? 'NPR' : '$');

/** One activity (inventory group + name) = one group of validity periods. Blank rows stay on their own. */
const activityGroupKey = (a: ServiceActivityRecord, idx: number) =>
  a.activityId && a.name.trim()
    ? `act:${a.activityId}|${a.name.trim().toLowerCase()}`
    : `row:${idx}`;
const activityPeriodKey = (a: ServiceActivityRecord) =>
  `${dateOnly(a.validFrom)}\u0001${dateOnly(a.validUntil)}`;

const smallInputCls =
  'w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 placeholder:text-stone-300 transition-colors';

// ── Empty row factory ─────────────────────────────────────────────────────────

function emptyRow(): ServiceActivityRecord {
  return {
    activityId:   '',
    activityName: '',
    name:         '',
    description:  null,
    group:        '',
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ActivitiesStep({ activities, onChange, allowAddValidity = false }: ActivitiesStepProps) {
  const [inventoryActivities, setInventoryActivities] = useState<InventoryActivity[]>([]);
  const [loading, setLoading]                         = useState(true);

  // Ensure at least one blank row on mount
  useEffect(() => {
    if (activities.length === 0) onChange([emptyRow()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch inventory activities once
  useEffect(() => {
    setLoading(true);
    serviceInventoryApi
      .getActivities()
      .then(data => setInventoryActivities((data as InventoryActivity[]).filter(a => a.isActive !== false)))
      .finally(() => setLoading(false));
  }, []);

  // ── Row helpers ─────────────────────────────────────────────────────────────

  const updateRow = (idx: number, patch: Partial<ServiceActivityRecord>) => {
    const next = activities.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onChange(next);
  };

  const addRow = () => onChange([...activities, emptyRow()]);

  const removeRow = (idx: number) => {
    const next = activities.filter((_, i) => i !== idx);
    onChange(next.length ? next : [emptyRow()]);
  };

  const handleGroupSelect = (idx: number, activityId: string) => {
    const inv = inventoryActivities.find(a => a.id === activityId);
    if (!inv) return;
    updateRow(idx, {
      activityId:   inv.id,
      activityName: inv.productName,
      group:        inv.productName,
    });
  };

  // ── Validity / pricing summary helpers ──────────────────────────────────────

  // Rows are plain objects without ids, so group by position-independent keys. Rows that are
  // not filled in yet (no group / name) are keyed by their own index so they never merge.
  const keyedRows = activities.map((a, i) => ({ a, i, key: activityGroupKey(a, i) }));

  const { expiredCount, expiringSoonCount } = countLineExpiry(
    activities.map((a, i) => ({ validUntil: a.validUntil, key: activityGroupKey(a, i) })),
    r => r.key,
  );

  // Pricing summary: only activities that actually have a rate. Newest validity first inside each
  // activity; an activity with several periods gets a Current / Upcoming / Previous tag.
  const priced = keyedRows.filter(r => (r.a.rate ?? 0) > 0 && r.a.name.trim());
  const summaryOrder  = buildGroupedOrder(priced.map(r => ({ ...r.a, key: r.key })), r => r.key);
  const periodCounts  = countPeriodsByGroup(keyedRows.map(r => ({ ...r.a, key: r.key })), r => r.key);

  // ── Add new validity (edit mode) ───────────────────────────────────────────
  const validityGroups: ValidityFormGroup[] = (() => {
    const byActivity = new Map<string, { a: ServiceActivityRecord; i: number }[]>();
    for (const r of keyedRows) {
      if (!r.a.activityId || !r.a.name.trim()) continue;
      const list = byActivity.get(r.key);
      if (list) list.push({ a: r.a, i: r.i }); else byActivity.set(r.key, [{ a: r.a, i: r.i }]);
    }
    const out: ValidityFormGroup[] = [];
    byActivity.forEach((rows, key) => {
      const byPeriod = new Map<string, { a: ServiceActivityRecord; i: number }[]>();
      for (const r of rows) {
        const pk = activityPeriodKey(r.a);
        const list = byPeriod.get(pk);
        if (list) list.push(r); else byPeriod.set(pk, [r]);
      }
      const periods = Array.from(byPeriod.entries()).map(([pk, prs]) => ({
        key:        pk,
        validFrom:  prs[0].a.validFrom  ?? null,
        validUntil: prs[0].a.validUntil ?? null,
        lines: prs.map(r => ({
          key:   String(r.i),
          label: `Rate (${r.a.currency ?? 'USD'})`,
          rate:  r.a.rate ?? 0,
          unit:  currencyUnit(r.a.currency),
        })),
      }));
      periods.sort((x, y) =>
        dateOnly(y.validFrom).localeCompare(dateOnly(x.validFrom))
        || dateOnly(y.validUntil).localeCompare(dateOnly(x.validUntil)));
      out.push({ key, label: rows[0].a.name, periods });
    });
    return out;
  })();

  /** Copy the chosen period of an activity into a new period with the new dates + new rate. */
  const addValidity = ({ groupKey, periodKey, validFrom, validUntil, rates }: AddValidityArgs): string | null => {
    const source = keyedRows.filter(r =>
      r.key === groupKey && r.a.activityId && r.a.name.trim() && activityPeriodKey(r.a) === periodKey);
    if (!source.length) return 'The activity you are copying from no longer exists.';

    const copies: ServiceActivityRecord[] = source
      .filter(r => rates[String(r.i)] != null)
      .map(r => ({
        ...r.a,
        rate:       rates[String(r.i)],
        currency:   r.a.currency ?? 'USD',
        validFrom,
        validUntil,
      }));
    if (!copies.length) return 'Enter the rate for the new validity period.';

    // Insert right after the activity's last row so nothing else shifts position.
    const next = [...activities];
    next.splice(insertIndexAfterGroup(keyedRows, r => r.key, groupKey), 0, ...copies);
    onChange(next);
    return null;
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0">
          <Activity className="w-4 h-4 text-violet-600" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Activities</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add activities included in this service. Select a group from inventory, then give each a name and optional description.
          </p>
        </div>
      </div>

      {/* Expiry alerts */}
      {expiredCount > 0 && (
        <div className="flex items-center gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
          <span>
            <span className="font-semibold">{expiredCount} activit{expiredCount !== 1 ? 'ies' : 'y'}</span>
            {' '}with expired validity dates. Please review and update.
          </span>
        </div>
      )}
      {expiringSoonCount > 0 && (
        <div className="flex items-center gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
          <Clock className="w-4 h-4 shrink-0 text-amber-500" />
          <span>
            <span className="font-semibold">{expiringSoonCount} activit{expiringSoonCount !== 1 ? 'ies' : 'y'}</span>
            {' '}expiring within 14 days.
          </span>
        </div>
      )}

      {/* Rows */}
      <div className="space-y-4">
        {activities.map((row, idx) => (
          <div
            key={idx}
            className="relative border border-stone-200 rounded-xl bg-white p-4 space-y-3 shadow-sm"
          >
            {/* Row number badge */}
            <div className="flex items-center justify-between mb-1">
              <span className="flex items-center gap-2">
                <span className="text-[10px] font-semibold text-stone-400 uppercase tracking-wider">
                  Activity {idx + 1}
                </span>
                {(periodCounts.get(activityGroupKey(row, idx)) ?? 0) > 1 && (row.validFrom || row.validUntil) && (
                  <PeriodTag tag={periodTagOf(row)} />
                )}
                {getValidityStatus(row.validUntil) === 'expired' && (
                  <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                    <AlertTriangle className="w-2.5 h-2.5" />Expired
                  </span>
                )}
                {getValidityStatus(row.validUntil) === 'expiring-soon' && (
                  <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                    <Clock className="w-2.5 h-2.5" />Expiring soon
                  </span>
                )}
              </span>
              {activities.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                  title="Remove activity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Group select (pulls from inventory) */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Group <span className="text-red-500">*</span>
              </label>
              {loading ? (
                <div className="h-9 bg-stone-100 rounded-lg animate-pulse" />
              ) : (
                <div className="relative">
                  <select
                    value={row.activityId}
                    onChange={e => handleGroupSelect(idx, e.target.value)}
                    className={cn(
                      'w-full appearance-none pl-3 pr-8 py-2 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-colors',
                      row.activityId ? 'border-stone-300 text-stone-900' : 'border-stone-200 text-stone-400',
                    )}
                  >
                    <option value="">Select group…</option>
                    {inventoryActivities.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.productName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none" />
                </div>
              )}
              {inventoryActivities.length === 0 && !loading && (
                <p className="text-[11px] text-amber-600 mt-1">
                  No activities found in inventory. Add them under Settings → Inventory → Activities.
                </p>
              )}
            </div>

            {/* Name */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={row.name}
                onChange={e => updateRow(idx, { name: e.target.value })}
                placeholder="e.g. Full-day Everest Base Camp trek"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 placeholder:text-stone-300 transition-colors"
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Description <span className="text-stone-400 font-normal">(optional)</span>
              </label>
              <textarea
                value={row.description ?? ''}
                onChange={e => updateRow(idx, { description: e.target.value || null })}
                placeholder="Additional details about this activity…"
                rows={2}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 placeholder:text-stone-300 resize-none transition-colors"
              />
            </div>

            {/* Rate + validity (all optional) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Rate <span className="text-stone-400 font-normal">(optional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={row.rate ? row.rate : ''}
                  onChange={e => {
                    const n = parseFloat(e.target.value);
                    updateRow(idx, {
                      rate:     e.target.value === '' || isNaN(n) ? null : n,
                      currency: row.currency ?? 'USD',
                    });
                  }}
                  placeholder="0"
                  className={cn(smallInputCls, 'tabular-nums')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">Currency</label>
                <select
                  value={row.currency ?? 'USD'}
                  onChange={e => updateRow(idx, { currency: e.target.value as ActivityCurrency })}
                  className={cn(smallInputCls, 'cursor-pointer')}
                >
                  <option value="USD">USD</option>
                  <option value="NPR">NPR</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">Valid from</label>
                <input
                  type="date"
                  value={dateOnly(row.validFrom)}
                  onChange={e => updateRow(idx, { validFrom: e.target.value || null })}
                  className={cn(smallInputCls, 'text-stone-600')}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">Valid until</label>
                <input
                  type="date"
                  value={dateOnly(row.validUntil)}
                  onChange={e => updateRow(idx, { validUntil: e.target.value || null })}
                  className={cn(smallInputCls, 'text-stone-600')}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add row button */}
      <button
        type="button"
        onClick={addRow}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-violet-300 text-violet-600 text-sm font-medium hover:bg-violet-50 hover:border-violet-400 transition-colors w-full justify-center"
      >
        <Plus className="w-4 h-4" />
        Add another activity
      </button>

      {/* Add new validity (edit mode) */}
      {allowAddValidity && (
        <NewValidityForm
          title="Add new validity pricing"
          subtitle="Pick an existing activity, review its current rate, then enter the rate for a new validity period. The activity (group, name, description and currency) is copied into a new row and shown newest-first in the pricing summary."
          groupLabel="Activity"
          groups={validityGroups}
          onAdd={addValidity}
        />
      )}

      {/* Pricing summary */}
      {priced.length > 0 && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Pricing summary</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="border-b border-stone-100 bg-white">
                  <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Activity</th>
                  <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Group</th>
                  <th className="text-left  px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
                  <th className="text-right px-4 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Rate</th>
                </tr>
              </thead>
              <tbody>
                {summaryOrder.map((pi, n) => {
                  const { a, key } = priced[pi];
                  const vs      = getValidityStatus(a.validUntil);
                  const expired = vs === 'expired';
                  const soon    = vs === 'expiring-soon';
                  const tag     = (periodCounts.get(key) ?? 0) > 1 ? periodTagOf(a) : null;
                  return (
                    <tr
                      key={`${key}-${activityPeriodKey(a)}-${pi}`}
                      className={cn(
                        'border-b border-stone-50 last:border-0',
                        expired ? 'bg-red-50/50' : soon ? 'bg-amber-50/40' : n % 2 ? 'bg-stone-50/40' : 'bg-white',
                      )}
                    >
                      <td className="px-4 py-3 text-sm font-medium text-stone-800">{a.name}</td>
                      <td className="px-4 py-3 text-xs text-stone-500">{a.group || a.activityName || '—'}</td>
                      <td className="px-4 py-3">
                        {a.validFrom || a.validUntil ? (
                          <div className="flex flex-col gap-0.5">
                            <span className={cn(
                              'text-[11px] font-mono',
                              expired ? 'text-red-400' : soon ? 'text-amber-500' : 'text-stone-400',
                            )}>
                              {a.validFrom ? fmtDateDisplay(a.validFrom) : '?'} → {a.validUntil ? fmtDateDisplay(a.validUntil) : '?'}
                            </span>
                            {expired && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-red-500 uppercase">
                                <AlertTriangle className="w-2.5 h-2.5" />Expired
                              </span>
                            )}
                            {soon && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-600 uppercase">
                                <Clock className="w-2.5 h-2.5" />Expiring soon
                              </span>
                            )}
                            {tag && <div><PeriodTag tag={tag} /></div>}
                          </div>
                        ) : (
                          <span className="text-stone-300 text-[11px]">No dates set</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={cn(
                          'text-xs font-semibold tabular-nums rounded-md px-2 py-0.5 border',
                          expired
                            ? 'bg-red-50 text-red-400 border-red-200 line-through'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                        )}>
                          {(a.currency ?? 'USD') === 'NPR' ? 'NPR ' : '$'}{Number(a.rate).toLocaleString()}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}