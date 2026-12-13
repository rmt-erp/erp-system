'use client';

import React, { useRef, useState } from 'react';
import { Plus, X, Pencil, Check, FileText, AlertCircle, Clock, Calendar, DollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  type S4Permit,
  type PermitRow,
  calcPermitTotals,
  getValidityStatus,
  fmtDateDisplay,
  uid,
} from './ServiceShared';
import {
  NewValidityForm, PeriodTag,
  buildGroupedOrder, countPeriodsByGroup, countLineExpiry, insertIndexAfterGroup,
  periodTagOf, dateOnly,
  type ValidityFormGroup, type AddValidityArgs,
} from './ValidityShared';

interface PermitStepProps {
  data:             S4Permit;
  onChange:         (data: S4Permit) => void;
  markupPercentage: number;
  usdRate:          number | null;
  /** When true, base price is already in USD — no NPR→USD conversion */
  isUsd?:           boolean;
  /** Edit mode only — shows the "Add new validity" form (new dates + new price for an existing permit). */
  allowAddValidity?: boolean;
}

/** One permit name = one group of validity periods. Unnamed rows stay on their own. */
const permitGroupKey = (r: PermitRow) =>
  r.name.trim() ? `name:${r.name.trim().toLowerCase()}` : `row:${r.id}`;
const permitPeriodKey = (r: PermitRow) => `${dateOnly(r.validFrom)}\u0001${dateOnly(r.validUntil)}`;

const EMPTY_ROW = (): Omit<PermitRow, 'id' | 'totalNpr' | 'totalUsd'> => ({
  name:             '',
  shortDescription: '',
  basePrice:        0,
  markupPercentage: 0,
  validFrom:        null,
  validUntil:       null,
});

const inputCls = cn(
  'w-full h-9 text-sm text-stone-800 bg-white border border-stone-200 rounded-lg px-3 transition-colors',
  'placeholder:text-stone-300 hover:border-stone-300 focus:border-stone-400 focus:outline-none focus:ring-2 focus:ring-stone-100',
);

const labelCls = 'block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5';

/** <input type="date"> only accepts YYYY-MM-DD. Saved rows may carry a full ISO timestamp. */
const toDateInput = (d: string | null | undefined): string | null =>
  d ? String(d).slice(0, 10) : null;

// ── Validity badge ────────────────────────────────────────────────────────────

function ValidityBadge({ validUntil }: { validUntil: string | null | undefined }) {
  const vs = getValidityStatus(validUntil);
  if (vs === 'no-date') return null;
  if (vs === 'expired') return (
    <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
      <AlertCircle className="w-2.5 h-2.5" />Expired
    </span>
  );
  if (vs === 'expiring-soon') return (
    <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
      <Clock className="w-2.5 h-2.5" />Expiring soon
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-200 text-emerald-700 uppercase">
      Valid
    </span>
  );
}

