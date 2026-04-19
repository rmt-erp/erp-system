'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2, Truck, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec, Field, inputCls } from './vendorShared';

// ── Types ─────────────────────────────────────────────────────────────────────
export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';

export interface VehicleTypeOption {
  id: string;
  name: string;
  // Raw multiplier from inventory — e.g. 1.15 means ×1.15, used as-is (NOT a percentage)
  markupPercentage: number;
}

export interface TransportServiceOption {
  id: string;
  serviceName: string;
  rate: number;
}

// One entry per service in the "add" form
export interface ServiceEntry {
  id: string;
  serviceName: string;
  baseRate: string;
  km: string; // per-service KM, only used for RATE_WITH_KM
}

// One stored rate row = one service × one vehicle type
export interface TransportRateRow {
  id: string;
  vehicleTypeId: string;
  vehicleTypeName: string;
  vehicleMarkup: number;   // raw multiplier stored as-is (e.g. 1.15)
  serviceId: string;
  serviceName: string;
  partnerType: TransportPartnerType;
  baseRate: number;
  partnerMargin: number;   // percentage, e.g. 10
  km: number | null;       // only relevant for RATE_WITH_KM
  totalUsd: number;
}

export interface TransportStep4Data {
  rates: TransportRateRow[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
let _uid = 0;
const uid  = () => `trow_${++_uid}_${Date.now()}`;
const suid = () => `svc_${++_uid}_${Date.now()}`;

/**
 * Calculation rules (all results in USD via Math.ceil):
 *
 *  FLAT_RATE / LOCAL_VEHICLE:
 *    totalNPR = baseRate × vehicleMarkup × (1 + partnerMargin / 100)
 *
 *  RATE_WITH_KM:
 *    totalNPR = baseRate × vehicleMarkup × km × (1 + partnerMargin / 100)
 *
 *  totalUSD = Math.ceil(totalNPR / usdRate)
 *
 * vehicleMarkup is a RAW MULTIPLIER (e.g. 1.15) — used as-is, never divided by 100.
 * partnerMargin is a PERCENTAGE (e.g. 10) — converted to factor via (1 + margin/100).
 */
function calcTotal(
  baseRate: number,
  partnerMargin: number,   // e.g. 10 → factor 1.10
  vehicleMarkup: number,   // e.g. 1.15 → used as-is
  km: number | null,
  partnerType: TransportPartnerType,
  usdRate: number | null,
): number {
  if (!baseRate || baseRate <= 0) return 0;

  const marginFactor = 1 + partnerMargin / 100;

  let totalNpr: number;
  if (partnerType === 'RATE_WITH_KM') {
    const effectiveKm = km && km > 0 ? km : 1;
    totalNpr = baseRate * vehicleMarkup * effectiveKm * marginFactor;
  } else {
    // FLAT_RATE and LOCAL_VEHICLE use the same formula
    totalNpr = baseRate * vehicleMarkup * marginFactor;
  }

  if (!usdRate || usdRate <= 0) return Math.ceil(totalNpr); // return NPR if no rate
  return Math.ceil(totalNpr / usdRate);
}

const PT_LABELS: Record<TransportPartnerType, string> = {
  FLAT_RATE:     'Flat Rate',
  RATE_WITH_KM:  'Rate with KM',
  LOCAL_VEHICLE: 'Local Vehicle (Per Person)',
};

const PT_COLORS: Record<TransportPartnerType, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50  text-amber-700  border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50    text-sky-700    border-sky-200',
};

// ── Main Component ─────────────────────────────────────────────────────────────
export function Step4Transport({
  data,
  onChange,
  partnerType,
  vehicleTypes,
  transportServices,
  defaultPartnerMargin,
  usdRate,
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
    { id: suid(), serviceName: '', baseRate: '', km: '' },
  ]);
  const [margin, setMargin] = useState(String(defaultPartnerMargin ?? 0));

  const isFirstMount    = useRef(true);
  const lastGroupMargin = useRef<number>(defaultPartnerMargin ?? 0);

  // Sync margin when partner group changes
  useEffect(() => { setMargin(String(defaultPartnerMargin ?? 0)); }, []);
  useEffect(() => {
    if (defaultPartnerMargin === lastGroupMargin.current) return;
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
    setMargin(String(defaultPartnerMargin ?? 0));
  }, [defaultPartnerMargin]);

  // Reset form fields when partner type changes
  useEffect(() => {
    if (isFirstMount.current) { isFirstMount.current = false; return; }
    setServices([{ id: suid(), serviceName: '', baseRate: '', km: '' }]);
  }, [partnerType]);

