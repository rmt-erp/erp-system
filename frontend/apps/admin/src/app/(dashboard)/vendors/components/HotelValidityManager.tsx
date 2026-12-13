'use client';

import React, { useState } from 'react';
import { CalendarRange, ChevronRight, Plus, Trash2, Layers, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Step4Hotel } from './HotelStep4';
import {
  cloneHotelValidity, getValidityStatus, formatValidityRange,
  type HotelValidityState, type ValidityStatus,
} from './vendorShared';

type Step4Props = React.ComponentProps<typeof Step4Hotel>;

/** Props that are identical for every validity panel. */
type CommonStep4Props = Omit<Step4Props,
  'data' | 'onChange' | 'checkInTime' | 'checkOutTime' | 'onCheckInChange' | 'onCheckOutChange' |
  'isTrekkingLodge' | 'onTrekkingLodgeChange' | 'hideAgentPricing'>;

/** Props that bind the base (existing) rates. */
type BaseStep4Props = Pick<Step4Props,
  'data' | 'onChange' | 'checkInTime' | 'checkOutTime' | 'onCheckInChange' | 'onCheckOutChange' |
  'isTrekkingLodge' | 'onTrekkingLodgeChange'>;

const dateInputCls =
  'border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white';

const STATUS_STYLE: Record<Exclude<ValidityStatus, 'unset'>, { label: string; cls: string }> = {
  current:  { label: 'Current',  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  upcoming: { label: 'Upcoming', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  expired:  { label: 'Expired',  cls: 'bg-stone-100 text-stone-500 border-stone-200' },
};

export function ValidityStatusTag({ from, to }: { from?: string | null; to?: string | null }) {
  const st = getValidityStatus(from, to);
  if (st === 'unset') return null;
  const { label, cls } = STATUS_STYLE[st];
  return (
    <span className={cn('text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border shrink-0', cls)}>
      {label}
    </span>
  );
}

export function ValidityPanel({
  title, from, to, onFromChange, onToChange, open, onToggle, onDelete, children,
}: {
  title: string; from: string; to: string;
  onFromChange: (v: string) => void; onToChange: (v: string) => void;
  open: boolean; onToggle: () => void; onDelete?: () => void;
  children: React.ReactNode;
}) {
  const invalid = !!from && !!to && to < from;
  return (
    <div className="border border-stone-200 rounded-2xl bg-white shadow-sm overflow-visible">
      <div
        className="flex items-center gap-3 px-4 py-3.5 bg-gradient-to-r from-slate-50 to-white cursor-pointer select-none rounded-2xl"
        onClick={onToggle}
      >
        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
          <CalendarRange className="w-4 h-4 text-slate-500" />
        </div>
        <p className="flex-1 min-w-0 text-sm font-bold text-stone-800 truncate">{title}</p>
        <ValidityStatusTag from={from} to={to} />
        {onDelete && (
          <button
            type="button"
            onClick={e => { e.stopPropagation(); onDelete(); }}
            title="Delete this validity"
            className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        <ChevronRight className={cn('w-4 h-4 text-stone-400 transition-transform duration-200 shrink-0', open && 'rotate-90')} />
      </div>

      {open && (
        <div className="px-4 pb-5 pt-3 space-y-5 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-2 p-3 bg-stone-50 rounded-xl border border-stone-200">
            <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500 mr-1">Validity period</span>
            <input type="date" value={from} onChange={e => onFromChange(e.target.value)} className={dateInputCls} />
            <span className="text-stone-300 text-xs">→</span>
            <input type="date" value={to} min={from || undefined} onChange={e => onToChange(e.target.value)} className={dateInputCls} />
            {invalid && <span className="text-[11px] text-red-600 font-medium">"To" date is before "From" date</span>}
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

export function HotelValidityManager({
  common, base, baseValidity, onBaseValidityChange, validities, onValiditiesChange,
}: {
  common: CommonStep4Props;
  base: BaseStep4Props;
  baseValidity: { from: string; to: string };
  onBaseValidityChange: (v: { from: string; to: string }) => void;
  validities: HotelValidityState[];
  onValiditiesChange: React.Dispatch<React.SetStateAction<HotelValidityState[]>>;
}) {
  const [newFrom, setNewFrom] = useState('');
  const [newTo, setNewTo] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ base: true });

  const toggle = (id: string) => setOpen(o => ({ ...o, [id]: !o[id] }));

  const patchValidity = (id: string, patch: Partial<HotelValidityState>) =>
    onValiditiesChange(prev => prev.map(v => (v.id === id ? { ...v, ...patch } : v)));

  const createValidity = () => {
    if (!newFrom || !newTo) { setCreateError('Pick both a From and a To date.'); return; }
    if (newTo < newFrom)    { setCreateError('"To" date must be on or after the "From" date.'); return; }
    const sameRange = (f: string, t: string) => f === newFrom && t === newTo;
    if (sameRange(baseValidity.from, baseValidity.to) || validities.some(v => sameRange(v.validFrom, v.validTo))) {
      setCreateError('A validity with exactly these dates already exists.'); return;
    }
    setCreateError(null);
    const created = cloneHotelValidity(
      { checkInTime: base.checkInTime ?? '', checkOutTime: base.checkOutTime ?? '', isTrekkingLodge: !!base.isTrekkingLodge, data: base.data },
      newFrom, newTo,
    );
    onValiditiesChange(prev => [...prev, created]);
    setOpen(o => ({ ...o, [created.id]: true }));
    setNewFrom(''); setNewTo('');
  };

  const deleteValidity = (v: HotelValidityState) => {
    const label = formatValidityRange(v.validFrom, v.validTo) || 'this validity';
    if (!window.confirm(`Delete validity ${label}? Its rates, services and packages will be removed when you save.`)) return;
    onValiditiesChange(prev => prev.filter(x => x.id !== v.id));
  };

  const baseTitle = formatValidityRange(baseValidity.from, baseValidity.to) || 'Current rates (no validity dates set)';

  return (
    <div className="space-y-5">
      {/* Create new validity */}
      <div className="bg-white border border-stone-200 rounded-2xl shadow-sm px-5 py-4">
        <div className="flex items-center gap-2 mb-1">
          <Layers className="w-4 h-4 text-stone-500" />
          <h3 className="text-sm font-bold text-stone-800">Rate Validity</h3>
        </div>
        <p className="text-xs text-stone-400 mb-3">
          Pick a date range and create a new validity. It starts as a full copy of the current rates
          (check-in/out, accommodation type, room types &amp; seasonal rates, meals &amp; extra services, packages &amp; itineraries).
          Existing validities are kept when you save.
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

      {/* Base (existing) rates */}
      <ValidityPanel
        title={baseTitle}
        from={baseValidity.from} to={baseValidity.to}
        onFromChange={v => onBaseValidityChange({ ...baseValidity, from: v })}
        onToChange={v => onBaseValidityChange({ ...baseValidity, to: v })}
        open={!!open.base} onToggle={() => toggle('base')}
      >
        <Step4Hotel {...common} {...base} />
      </ValidityPanel>

      {/* Additional validities */}
      {validities.map(v => (
        <ValidityPanel
          key={v.id}
          title={formatValidityRange(v.validFrom, v.validTo) || 'New validity (set dates)'}
          from={v.validFrom} to={v.validTo}
          onFromChange={val => patchValidity(v.id, { validFrom: val })}
          onToChange={val => patchValidity(v.id, { validTo: val })}
          open={!!open[v.id]} onToggle={() => toggle(v.id)}
          onDelete={() => deleteValidity(v)}
        >
          <Step4Hotel
            {...common}
            hideAgentPricing
            data={v.data}
            onChange={(k, val) =>
              onValiditiesChange(prev => prev.map(x => (x.id === v.id ? { ...x, data: { ...x.data, [k]: val } } : x)))}
            checkInTime={v.checkInTime}
            checkOutTime={v.checkOutTime}
            onCheckInChange={val => patchValidity(v.id, { checkInTime: val })}
            onCheckOutChange={val => patchValidity(v.id, { checkOutTime: val })}
            isTrekkingLodge={v.isTrekkingLodge}
            onTrekkingLodgeChange={val => patchValidity(v.id, { isTrekkingLodge: val })}
          />
        </ValidityPanel>
      ))}
    </div>
  );
}