export function PermitStep({ data, onChange, markupPercentage, usdRate, isUsd = false, allowAddValidity = false }: PermitStepProps) {
  const [form, setForm] = useState<Omit<PermitRow, 'id' | 'totalNpr' | 'totalUsd'>>({
    ...EMPTY_ROW(),
    markupPercentage,
  });

  // id of the row currently loaded into the form for editing (null = add mode)
  const [editingId, setEditingId] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // Guard against a stale id (e.g. the row being edited no longer exists)
  const isEditing = editingId !== null && data.rows.some(r => r.id === editingId);

  const updateForm = (key: string, value: any) =>
    setForm(f => ({ ...f, [key]: value }));

  // Base price is always treated as USD for permits.
  // calcPermitTotals with isUsd=true: totalUsd = ceil(base * (1 + markup%)), totalNpr = 0
  // calcPermitTotals with isUsd=false: totalNpr = base + base*markup%, totalUsd = ceil(totalNpr / usdRate)
  // Either way we show the USD selling price. For isUsd=false we additionally show
  // the intermediate NPR total so the user can see the conversion step.
  const derived = calcPermitTotals({
    basePrice:        form.basePrice,
    markupPercentage: form.markupPercentage,
    usdRate:          usdRate ?? 0,
    isUsd,
  });

  const resetForm = () => {
    setForm({ ...EMPTY_ROW(), markupPercentage });
    setEditingId(null);
  };

  // Load an existing row into the form so it can be updated
  const startEdit = (row: PermitRow) => {
    setForm({
      name:             row.name,
      shortDescription: row.shortDescription ?? '',
      basePrice:        row.basePrice,
      markupPercentage: row.markupPercentage,
      validFrom:        toDateInput(row.validFrom),
      validUntil:       toDateInput(row.validUntil),
    });
    setEditingId(row.id);
    // Bring the form into view (the table can be far below it)
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
  };

  const saveRow = () => {
    if (!form.name.trim() || form.basePrice <= 0) return;
    const values = {
      ...form,
      name:             form.name.trim(),
      shortDescription: form.shortDescription.trim(),
      ...derived,
    };

    if (isEditing) {
      // Update in place — keeps the same id and the same position in the table
      onChange({
        rows: data.rows.map(r => (r.id === editingId ? { ...r, ...values } : r)),
      });
    } else {
      const newRow: PermitRow = { id: uid(), ...values };
      onChange({ rows: [...data.rows, newRow] });
    }
    resetForm();
  };

  const removeRow = (id: string) => {
    onChange({ rows: data.rows.filter(r => r.id !== id) });
    // Deleting the row that is being edited cancels the edit
    if (id === editingId) resetForm();
  };

  // Count expiry statuses for summary — one per permit. A permit with several validity periods is
  // only flagged when none of its periods is still usable (an expired older period is expected).
  const { expiredCount, expiringSoonCount } = countLineExpiry(data.rows, permitGroupKey);

  // Table display: newest validity first inside each permit (stored order is never touched);
  // a permit with several periods gets a Current / Upcoming / Previous tag.
  const order        = buildGroupedOrder(data.rows, permitGroupKey);
  const periodCounts = countPeriodsByGroup(data.rows, permitGroupKey);

  // ── Add new validity (edit mode) ─────────────────────────────────────────
  const validityGroups: ValidityFormGroup[] = (() => {
    const byPermit = new Map<string, PermitRow[]>();
    for (const r of data.rows) {
      if (!r.name.trim() || !(r.basePrice > 0)) continue;
      const k = permitGroupKey(r);
      const list = byPermit.get(k);
      if (list) list.push(r); else byPermit.set(k, [r]);
    }
    const out: ValidityFormGroup[] = [];
    byPermit.forEach((rows, key) => {
      const byPeriod = new Map<string, PermitRow[]>();
      for (const r of rows) {
        const pk = permitPeriodKey(r);
        const list = byPeriod.get(pk);
        if (list) list.push(r); else byPeriod.set(pk, [r]);
      }
      const periods = Array.from(byPeriod.entries()).map(([pk, prs]) => ({
        key:        pk,
        validFrom:  prs[0].validFrom  ?? null,
        validUntil: prs[0].validUntil ?? null,
        lines: prs.map(r => ({
          key:   r.id,
          label: `Base price (${isUsd ? 'USD' : 'NPR'})`,
          rate:  r.basePrice,
          unit:  isUsd ? '$' : 'NPR',
        })),
      }));
      periods.sort((a, b) =>
        dateOnly(b.validFrom).localeCompare(dateOnly(a.validFrom))
        || dateOnly(b.validUntil).localeCompare(dateOnly(a.validUntil)));
      out.push({ key, label: rows[0].name, periods });
    });
    return out;
  })();

  /** Copy the chosen period of a permit into a new period with the new dates + new base price. */
  const addValidity = ({ groupKey, periodKey, validFrom, validUntil, rates }: AddValidityArgs): string | null => {
    const source = data.rows.filter(r =>
      permitGroupKey(r) === groupKey && r.name.trim() && r.basePrice > 0 && permitPeriodKey(r) === periodKey);
    if (!source.length) return 'The permit you are copying from no longer exists.';

    const copies: PermitRow[] = source
      .filter(r => rates[r.id] != null)
      .map(r => ({
        ...r,
        id:        uid(),
        basePrice: rates[r.id],
        validFrom,
        validUntil,
        // Markup % (and name / description) are copied; totals are recalculated for the new price.
        ...calcPermitTotals({
          basePrice:        rates[r.id],
          markupPercentage: r.markupPercentage,
          usdRate:          usdRate ?? 0,
          isUsd,
        }),
      }));
    if (!copies.length) return 'Enter the price for the new validity period.';

    // Insert right after the permit's last row so nothing else shifts position.
    const rows = [...data.rows];
    rows.splice(insertIndexAfterGroup(data.rows, permitGroupKey, groupKey), 0, ...copies);
    onChange({ rows });
    return null;
  };

  return (
    <div className="space-y-5">

      {/* Header */}
      <div>
        <h2 className="text-sm font-semibold text-stone-900">Permit pricing</h2>
        <div className="flex items-center gap-2 mt-1">
          <p className="text-xs text-stone-500">
            {isUsd
              ? 'Base price in USD. Selling price = base × (1 + markup%).'
              : 'Base price in NPR. Selling price = (base + markup%) ÷ USD rate.'
            }
          </p>
          {isUsd && (
            <span className="inline-flex items-center gap-1 shrink-0 text-[9px] font-semibold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
              <DollarSign className="w-2.5 h-2.5" />USD group
            </span>
          )}
        </div>
      </div>

      {/* Expiry alerts */}
      {expiredCount > 0 && (
        <div className="flex items-center gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
          <span>
            <span className="font-semibold">{expiredCount} permit{expiredCount !== 1 ? 's' : ''}</span>
            {' '}with expired validity dates. Please review and update.
          </span>
        </div>
      )}
      {expiringSoonCount > 0 && (
        <div className="flex items-center gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
          <Clock className="w-4 h-4 shrink-0 text-amber-500" />
          <span>
            <span className="font-semibold">{expiringSoonCount} permit{expiringSoonCount !== 1 ? 's' : ''}</span>
            {' '}expiring within 14 days.
          </span>
        </div>
      )}

      {/* Add / edit form */}
      <div
        ref={formRef}
        className={cn(
          'bg-white border rounded-xl overflow-hidden transition-colors',
          isEditing ? 'border-amber-300 ring-2 ring-amber-100' : 'border-stone-200',
        )}
      >
        <div className={cn(
          'px-4 py-3 border-b flex items-center justify-between gap-2',
          isEditing ? 'border-amber-100 bg-amber-50/60' : 'border-stone-100 bg-stone-50/60',
        )}>
          <span className={cn(
            'text-[10px] font-semibold uppercase tracking-widest',
            isEditing ? 'text-amber-600' : 'text-stone-400',
          )}>
            {isEditing ? 'Edit permit entry' : 'Add permit entry'}
          </span>
          {isEditing && (
            <span className="text-[10px] text-amber-600">
              Editing “{data.rows.find(r => r.id === editingId)?.name}”
            </span>
          )}
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {/* Name */}
            <div className="col-span-2">
              <label className={labelCls}>
                Permit name <span className="text-red-400 normal-case font-normal">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Sagarmatha National Park Entry"
                value={form.name}
                onChange={e => updateForm('name', e.target.value)}
                className={inputCls}
              />
            </div>

            {/* Short description */}
            <div className="col-span-2">
              <label className={labelCls}>Short description</label>
              <input
                type="text"
                placeholder="e.g. Per person, valid for 7 days"
                value={form.shortDescription}
                onChange={e => updateForm('shortDescription', e.target.value)}
                className={inputCls}
              />
            </div>

            {/* Base price — USD when group is USD, otherwise NPR (converted below) */}
            <div>
              <label className={labelCls}>
                Base price ({isUsd ? 'USD' : 'NPR'}) <span className="text-red-400 normal-case font-normal">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-400">
                  {isUsd ? '$' : 'रू'}
                </span>
                <input
                  type="number"
                  min={0}
                  value={form.basePrice || ''}
                  onChange={e => updateForm('basePrice', parseFloat(e.target.value) || 0)}
                  className={cn(inputCls, 'pl-6 pr-14 tabular-nums')}
                  placeholder="0"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-stone-400">
                  {isUsd ? 'USD' : 'NPR'}
                </span>
              </div>
            </div>

            {/* Markup % */}
            <div>
              <label className={labelCls}>
                Markup % <span className="text-stone-300 normal-case font-normal">(from group)</span>
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={form.markupPercentage || ''}
                  onChange={e => updateForm('markupPercentage', parseFloat(e.target.value) || 0)}
                  className={cn(inputCls, 'pr-8 tabular-nums')}
                  placeholder={String(markupPercentage)}
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-stone-400">%</span>
              </div>
            </div>

            {/* Valid from */}
            <div>
              <label className={labelCls}>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />Valid from
                </span>
              </label>
              <input
                type="date"
                value={form.validFrom ?? ''}
                onChange={e => updateForm('validFrom', e.target.value || null)}
                className={inputCls}
              />
            </div>

            {/* Valid until */}
            <div>
              <label className={labelCls}>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />Valid until
                </span>
              </label>
              <input
                type="date"
                value={form.validUntil ?? ''}
                onChange={e => updateForm('validUntil', e.target.value || null)}
                className={inputCls}
              />
            </div>
          </div>

          {/* Live preview — Base (in its real currency) + Selling (always USD) */}
          {form.basePrice > 0 && (
            <div className={cn('grid gap-2 pt-1', isUsd ? 'grid-cols-2' : 'grid-cols-3')}>
              {/* Base */}
              <div className="bg-stone-50 border border-stone-200 rounded-lg px-3 py-2.5 text-center">
                <p className="text-[9px] font-semibold uppercase tracking-widest text-stone-400 mb-1">
                  Base ({isUsd ? 'USD' : 'NPR'})
                </p>
                <p className="text-sm font-semibold text-stone-700 tabular-nums">
                  {isUsd ? '$' : 'रू '}{form.basePrice.toLocaleString()}
                </p>
              </div>

              {/* Intermediate NPR total (only relevant for non-USD groups) */}
              {!isUsd && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-center">
                  <p className="text-[9px] font-semibold uppercase tracking-widest text-amber-500 mb-1">Selling (NPR)</p>
                  <p className="text-sm font-semibold text-amber-700 tabular-nums">
                    रू {derived.totalNpr.toLocaleString()}
                  </p>
                  <p className="text-[9px] text-amber-400 mt-0.5">+{form.markupPercentage}% markup</p>
                </div>
              )}

              {/* Selling USD — always the converted, final selling price */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 text-center">
                <p className="text-[9px] font-semibold uppercase tracking-widest text-emerald-500 mb-1">Selling (USD)</p>
                <p className="text-sm font-semibold text-emerald-700 tabular-nums">
                  ${derived.totalUsd.toLocaleString()}
                </p>
                <p className="text-[9px] text-emerald-400 mt-0.5">
                  {isUsd ? `+${form.markupPercentage}% markup` : (usdRate ? `÷ ${usdRate} rate` : 'set USD rate')}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={saveRow}
              disabled={!form.name.trim() || form.basePrice <= 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {isEditing ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {isEditing ? 'Update permit' : 'Add to table'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 rounded-lg border border-stone-200 bg-white text-stone-600 text-xs font-medium hover:bg-stone-50 hover:border-stone-300 transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Add new validity (edit mode) */}
      {allowAddValidity && (
        <NewValidityForm
          title="Add new validity pricing"
          subtitle="Pick an existing permit, review its current price, then enter the price for a new validity period. The permit (name, description and markup %) is copied into a new row and shown newest-first in the permit rate table."
          groupLabel="Permit"
          groups={validityGroups}
          onAdd={addValidity}
        />
      )}

      {/* Table */}
      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 border border-dashed border-stone-200 rounded-xl bg-stone-50/50">
          <div className="w-10 h-10 rounded-xl border border-stone-200 bg-white flex items-center justify-center mb-3">
            <FileText className="w-5 h-5 text-stone-300" />
          </div>
          <p className="text-xs text-stone-400 font-medium">No permits added yet</p>
          <p className="text-[10px] text-stone-300 mt-1">Fill in the form above and click "Add to table".</p>
        </div>
      ) : (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
            <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">Permit rate table</span>
            {isUsd ? (
              <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 ml-1">
                <DollarSign className="w-2.5 h-2.5" />USD group · no conversion
              </span>
            ) : usdRate ? (
              <span className="ml-auto text-[10px] text-stone-400">
                {data.rows.length} permit{data.rows.length !== 1 ? 's' : ''}
                {` · 1 USD = NPR ${usdRate.toLocaleString()}`}
              </span>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-stone-100 bg-white">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Name</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Description</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">
                    Base ({isUsd ? 'USD' : 'NPR'})
                  </th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase">Markup</th>
                  <th className="text-right px-3 py-2.5 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">Selling (USD)</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase">Validity</th>
                  <th className="w-16" />
                </tr>
              </thead>
              <tbody>
                {order.map((rowIdx, idx) => {
                  const row         = data.rows[rowIdx];
                  const vs          = getValidityStatus(row.validUntil);
                  const tag         = (periodCounts.get(permitGroupKey(row)) ?? 0) > 1 ? periodTagOf(row) : null;
                  const isExpired   = vs === 'expired';
                  const isSoon      = vs === 'expiring-soon';
                  const hasDate     = !!(row.validFrom || row.validUntil);
                  const isBeingEdited = isEditing && row.id === editingId;

                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        'border-b border-stone-50 last:border-0',
                        isBeingEdited ? 'bg-amber-50 ring-1 ring-inset ring-amber-200' :
                        isExpired ? 'bg-red-50/50'   :
                        isSoon    ? 'bg-amber-50/40' :
                        idx % 2   ? 'bg-stone-50/40' : 'bg-white',
                      )}
                    >
                      {/* Name + badge */}
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={cn(
                            'text-sm font-medium',
                            isExpired ? 'text-red-700' : 'text-stone-800',
                          )}>
                            {row.name}
                          </span>
                          <ValidityBadge validUntil={row.validUntil} />
                        </div>
                      </td>

                      {/* Description */}
                      <td className="px-3 py-2.5">
                        <span className="text-xs text-stone-400 truncate max-w-[160px] block">
                          {row.shortDescription || <span className="text-stone-200">—</span>}
                        </span>
                      </td>

                      {/* Base price — shown in whichever currency it was actually entered in */}
                      <td className="px-3 py-2.5 text-right">
                        <span className={cn(
                          'text-xs tabular-nums font-mono',
                          isExpired ? 'text-red-400 line-through' : 'text-stone-600',
                        )}>
                          {isUsd ? '$' : 'रू '}{row.basePrice.toLocaleString()}
                        </span>
                      </td>

                      {/* Markup */}
                      <td className="px-3 py-2.5 text-right">
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                          {row.markupPercentage}%
                        </span>
                      </td>

                      {/* Selling USD */}
                      <td className="px-3 py-2.5 text-right">
                        <span className={cn(
                          'text-xs font-semibold rounded-md px-2 py-0.5 tabular-nums border',
                          isExpired
                            ? 'text-red-400 bg-red-50 border-red-200 line-through'
                            : 'text-emerald-700 bg-emerald-50 border-emerald-200',
                        )}>
                          ${row.totalUsd.toLocaleString()}
                        </span>
                      </td>

                      {/* Validity dates */}
                      <td className="px-3 py-2.5 text-center">
                        {hasDate ? (
                          <div className="flex flex-col items-center gap-0.5">
                            {row.validFrom && (
                              <span className={cn(
                                'text-[10px]',
                                isExpired ? 'text-red-400' : isSoon ? 'text-amber-500' : 'text-stone-500',
                              )}>
                                {fmtDateDisplay(row.validFrom)}
                              </span>
                            )}
                            {row.validUntil && (
                              <span className={cn(
                                'text-[10px]',
                                isExpired ? 'text-red-400' : isSoon ? 'text-amber-500' : 'text-stone-400',
                              )}>
                                → {fmtDateDisplay(row.validUntil)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-stone-300">—</span>
                        )}
                        {tag && <div className="mt-1"><PeriodTag tag={tag} /></div>}
                      </td>

                      {/* Edit / Remove */}
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            title="Edit permit"
                            aria-label={`Edit ${row.name}`}
                            className={cn(
                              'w-6 h-6 flex items-center justify-center rounded-md transition-colors',
                              isBeingEdited
                                ? 'text-amber-600 bg-amber-100'
                                : 'text-stone-300 hover:text-stone-700 hover:bg-stone-100',
                            )}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            title="Remove permit"
                            aria-label={`Remove ${row.name}`}
                            className="w-6 h-6 flex items-center justify-center rounded-md text-stone-300 hover:text-red-500 hover:bg-red-50 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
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