  // ── Form helpers ────────────────────────────────────────────────────────────
  const addServiceEntry = () =>
    setServices(s => [...s, { id: suid(), serviceName: '', baseRate: '', km: '' }]);

  const removeServiceEntry = (id: string) =>
    setServices(s => s.length > 1 ? s.filter(e => e.id !== id) : s);

  const updateService = (id: string, field: keyof ServiceEntry, value: string) =>
    setServices(s => s.map(e => e.id === id ? { ...e, [field]: value } : e));

  const validServices = services.filter(s => {
    if (!s.serviceName.trim() || !(parseFloat(s.baseRate) > 0)) return false;
    if (partnerType === 'RATE_WITH_KM' && !(parseFloat(s.km) > 0)) return false;
    return true;
  });

  const canAdd = validServices.length > 0 && vehicleTypes.length > 0;
  const marginNum = parseFloat(margin) || 0;

  // ── Add rows ────────────────────────────────────────────────────────────────
  const handleAdd = () => {
    if (!canAdd) return;
    const newRows: TransportRateRow[] = [];
    for (const svc of validServices) {
      const baseRate = parseFloat(svc.baseRate) || 0;
      const kmVal    = partnerType === 'RATE_WITH_KM' ? (parseFloat(svc.km) || 1) : null;

      for (const vt of vehicleTypes) {
        const total = calcTotal(baseRate, marginNum, vt.markupPercentage, kmVal, partnerType, usdRate);
        newRows.push({
          id: uid(),
          vehicleTypeId:   vt.id,
          vehicleTypeName: vt.name,
          vehicleMarkup:   vt.markupPercentage,
          serviceId:   `custom_${suid()}`,
          serviceName: svc.serviceName.trim(),
          partnerType,
          baseRate,
          partnerMargin: marginNum,
          km: kmVal,
          totalUsd: total,
        });
      }
    }
    onChange({ rates: [...data.rates, ...newRows] });
    setServices([{ id: suid(), serviceName: '', baseRate: '', km: '' }]);
  };

  // ── Inline row edits ────────────────────────────────────────────────────────
  const removeRow = (id: string) =>
    onChange({ rates: data.rates.filter(r => r.id !== id) });

  const updateRow = (id: string, patch: Partial<TransportRateRow>) => {
    onChange({
      rates: data.rates.map(r => {
        if (r.id !== id) return r;
        const u = { ...r, ...patch };
        u.totalUsd = calcTotal(u.baseRate, u.partnerMargin, u.vehicleMarkup, u.km, u.partnerType, usdRate);
        return u;
      }),
    });
  };

  // ── Group rows by serviceName → for the matrix display ─────────────────────
  const serviceNames = useMemo(
    () => Array.from(new Set(data.rates.map(r => r.serviceName))),
    [data.rates],
  );

