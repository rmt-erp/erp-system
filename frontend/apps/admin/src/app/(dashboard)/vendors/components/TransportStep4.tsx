'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2, Truck, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec, Field, inputCls } from './vendorShared';

// ── Types ─────────────────────────────────────────────────────────────────────
export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';

export interface VehicleTypeOption  { id: string; name: string; markupPercentage: number; }
export interface TransportServiceOption { id: string; serviceName: string; rate: number; }

export interface TransportRateRow {
  id: string;
  vehicleTypeId: string; vehicleTypeName: string; vehicleMarkup: number;
  serviceId: string; serviceName: string;
  partnerType: TransportPartnerType;
  baseRate: number; partnerMargin: number; km: number | null; totalUsd: number;
}

export interface TransportStep4Data { rates: TransportRateRow[]; }

// ── Helpers ───────────────────────────────────────────────────────────────────
let _uid = 0;
const uid = () => `trow_${++_uid}_${Date.now()}`;

function calcTotal(
  baseRate: number,
  partnerMargin: number,
  vehicleMarkup: number,
  km: number | null,
  partnerType: TransportPartnerType,
  usdRate: number | null,
): number {
  const mf = 1 + partnerMargin / 100;
  const vf = 1 + vehicleMarkup / 100;

  let totalNpr: number;
  if (partnerType === 'RATE_WITH_KM') {
    totalNpr = baseRate * mf * (km ?? 1) * vf;
  } else {
    totalNpr = baseRate * mf * vf;
  }

  const roundedNpr = Math.ceil(totalNpr);

  if (!usdRate || usdRate <= 0) return roundedNpr;

  return Math.ceil(roundedNpr / usdRate); // ← whole dollar, ceiling
}

const PT_LABELS: Record<TransportPartnerType, string> = {
  FLAT_RATE: 'Flat Rate', RATE_WITH_KM: 'Rate with KM', LOCAL_VEHICLE: 'Local Vehicle',
};
const PT_COLORS: Record<TransportPartnerType, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50 text-amber-700 border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50 text-sky-700 border-sky-200',
};

