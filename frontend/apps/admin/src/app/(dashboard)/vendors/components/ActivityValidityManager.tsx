'use client';

import React, { useState } from 'react';
import { Plus, Layers, AlertCircle } from 'lucide-react';
import { Step4Activity } from './ActivityStep4';
import { ValidityPanel } from './HotelValidityManager';
import { formatValidityRange } from './vendorShared';
import { cloneActivityValidity, type ActivityValidityState } from './activityValidity';

type ActivityProps = React.ComponentProps<typeof Step4Activity>;

const dateInputCls =
  'border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white';

/**
 * Step 4 for Activity Supplier / Partner Inbound vendors, with rate validities.
 * `base` is the exact prop set Step4Activity used before (the current rates, incl. agent pricing);
 * extra validities hold activity pricing + offer packages (Activity Supplier) or the margin (Partner Inbound).
 */
export function ActivityValidityManager({
  base, baseValidity, onBaseValidityChange, validities, onValiditiesChange,
}: {
  base: ActivityProps;
  baseValidity: { from: string; to: string };
  onBaseValidityChange: (v: { from: string; to: string }) => void;
  validities: ActivityValidityState[];
  onValiditiesChange: React.Dispatch<React.SetStateAction<ActivityValidityState[]>>;
}) {
  const isInbound = !!base.marginEditable && !!base.onMarginChange;
  const [newFrom, setNewFrom] = useState('');
  const [newTo, setNewTo] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ base: true });

  const toggle = (id: string) => setOpen(o => ({ ...o, [id]: !o[id] }));
  const patch = (id: string, p: Partial<ActivityValidityState>) =>
    onValiditiesChange(prev => prev.map(v => (v.id === id ? { ...v, ...p } : v)));

  const createValidity = () => {
    if (!newFrom || !newTo) { setCreateError('Pick both a From and a To date.'); return; }
    if (newTo < newFrom)    { setCreateError('"To" date must be on or after the "From" date.'); return; }
    const same = (f: string, t: string) => f === newFrom && t === newTo;
    if (same(baseValidity.from, baseValidity.to) || validities.some(v => same(v.validFrom, v.validTo))) {
      setCreateError('A validity with exactly these dates already exists.'); return;
    }
    setCreateError(null);
    const created = cloneActivityValidity(
      {
        rates: base.rates, packages: base.packages ?? [],
        packagesEnabled: !!base.packagesEnabled, margin: base.markupPct ?? 0,
      },
      newFrom, newTo,
    );
    onValiditiesChange(prev => [...prev, created]);
    setOpen(o => ({ ...o, [created.id]: true }));
    setNewFrom(''); setNewTo('');
  };

  const deleteValidity = (v: ActivityValidityState) => {
    const label = formatValidityRange(v.validFrom, v.validTo) || 'this validity';
    if (!window.confirm(`Delete validity ${label}? Its ${isInbound ? 'margin' : 'activity pricing and packages'} will be removed when you save.`)) return;
    onValiditiesChange(prev => prev.filter(x => x.id !== v.id));
  };

  const baseTitle = formatValidityRange(baseValidity.from, baseValidity.to) || 'Current rates (no validity dates set)';

  return (
    <div className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-2xl shadow-sm px-5 py-4">
        <div className="flex items-center gap-2 mb-1">
          <Layers className="w-4 h-4 text-stone-500" />
          <h3 className="text-sm font-bold text-stone-800">Rate Validity</h3>
        </div>
        <p className="text-xs text-stone-400 mb-3">
          Pick a date range and create a new validity. It starts as a full copy of the current{' '}
          {isInbound ? 'margin' : 'activity pricing and offer packages'}. Existing validities are kept when you save.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={newFrom} onChange={e => { setNewFrom(e.target.value); setCreateError(null); }} className={dateInputCls} />
          <span className="text-stone-300 text-xs">→</span>
          <input type="date" value={newTo} min={newFrom || undefined} onChange={e => { setNewTo(e.target.value); setCreateError(null); }} className={dateInputCls} />
          <button
            type="button" onClick={createValidity}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create New Validity
          </button>
        </div>
        {createError && (
          <p className="mt-2 text-xs text-red-600 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" />{createError}</p>
        )}
      </div>

      <ValidityPanel
        title={baseTitle}
        from={baseValidity.from} to={baseValidity.to}
        onFromChange={v => onBaseValidityChange({ ...baseValidity, from: v })}
        onToChange={v => onBaseValidityChange({ ...baseValidity, to: v })}
        open={!!open.base} onToggle={() => toggle('base')}
      >
        <Step4Activity {...base} />
      </ValidityPanel>

      {validities.map(v => (
        <ValidityPanel
          key={v.id}
          title={formatValidityRange(v.validFrom, v.validTo) || 'New validity (set dates)'}
          from={v.validFrom} to={v.validTo}
          onFromChange={val => patch(v.id, { validFrom: val })}
          onToChange={val => patch(v.id, { validTo: val })}
          open={!!open[v.id]} onToggle={() => toggle(v.id)}
          onDelete={() => deleteValidity(v)}
        >
          {isInbound ? (
            <Step4Activity
              rates={[]}
              onChange={() => {}}
              usdRate={base.usdRate}
              currency={base.currency}
              markupPct={v.margin}
              marginEditable
              onMarginChange={m => patch(v.id, { margin: m })}
            />
          ) : (
            <Step4Activity
              rates={v.rates}
              onChange={next => patch(v.id, { rates: next })}
              usdRate={base.usdRate}
              currency={base.currency}
              markupPct={base.markupPct}
              packages={v.packages}
              onPackagesChange={next => patch(v.id, { packages: next })}
              packagesEnabled={v.packagesEnabled}
              onPackagesEnabledChange={next => patch(v.id, { packagesEnabled: next })}
              inventoryPackageBases={base.inventoryPackageBases}
              mealPlanCodes={base.mealPlanCodes}
            />
          )}
        </ValidityPanel>
      ))}
    </div>
  );
}