  const vehicleColumns = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; markup: number }>();
    for (const r of data.rates) {
      if (!seen.has(r.vehicleTypeId)) {
        seen.set(r.vehicleTypeId, {
          id:     r.vehicleTypeId,
          name:   r.vehicleTypeName,
          markup: r.vehicleMarkup,
        });
      }
    }
    return Array.from(seen.values());
  }, [data.rates]);

  const getCell = (serviceName: string, vehicleTypeId: string) =>
    data.rates.find(r => r.serviceName === serviceName && r.vehicleTypeId === vehicleTypeId);

  const previewSvc = validServices[0];

  return (
    <div className="space-y-5">

      {/* Partner type pill */}
      <div className="flex items-center gap-2">
        <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', PT_COLORS[partnerType])}>
          {PT_LABELS[partnerType]}
        </span>
        <span className="text-xs text-stone-400">Pricing model active</span>
      </div>

      {/* ── Add form ────────────────────────────────────────────────────────── */}
      <Sec
        title="Add Pricing Entry"
        subtitle="Define services and their base rates. Each service gets a column per vehicle type in the matrix."
        icon={<Plus className="w-4 h-4" />}
      >
        {/* Service rows */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-stone-600 uppercase tracking-wider">
              Services <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={addServiceEntry}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3 h-3" /> Add Service
            </button>
          </div>

          <div className="space-y-2">
            {services.map(svc => (
              <div key={svc.id} className="flex items-start gap-2">
                <div className="flex-1 space-y-2">
                  {/* Row 1: name + base rate */}
                  <div className={cn(
                    'grid gap-2',
                    partnerType === 'RATE_WITH_KM' ? 'grid-cols-3' : 'grid-cols-2',
                  )}>
                    <input
                      type="text"
                      className={inputCls}
                      placeholder="Service name (e.g. Airport Transfer)"
                      value={svc.serviceName}
                      onChange={e => updateService(svc.id, 'serviceName', e.target.value)}
                    />
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-medium pointer-events-none">
                        NPR
                      </span>
                      <input
                        type="number"
                        min={0}
                        className={cn(inputCls, 'pl-12')}
                        placeholder="Base rate"
                        value={svc.baseRate}
                        onChange={e => updateService(svc.id, 'baseRate', e.target.value)}
                      />
                    </div>
                    {/* Per-service KM field — only for RATE_WITH_KM */}
                    {partnerType === 'RATE_WITH_KM' && (
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-medium pointer-events-none">
                          KM
                        </span>
                        <input
                          type="number"
                          min={1}
                          className={cn(inputCls, 'pl-10')}
                          placeholder="Distance"
                          value={svc.km}
                          onChange={e => updateService(svc.id, 'km', e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {services.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeServiceEntry(svc.id)}
                    className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0 mt-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {partnerType === 'RATE_WITH_KM' && (
            <p className="mt-1.5 text-[10px] text-amber-600 font-medium">
              ⚠ Each service requires its own distance (KM) for the calculation.
            </p>
          )}

          {vehicleTypes.length > 0 ? (
            <p className="mt-1.5 text-[10px] text-stone-400">
              Each service will create {vehicleTypes.length} row{vehicleTypes.length !== 1 ? 's' : ''} — one per vehicle type from inventory.
            </p>
          ) : (
            <p className="mt-1.5 text-[10px] text-amber-500">
              No vehicle types found in inventory. Please add vehicle types first.
            </p>
          )}
        </div>

        {/* Margin */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field label="Partner Margin %">
            <input
              type="number"
              min={0}
              max={100}
              className={inputCls}
              value={margin}
              placeholder="0"
              onChange={e => setMargin(e.target.value)}
            />
          </Field>
          <div className="flex items-end pb-0.5">
            <p className="text-[10px] text-stone-400 leading-relaxed">
              Applied as{' '}
              <span className="font-mono text-stone-500">× (1 + margin/100)</span>
              {' '}to the base rate.
            </p>
          </div>
        </div>

        {/* Live preview */}
        {previewSvc && vehicleTypes.length > 0 && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs">
            <div className="flex items-center gap-2 mb-2">
              <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="text-emerald-700 font-medium">
                Preview — {previewSvc.serviceName || 'Service'}
                {partnerType === 'RATE_WITH_KM' && previewSvc.km && (
                  <span className="ml-1 text-[10px] text-emerald-600">· {previewSvc.km} km</span>
                )}
              </span>
              {usdRate && (
                <span className="ml-auto text-[10px] text-emerald-600">
                  1 USD = NPR {usdRate.toLocaleString()}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {vehicleTypes.slice(0, 6).map(vt => {
                const kmVal = partnerType === 'RATE_WITH_KM' ? (parseFloat(previewSvc.km) || 1) : null;
                const total = calcTotal(
                  parseFloat(previewSvc.baseRate) || 0,
                  marginNum,
                  vt.markupPercentage,
                  kmVal,
                  partnerType,
                  usdRate,
                );
                return (
                  <div
                    key={vt.id}
                    className="flex items-center justify-between bg-white border border-emerald-100 rounded-lg px-2.5 py-1.5"
                  >
                    <div>
                      <span className="text-stone-600 font-medium">{vt.name}</span>
                      <span className="ml-1.5 text-[10px] text-stone-400">×{vt.markupPercentage}</span>
                    </div>
                    <span className="font-bold text-emerald-800">
                      {usdRate ? `$${total.toLocaleString()}` : `NPR ${total.toLocaleString()}`}
                    </span>
                  </div>
                );
              })}
              {vehicleTypes.length > 6 && (
                <div className="col-span-2 text-[10px] text-emerald-500 text-center">
                  +{vehicleTypes.length - 6} more vehicle types
                </div>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleAdd}
          disabled={!canAdd}
          className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" /> Add to Matrix
        </button>
      </Sec>

      {/* ── Pricing Matrix Table ─────────────────────────────────────────────── */}
      <Sec
        title="Pricing Matrix"
        subtitle="Rows = services · Columns = vehicle types · Cells = Total (USD)"
        icon={<Truck className="w-4 h-4" />}
      >
        {serviceNames.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl">
            <Truck className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No pricing entries yet. Add services above.</p>
          </div>
        ) : (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-max">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th
                      className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-stone-50 min-w-[180px] border-r border-stone-200"
                      rowSpan={2}
                    >
                      Service
                    </th>
                    {vehicleColumns.map(vc => (
                      <th
                        key={vc.id}
                        className="px-3 py-2 text-center text-[10px] font-bold tracking-widest text-stone-600 uppercase min-w-[130px]"
                        colSpan={1}
                      >
                        <div>{vc.name}</div>
                        <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                          ×{vc.markup} multiplier
                        </div>
                      </th>
                    ))}
                    <th className="w-10" />
                  </tr>

                  <tr className="bg-stone-50/60 border-b border-stone-200">
                    {vehicleColumns.map(vc => (
                      <th
                        key={vc.id}
                        className="px-3 py-1.5 text-center text-[9px] font-semibold text-stone-400 uppercase tracking-wider"
                      >
                        <span className="text-stone-400">Base NPR</span>
                        <span className="mx-1 text-stone-300">→</span>
                        <span className="text-emerald-600">Total USD</span>
                      </th>
                    ))}
                    <th className="w-10" />
                  </tr>
                </thead>

                <tbody>
                  {serviceNames.map((serviceName, idx) => (
                    <tr
                      key={serviceName}
                      className={cn(
                        'border-b border-stone-100 last:border-0',
                        idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/30',
                      )}
                    >
                      {/* Service name — sticky left */}
                      <td className="px-4 py-3 sticky left-0 bg-inherit border-r border-stone-100">
                        <div className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                          <span className="text-sm font-semibold text-stone-800 leading-tight">
                            {serviceName}
                          </span>
                        </div>
                        {/* KM badge if applicable */}
                        {(() => {
                          const anyRow = data.rates.find(r => r.serviceName === serviceName);
                          if (anyRow?.partnerType === 'RATE_WITH_KM' && anyRow.km) {
                            return (
                              <p className="text-[10px] text-stone-400 mt-0.5 pl-3.5">
                                {anyRow.km} km
                              </p>
                            );
                          }
                          if (anyRow?.partnerType === 'LOCAL_VEHICLE') {
                            return (
                              <p className="text-[10px] text-sky-500 mt-0.5 pl-3.5">per person</p>
                            );
                          }
                          return null;
                        })()}
                      </td>

                      {/* One cell per vehicle type */}
                      {vehicleColumns.map(vc => {
                        const row = getCell(serviceName, vc.id);
                        return (
                          <td key={vc.id} className="px-3 py-2.5">
                            {row ? (
                              <MatrixCell
                                row={row}
                                usdRate={usdRate}
                                onBaseRateChange={baseRate => updateRow(row.id, { baseRate })}
                              />
                            ) : (
                              <div className="text-center text-stone-300 text-[10px] py-2">—</div>
                            )}
                          </td>
                        );
                      })}

                      {/* Remove entire service row */}
                      <td className="pr-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onChange({ rates: data.rates.filter(r => r.serviceName !== serviceName) })
                          }
                          className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                          title={`Remove "${serviceName}"`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer note */}
            <div className="px-4 py-2 bg-stone-50/60 border-t border-stone-100">
              <p className="text-[10px] text-stone-400">
                Flat Rate / Local Vehicle:{' '}
                <span className="font-mono text-stone-500">⌈ base × vehicleMult × (1 + margin%) ÷ usdRate ⌉</span>
                {'  ·  '}
                Rate with KM:{' '}
                <span className="font-mono text-stone-500">⌈ base × vehicleMult × km × (1 + margin%) ÷ usdRate ⌉</span>
              </p>
            </div>
          </div>
        )}
      </Sec>
    </div>
  );
}

// ── Matrix Cell ────────────────────────────────────────────────────────────────
function MatrixCell({
  row,
  usdRate,
  onBaseRateChange,
}: {
  row: TransportRateRow;
  usdRate: number | null;
  onBaseRateChange: (v: number) => void;
}) {
  const totalUsd = row.totalUsd;

  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      {/* NPR input */}
      <div className="relative">
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none select-none">
          NPR
        </span>
        <input
          type="number"
          min={0}
          value={row.baseRate || ''}
          placeholder="0"
          onChange={e => onBaseRateChange(parseFloat(e.target.value) || 0)}
          className="w-full pl-9 pr-2 py-1.5 text-xs text-right border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white transition-all"
        />
      </div>

      {/* USD output */}
      {totalUsd > 0 ? (
        <div className="text-center bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
          <span className="text-xs font-bold text-emerald-700">
            ${totalUsd.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="text-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}