// ── Main Component ─────────────────────────────────────────────────────────────
export function Step4Transport({
  data, onChange, partnerType, vehicleTypes, transportServices, defaultPartnerMargin,usdRate
}: {
  data: TransportStep4Data;
  onChange: (next: TransportStep4Data) => void;
  partnerType: TransportPartnerType;
  vehicleTypes: VehicleTypeOption[];
  transportServices: TransportServiceOption[];
  defaultPartnerMargin?: number; 
  usdRate: number | null;
}) {
  const [draft, setDraft] = useState({ vehicleTypeId: '', serviceId: '', partnerMargin: String(defaultPartnerMargin ?? 0), km: '' });

  const isFirstMount = useRef(true);
  const lastGroupMargin = useRef<number>(defaultPartnerMargin ?? 0);

  // On mount: set initial margin
  useEffect(() => {
    setDraft(d => ({ ...d, partnerMargin: String(defaultPartnerMargin ?? 0) }));
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
  }, []); // empty — only on mount

  // When partner type changes: reset vehicle/service/km but KEEP margin
  useEffect(() => {
    if (isFirstMount.current) { isFirstMount.current = false; return; }
    setDraft(d => ({
      vehicleTypeId: '',
      serviceId: '',
      partnerMargin: d.partnerMargin, // preserve
      km: '',
    }));
  }, [partnerType]);

  // Only when group margin actually changes to a NEW value
  useEffect(() => {
    if (defaultPartnerMargin === lastGroupMargin.current) return;
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
    setDraft(d => ({ ...d, partnerMargin: String(defaultPartnerMargin ?? 0) }));
  }, [defaultPartnerMargin]);

  const selV = vehicleTypes.find(v => v.id === draft.vehicleTypeId);
  const selS = transportServices.find(s => s.id === draft.serviceId);

  const previewTotal = useMemo(() => {
    if (!selV || !selS) return null;
    return calcTotal(selS.rate, parseFloat(draft.partnerMargin)||0, selV.markupPercentage,
      partnerType === 'RATE_WITH_KM' ? (parseFloat(draft.km)||1) : null, partnerType, usdRate);
  }, [selV, selS, draft.partnerMargin, draft.km, partnerType]);

  const handleAdd = () => {
    if (!selV || !selS) return;
    const km    = partnerType === 'RATE_WITH_KM' ? (parseFloat(draft.km)||1) : null;
    const total = calcTotal(selS.rate, parseFloat(draft.partnerMargin)||0, selV.markupPercentage, km, partnerType, usdRate);
    onChange({ rates: [...data.rates, { id: uid(), vehicleTypeId: selV.id, vehicleTypeName: selV.name,
      vehicleMarkup: selV.markupPercentage, serviceId: selS.id, serviceName: selS.serviceName,
      partnerType, baseRate: selS.rate, partnerMargin: parseFloat(draft.partnerMargin)||0, km, totalUsd: total }] });
    const currentMargin = draft.partnerMargin;
    setDraft({ vehicleTypeId: '', serviceId: '', partnerMargin: currentMargin, km: '' });
  };

  const removeRow = (id: string) => onChange({ rates: data.rates.filter(r => r.id !== id) });

  const updateRow = (id: string, patch: Partial<TransportRateRow>) => {
    onChange({ rates: data.rates.map(r => {
      if (r.id !== id) return r;
      const u = { ...r, ...patch };
      u.totalUsd = calcTotal(u.baseRate, u.partnerMargin, u.vehicleMarkup, u.km, u.partnerType, usdRate);
      return u;
    }) });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', PT_COLORS[partnerType])}>
          {PT_LABELS[partnerType]}
        </span>
        <span className="text-xs text-stone-400">Pricing model active</span>
      </div>

      {/* ── Add Row Form ─────────────────────────────────────────────────────── */}
      <Sec title="Add Pricing Entry" subtitle="Select a vehicle and service to configure a rate." icon={<Plus className="w-4 h-4" />}>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field label="Step 1 — Vehicle Type" required>
            <select className={inputCls} value={draft.vehicleTypeId}
              onChange={e => setDraft(d => ({ ...d, vehicleTypeId: e.target.value }))}>
              <option value="">— Select vehicle —</option>
              {vehicleTypes.map(v => (
                <option key={v.id} value={v.id}>{v.name} ({v.markupPercentage}% markup)</option>
              ))}
            </select>
          </Field>

          <Field label="Step 2 — Transport Service" required>
            <select className={inputCls} value={draft.serviceId}
              disabled={!draft.vehicleTypeId}
              onChange={e => setDraft(d => ({ ...d, serviceId: e.target.value }))}>
              <option value="">— Select service —</option>
              {transportServices.map(s => (
                <option key={s.id} value={s.id}>{s.serviceName} (NPR. {Number(s.rate).toFixed(2)})</option>
              ))}
            </select>
          </Field>

          <Field label="Partner Margin %">
            <input type="number" min={0} max={100} className={inputCls} value={draft.partnerMargin}
              placeholder="0" onChange={e => setDraft(d => ({ ...d, partnerMargin: e.target.value }))} />
          </Field>

          {partnerType === 'RATE_WITH_KM' && (
            <Field label="Distance (KM)" required>
              <input type="number" min={1} className={inputCls} value={draft.km}
                placeholder="e.g. 25" onChange={e => setDraft(d => ({ ...d, km: e.target.value }))} />
            </Field>
          )}
        </div>

        {selV && selS && previewTotal !== null && (
          <div className="mb-4 flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs">
            <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-emerald-700 font-medium">Preview total:</span>
            <span className="font-bold text-emerald-800 text-sm">${Math.ceil(previewTotal)} USD</span>
            <span className="text-emerald-500">{selS.serviceName} × {selV.name}{partnerType === 'RATE_WITH_KM' && draft.km ? ` × ${draft.km} km` : ''}</span>
          </div>
        )}

        <button type="button" onClick={handleAdd} disabled={!selV || !selS}
          className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> Add Pricing Row
        </button>
      </Sec>

      {/* ── Rates Table ──────────────────────────────────────────────────────── */}
      <Sec title="Products & Rates" subtitle="All configured transport pricing entries for this vendor." icon={<Truck className="w-4 h-4" />}>
        {data.rates.length === 0 ? (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl">
            <Truck className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No pricing entries yet. Add one above.</p>
          </div>
        ) : (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[560px]">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Service</th>
                    {partnerType === 'LOCAL_VEHICLE' && (
                      <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Basis</th>
                    )}
                    <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Rate</th>
                    <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Margin</th>
                    {partnerType === 'RATE_WITH_KM' && (
                      <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">KM</th>
                    )}
                    <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Vehicle %</th>
                    <th className="text-center px-3 py-2.5 font-bold tracking-widest text-emerald-600 uppercase text-[10px]">Total (USD)</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {data.rates.map((row, idx) => (
                    <RateRow key={row.id} row={row} idx={idx} partnerType={partnerType}
                      onUpdate={updateRow} onRemove={removeRow} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Sec>
    </div>
  );
}

// ── Rate Row ───────────────────────────────────────────────────────────────────
function RateRow({ row, idx, partnerType, onUpdate, onRemove }: {
  row: TransportRateRow; idx: number; partnerType: TransportPartnerType;
  onUpdate: (id: string, patch: Partial<TransportRateRow>) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <tr className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/30')}>
      <td className="px-3 py-2.5">
        <p className="font-semibold text-stone-700">{row.serviceName}</p>
        <p className="text-[10px] text-stone-400">{row.vehicleTypeName}</p>
      </td>

      {partnerType === 'LOCAL_VEHICLE' && (
        <td className="px-3 py-2.5 text-center">
          <span className="inline-block bg-sky-50 text-sky-700 border border-sky-200 rounded-md px-2 py-0.5 text-[10px] font-bold">Per Person</span>
        </td>
      )}

      <td className="px-3 py-2.5 text-center">
        <input type="number" min={0} value={row.baseRate || ''}
          onChange={e => onUpdate(row.id, { baseRate: parseFloat(e.target.value)||0 })}
          className="w-20 border border-stone-200 rounded-lg px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
      </td>

      <td className="px-3 py-2.5 text-center">
        <div className="inline-flex items-center gap-0.5">
          <input type="number" min={0} max={100} value={row.partnerMargin || ''}
            onChange={e => onUpdate(row.id, { partnerMargin: parseFloat(e.target.value)||0 })}
            className="w-16 border border-stone-200 rounded-lg px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
          <span className="text-[10px] text-stone-400">%</span>
        </div>
      </td>

      {partnerType === 'RATE_WITH_KM' && (
        <td className="px-3 py-2.5 text-center">
          <input type="number" min={1} value={row.km ?? ''}
            onChange={e => onUpdate(row.id, { km: parseFloat(e.target.value)||1 })}
            className="w-16 border border-stone-200 rounded-lg px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
        </td>
      )}

      <td className="px-3 py-2.5 text-center">
        <span className="inline-block bg-stone-50 text-stone-600 border border-stone-200 rounded-md px-2 py-0.5 text-[10px] font-bold">{row.vehicleMarkup}%</span>
      </td>

      <td className="px-3 py-2.5 text-center">
        <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg px-3 py-1 text-xs font-bold">${Math.ceil(row.totalUsd)}</span>
      </td>

      <td className="pr-2 py-2.5 text-center">
        <button type="button" onClick={() => onRemove(row.id)}
          className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </td>
    </tr>
  );
}