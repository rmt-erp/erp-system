'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2, Truck, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec, Field, inputCls } from './vendorShared';

// ── Types ─────────────────────────────────────────────────────────────────────
export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';

export interface VehicleTypeOption  { id: string; name: string; markupPercentage: number; }
export interface TransportServiceOption { id: string; serviceName: string; rate: number; }

// A service entry in the add form (name + base rate, entered manually)
export interface ServiceEntry { id: string; serviceName: string; baseRate: string; }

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
const suid = () => `svc_${++_uid}_${Date.now()}`;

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
  return Math.ceil(roundedNpr / usdRate);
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
  data, onChange, partnerType, vehicleTypes, transportServices, defaultPartnerMargin, usdRate
}: {
  data: TransportStep4Data;
  onChange: (next: TransportStep4Data) => void;
  partnerType: TransportPartnerType;
  vehicleTypes: VehicleTypeOption[];
  transportServices: TransportServiceOption[];
  defaultPartnerMargin?: number;
  usdRate: number | null;
}) {
  const [services, setServices] = useState<ServiceEntry[]>([
    { id: suid(), serviceName: '', baseRate: '' },
  ]);
  const [transportServiceMargin, setTransportServiceMargin] = useState(String(defaultPartnerMargin ?? 0));
  const [km, setKm] = useState('');

  const isFirstMount = useRef(true);
  const lastGroupMargin = useRef<number>(defaultPartnerMargin ?? 0);

  useEffect(() => {
    setTransportServiceMargin(String(defaultPartnerMargin ?? 0));
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
  }, []);

  useEffect(() => {
    if (isFirstMount.current) { isFirstMount.current = false; return; }
    setServices([{ id: suid(), serviceName: '', baseRate: '' }]);
    setKm('');
  }, [partnerType]);

  useEffect(() => {
    if (defaultPartnerMargin === lastGroupMargin.current) return;
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
    setTransportServiceMargin(String(defaultPartnerMargin ?? 0));
  }, [defaultPartnerMargin]);

  const addServiceEntry = () => {
    setServices(s => [...s, { id: suid(), serviceName: '', baseRate: '' }]);
  };

  const removeServiceEntry = (id: string) => {
    setServices(s => s.length > 1 ? s.filter(e => e.id !== id) : s);
  };

  const updateService = (id: string, field: keyof ServiceEntry, value: string) => {
    setServices(s => s.map(e => e.id === id ? { ...e, [field]: value } : e));
  };

  const validServices = services.filter(s => s.serviceName.trim() && parseFloat(s.baseRate) > 0);
  const canAdd = validServices.length > 0 && vehicleTypes.length > 0;

  const previewService = validServices[0];
  const margin = parseFloat(transportServiceMargin) || 0;
  const kmVal = partnerType === 'RATE_WITH_KM' ? (parseFloat(km) || 1) : null;

  const handleAdd = () => {
    if (!canAdd) return;
    const newRows: TransportRateRow[] = [];
    for (const svc of validServices) {
      const baseRate = parseFloat(svc.baseRate) || 0;
      for (const vt of vehicleTypes) {
        const total = calcTotal(baseRate, margin, vt.markupPercentage, kmVal, partnerType, usdRate);
        newRows.push({
          id: uid(),
          vehicleTypeId: vt.id, vehicleTypeName: vt.name, vehicleMarkup: vt.markupPercentage,
          serviceId: `custom_${suid()}`, serviceName: svc.serviceName.trim(),
          partnerType,
          baseRate, partnerMargin: margin, km: kmVal, totalUsd: total,
        });
      }
    }
    onChange({ rates: [...data.rates, ...newRows] });
    setServices([{ id: suid(), serviceName: '', baseRate: '' }]);
    setKm('');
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

  // Group rows by serviceName for display
  const serviceGroups = useMemo(() => {
    const map = new Map<string, TransportRateRow[]>();
    for (const row of data.rates) {
      const key = row.serviceName;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return Array.from(map.entries());
  }, [data.rates]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', PT_COLORS[partnerType])}>
          {PT_LABELS[partnerType]}
        </span>
        <span className="text-xs text-stone-400">Pricing model active</span>
      </div>

      {/* ── Add Row Form ─────────────────────────────────────────────────────── */}
      <Sec title="Add Pricing Entry" subtitle="Define transport services and their rates. Each service will be added for all vehicle types from inventory." icon={<Plus className="w-4 h-4" />}>

        {/* Transport Services */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-stone-600 uppercase tracking-wider">
              Step 1 — Transport Services <span className="text-red-500">*</span>
            </label>
            <button type="button" onClick={addServiceEntry}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
              <Plus className="w-3 h-3" /> Add Service
            </button>
          </div>
          <div className="space-y-2">
            {services.map((svc) => (
              <div key={svc.id} className="flex items-center gap-2">
                <div className="flex-1 grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    className={inputCls}
                    placeholder="Service name (e.g. Airport Transfer)"
                    value={svc.serviceName}
                    onChange={e => updateService(svc.id, 'serviceName', e.target.value)}
                  />
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-medium">NPR.</span>
                    <input
                      type="number"
                      min={0}
                      className={cn(inputCls, 'pl-11')}
                      placeholder="Base rate"
                      value={svc.baseRate}
                      onChange={e => updateService(svc.id, 'baseRate', e.target.value)}
                    />
                  </div>
                </div>
                {services.length > 1 && (
                  <button type="button" onClick={() => removeServiceEntry(svc.id)}
                    className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {vehicleTypes.length > 0 && (
            <p className="mt-1.5 text-[10px] text-stone-400">
              Each service will be added for all {vehicleTypes.length} vehicle type{vehicleTypes.length !== 1 ? 's' : ''} from inventory.
            </p>
          )}
          {vehicleTypes.length === 0 && (
            <p className="mt-1.5 text-[10px] text-amber-500">
              No vehicle types found in inventory. Please add vehicle types first.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field label="Transport Service Margin %">
            <input type="number" min={0} max={100} className={inputCls} value={transportServiceMargin}
              placeholder="0" onChange={e => setTransportServiceMargin(e.target.value)} />
          </Field>

          {partnerType === 'RATE_WITH_KM' && (
            <Field label="Distance (KM)" required>
              <input type="number" min={1} className={inputCls} value={km}
                placeholder="e.g. 25" onChange={e => setKm(e.target.value)} />
            </Field>
          )}
        </div>

        {/* Preview */}
        {previewService && vehicleTypes.length > 0 && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs">
            <div className="flex items-center gap-2 mb-2">
              <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="text-emerald-700 font-medium">Preview — {previewService.serviceName || 'Service'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {vehicleTypes.slice(0, 4).map(vt => {
                const total = calcTotal(parseFloat(previewService.baseRate) || 0, margin, vt.markupPercentage, kmVal, partnerType, usdRate);
                return (
                  <div key={vt.id} className="flex items-center justify-between bg-white border border-emerald-100 rounded-lg px-2.5 py-1.5">
                    <span className="text-stone-600">{vt.name}</span>
                    <span className="font-bold text-emerald-800">${Math.ceil(total)} USD</span>
                  </div>
                );
              })}
              {vehicleTypes.length > 4 && (
                <div className="col-span-2 text-[10px] text-emerald-500 text-center">+{vehicleTypes.length - 4} more vehicle types</div>
              )}
            </div>
          </div>
        )}

        <button type="button" onClick={handleAdd} disabled={!canAdd}
          className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> Add Pricing Rows
        </button>
      </Sec>

      {/* ── Rates Table ──────────────────────────────────────────────────────── */}
      <Sec title="Products & Rates" subtitle="All configured transport pricing entries, grouped by service." icon={<Truck className="w-4 h-4" />}>
        {serviceGroups.length === 0 ? (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl">
            <Truck className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No pricing entries yet. Add one above.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {serviceGroups.map(([serviceName, rows]) => (
              <div key={serviceName} className="border border-stone-200 rounded-xl overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
                  <span className="text-xs font-bold text-stone-700">{serviceName}</span>
                  <span className="text-[10px] text-stone-400">{rows.length} vehicle type{rows.length !== 1 ? 's' : ''}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[500px]">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200">
                        <th className="text-left px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Vehicle Type</th>
                        {rows[0]?.partnerType === 'LOCAL_VEHICLE' && (
                          <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Basis</th>
                        )}
                        <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Rate (NPR)</th>
                        {/* <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Svc Margin %</th>
                        {rows[0]?.partnerType === 'RATE_WITH_KM' && (
                          <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">KM</th>
                        )}
                        <th className="text-center px-3 py-2.5 font-bold tracking-widest text-stone-500 uppercase text-[10px]">Vehicle %</th> */}
                        <th className="text-center px-3 py-2.5 font-bold tracking-widest text-emerald-600 uppercase text-[10px]">Total (USD)</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, idx) => (
                        <RateRow key={row.id} row={row} idx={idx} partnerType={partnerType}
                          onUpdate={updateRow} onRemove={removeRow} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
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
        <p className="font-semibold text-stone-700">{row.vehicleTypeName}</p>
        <p className="text-[10px] text-stone-400">{row.vehicleMarkup}% vehicle markup</p>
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

      {/* <td className="px-3 py-2.5 text-center">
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
      </td> */}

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