'use client';

/**
 * step4-transport.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Step 4 component for Transport vendors.
 * Handles: Vehicle & Route Pricing grid, Additional Products & Services.
 *
 * Imports everything it needs from shared.tsx.
 */

import { useState } from 'react';
import { Plus, Trash2, Info, Package, Truck } from 'lucide-react';
import { cn } from '@/lib/utils';

import {
  // types
  S4Transport, TransportAdditionalProduct,
  // constants
  VEHICLE_TYPES, ROUTE_TYPES,
  // helpers
  uid, calcFIT, calcGIT,
  // ui
  inputCls, Sec, Field,
} from './vendorShared';

// ── Step4Transport ────────────────────────────────────────────────────────────
export function Step4Transport({
  data, onChange, fitMargin, gitMargin,
}: {
  data: S4Transport; onChange: (k: keyof S4Transport, v: any) => void;
  fitMargin: number; gitMargin: number;
}) {
  const [newProduct, setNewProduct] = useState({
    name: '', unit: 'Per Trip', currency: 'NPR', fitRate: 0, gitRate: 0,
  });

  // ── Rate grid helpers ─────────────────────────────────────────────────────
  const setNett = (routeKey: string, vehicleKey: string, nett: number) => {
    const updated = {
      ...data.vehicleRates,
      [routeKey]: {
        ...(data.vehicleRates[routeKey] ?? {}),
        [vehicleKey]: { nett, fit: calcFIT(nett, fitMargin), git: calcGIT(nett, gitMargin) },
      },
    };
    onChange('vehicleRates', updated);
  };
  const getNett = (r: string, v: string) => data.vehicleRates[r]?.[v]?.nett ?? 0;
  const getFIT  = (r: string, v: string) => { const n = getNett(r, v); return n ? calcFIT(n, fitMargin) : 0; };
  const getGIT  = (r: string, v: string) => { const n = getNett(r, v); return n ? calcGIT(n, gitMargin) : 0; };

  // ── Additional product helpers ────────────────────────────────────────────
  const addProduct = () => {
    if (!newProduct.name.trim()) return;
    onChange('additionalProducts', [
      ...data.additionalProducts,
      { id: uid(), ...newProduct, name: newProduct.name.trim() },
    ]);
    setNewProduct({ name: '', unit: 'Per Trip', currency: 'NPR', fitRate: 0, gitRate: 0 });
  };

  const removeProduct = (id: string) =>
    onChange('additionalProducts', data.additionalProducts.filter(p => p.id !== id));

  const updateProduct = (id: string, patch: Partial<TransportAdditionalProduct>) =>
    onChange('additionalProducts', data.additionalProducts.map(p => p.id === id ? { ...p, ...patch } : p));

  return (
    <div className="space-y-5">
      {/* Vehicle & Route grid */}
      <Sec title="Vehicle & Route Pricing" subtitle="Set rates per vehicle type and route category." icon={<Truck className="w-4 h-4" />}>
        {(fitMargin > 0 || gitMargin > 0) && (
          <div className="mb-4 flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-100 rounded-xl">
            <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-xs text-emerald-700 font-medium">FIT & GIT auto-calculated from partner group margins:</span>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="text-left px-4 py-3 bg-stone-50 border border-stone-200 rounded-tl-xl text-[10px] font-bold tracking-widest text-stone-500 uppercase w-36">
                  Route Type
                </th>
                {VEHICLE_TYPES.map((v, i) => (
                  <th key={v.key} className={cn(
                    'text-center px-3 py-3 bg-stone-50 border-t border-b border-r border-stone-200 text-[10px] font-bold tracking-widest text-stone-600 uppercase',
                    i === VEHICLE_TYPES.length - 1 && 'rounded-tr-xl',
                  )}>
                    <div>{v.label}</div>
                    <div className="font-normal text-stone-400 normal-case tracking-normal">{v.sub}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROUTE_TYPES.map((route, rIdx) => {
                const isLast = rIdx === ROUTE_TYPES.length - 1;
                return (
                  <tr key={route.key}>
                    <td className={cn(
                      'px-4 py-3 bg-white border-b border-l border-r border-stone-200 font-semibold text-xs text-stone-700',
                      isLast && 'rounded-bl-xl',
                    )}>
                      {route.label}
                    </td>
                    {VEHICLE_TYPES.map((vehicle, vIdx) => {
                      const nett = getNett(route.key, vehicle.key);
                      const fit  = getFIT(route.key, vehicle.key);
                      const git  = getGIT(route.key, vehicle.key);
                      return (
                        <td key={vehicle.key} className={cn(
                          'px-2 py-2 bg-white border-b border-r border-stone-200',
                          isLast && vIdx === VEHICLE_TYPES.length - 1 && 'rounded-br-xl',
                        )}>
                          <div className="space-y-1">
                            <input
                              type="number" min={0} value={nett || ''} placeholder="0"
                              onChange={e => setNett(route.key, vehicle.key, parseFloat(e.target.value) || 0)}
                              className="w-full border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                            />
                            {nett > 0 && (
                              <div className="flex gap-1">
                                <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                                  {fit.toLocaleString()}
                                </div>
                                <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                                  {git.toLocaleString()}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Sec>

      {/* Additional Products */}
      <Sec title="Additional Products & Services" subtitle="Add any extra offerings not covered above." icon={<Package className="w-4 h-4" />}>
        <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 mb-4">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-3">Add New Product</p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Product Name" required>
              <input className={inputCls} value={newProduct.name} placeholder="e.g. Airport VIP Lounge"
                onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addProduct(); } }} />
            </Field>
            <Field label="Unit">
              <select className={inputCls} value={newProduct.unit} onChange={e => setNewProduct(p => ({ ...p, unit: e.target.value }))}>
                {['Per Trip', 'Per Person', 'Per Day', 'Flat'].map(u => <option key={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="Currency">
              <select className={inputCls} value={newProduct.currency} onChange={e => setNewProduct(p => ({ ...p, currency: e.target.value }))}>
                {['NPR', 'USD', 'EUR', 'GBP', 'INR'].map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="FIT Rate">
                <input type="number" min={0} className={inputCls} value={newProduct.fitRate || ''} placeholder="0"
                  onChange={e => setNewProduct(p => ({ ...p, fitRate: parseFloat(e.target.value) || 0 }))} />
              </Field>
              <Field label="GIT Rate">
                <input type="number" min={0} className={inputCls} value={newProduct.gitRate || ''} placeholder="0"
                  onChange={e => setNewProduct(p => ({ ...p, gitRate: parseFloat(e.target.value) || 0 }))} />
              </Field>
            </div>
          </div>
          <button type="button" onClick={addProduct}
            className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 transition-colors flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>

        {data.additionalProducts.length > 0 ? (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Currency</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                  <th className="px-2" />
                </tr>
              </thead>
              <tbody>
                {data.additionalProducts.map((p, idx) => (
                  <tr key={p.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="pl-4 py-2.5">
                      <input value={p.name} onChange={e => updateProduct(p.id, { name: e.target.value })}
                        className="border border-stone-200 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white w-48" />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <select value={p.unit} onChange={e => updateProduct(p.id, { unit: e.target.value })}
                        className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none">
                        {['Per Trip', 'Per Person', 'Per Day', 'Flat'].map(u => <option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <select value={p.currency} onChange={e => updateProduct(p.id, { currency: e.target.value })}
                        className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none w-16">
                        {['NPR', 'USD', 'EUR', 'GBP', 'INR'].map(c => <option key={c}>{c}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input type="number" min={0} value={p.fitRate || ''} placeholder="0"
                        onChange={e => updateProduct(p.id, { fitRate: parseFloat(e.target.value) || 0 })}
                        className="w-20 border border-amber-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-amber-50" />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input type="number" min={0} value={p.gitRate || ''} placeholder="0"
                        onChange={e => updateProduct(p.id, { gitRate: parseFloat(e.target.value) || 0 })}
                        className="w-20 border border-blue-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none bg-blue-50" />
                    </td>
                    <td className="pr-3 py-2.5 text-center">
                      <button type="button" onClick={() => removeProduct(p.id)}
                        className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl">
            <Package className="w-6 h-6 text-stone-300 mx-auto mb-2" />
            <p className="text-xs text-stone-400">No additional products added yet.</p>
          </div>
        )}
      </Sec>
    </div>
  );
}