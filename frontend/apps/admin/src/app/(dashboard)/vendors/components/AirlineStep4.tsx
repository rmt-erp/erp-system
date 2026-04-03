'use client';

/**
 * step4-airline.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Step 4 component for Airline vendors.
 * Handles: Sector & Class Fare Table, Baggage Allowance,
 *          Commission %, Additional Products & Services.
 *
 * Imports everything it needs from shared.tsx.
 */

import { useState } from 'react';
import { Plus, X, Trash2, Info, Package } from 'lucide-react';
import { cn } from '@/lib/utils';

import {
  // types
  S4Airline, AirlineSector, AirlineAdditionalProduct,
  // helpers
  uid, calcFIT, calcGIT,
  // ui
  inputCls, Sec, Field,
} from './vendorShared';

// ── Step4Airline ──────────────────────────────────────────────────────────────
export function Step4Airline({
  data, onChange, fitMargin, gitMargin,
}: {
  data: S4Airline; onChange: (k: keyof S4Airline, v: any) => void;
  fitMargin: number; gitMargin: number;
}) {
  const [newProduct, setNewProduct] = useState({
    name: '', unit: 'Per Person', currency: 'NPR', fitRate: 0, gitRate: 0,
  });

  // ── Sector helpers ────────────────────────────────────────────────────────
  const makeSector = (): AirlineSector => ({
    id: uid(), from: '', to: '',
    economyNett: 0, economyFIT: 0, economyGIT: 0,
    businessNett: 0, businessFIT: 0, businessGIT: 0,
  });

  const addSector    = () => onChange('sectors', [...data.sectors, makeSector()]);
  const removeSector = (id: string) => onChange('sectors', data.sectors.filter(s => s.id !== id));
  const updateSector = (id: string, patch: Partial<AirlineSector>) =>
    onChange('sectors', data.sectors.map(s => s.id === id ? { ...s, ...patch } : s));

  const setEconomyNett = (id: string, nett: number) =>
    updateSector(id, { economyNett: nett, economyFIT: nett ? calcFIT(nett, fitMargin) : 0, economyGIT: nett ? calcGIT(nett, gitMargin) : 0 });
  const setBusinessNett = (id: string, nett: number) =>
    updateSector(id, { businessNett: nett, businessFIT: nett ? calcFIT(nett, fitMargin) : 0, businessGIT: nett ? calcGIT(nett, gitMargin) : 0 });

  // ── Additional product helpers ────────────────────────────────────────────
  const addProduct = () => {
    if (!newProduct.name.trim()) return;
    onChange('additionalProducts', [
      ...data.additionalProducts,
      { id: uid(), ...newProduct, name: newProduct.name.trim() },
    ]);
    setNewProduct({ name: '', unit: 'Per Person', currency: 'NPR', fitRate: 0, gitRate: 0 });
  };

  const removeProduct = (id: string) =>
    onChange('additionalProducts', data.additionalProducts.filter(p => p.id !== id));

  const updateProduct = (id: string, patch: Partial<AirlineAdditionalProduct>) =>
    onChange('additionalProducts', data.additionalProducts.map(p => p.id === id ? { ...p, ...patch } : p));

  // ── Plane icon (inline SVG to avoid extra dep) ────────────────────────────
  const PlaneIcon = () => (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.67A2 2 0 012 1h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 8.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  );

  return (
    <div className="space-y-5">
      {/* Sector Fare Table */}
      <Sec
        title="Sector & Class Fare Table"
        subtitle="Define fare structures by sector and class."
        icon={<PlaneIcon />}
      >
        {(fitMargin > 0 || gitMargin > 0) && (
          <div className="mb-4 flex items-center gap-3 p-3 bg-violet-50 border border-violet-100 rounded-xl">
            <Info className="w-3.5 h-3.5 text-violet-600 shrink-0" />
            <span className="text-xs text-violet-700 font-medium">FIT & GIT auto-calculated from partner group margins:</span>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">FIT {fitMargin}%</span>
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg">GIT {gitMargin}%</span>
          </div>
        )}

        <div className="border border-stone-200 rounded-xl overflow-hidden mb-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-28">FROM</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-28">TO</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">ECONOMY (USD)</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">BUSINESS (USD)</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {data.sectors.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-xs text-stone-300 italic">
                    No sectors added yet. Click "+ Add Sector" below.
                  </td>
                </tr>
              )}
              {data.sectors.map((sector, idx) => (
                <tr key={sector.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                  {/* FROM */}
                  <td className="px-3 py-2">
                    <input value={sector.from}
                      onChange={e => updateSector(sector.id, { from: e.target.value.toUpperCase().slice(0, 3) })}
                      placeholder="KTM" maxLength={3}
                      className="w-20 border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
                  </td>
                  {/* TO */}
                  <td className="px-3 py-2">
                    <input value={sector.to}
                      onChange={e => updateSector(sector.id, { to: e.target.value.toUpperCase().slice(0, 3) })}
                      placeholder="DEL" maxLength={3}
                      className="w-20 border border-stone-200 rounded-lg px-2.5 py-2 text-sm text-center font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white" />
                  </td>
                  {/* Economy */}
                  <td className="px-2 py-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-stone-400 font-semibold uppercase w-8 shrink-0">Net</span>
                        <input type="number" min={0} value={sector.economyNett || ''} placeholder="0"
                          onChange={e => setEconomyNett(sector.id, parseFloat(e.target.value) || 0)}
                          className="flex-1 border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                      </div>
                      {sector.economyNett > 0 && (
                        <div className="flex gap-1 ml-9">
                          <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                            F: {sector.economyFIT.toLocaleString()}
                          </div>
                          <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                            G: {sector.economyGIT.toLocaleString()}
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                  {/* Business */}
                  <td className="px-2 py-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-stone-400 font-semibold uppercase w-8 shrink-0">Net</span>
                        <input type="number" min={0} value={sector.businessNett || ''} placeholder="0"
                          onChange={e => setBusinessNett(sector.id, parseFloat(e.target.value) || 0)}
                          className="flex-1 border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white" />
                      </div>
                      {sector.businessNett > 0 && (
                        <div className="flex gap-1 ml-9">
                          <div className="flex-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                            F: {sector.businessFIT.toLocaleString()}
                          </div>
                          <div className="flex-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-1 py-0.5 text-[10px] text-center font-semibold">
                            G: {sector.businessGIT.toLocaleString()}
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="pr-3 py-2 text-center">
                    <button type="button" onClick={() => removeSector(sector.id)}
                      className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button type="button" onClick={addSector}
          className="flex items-center gap-1.5 text-sm font-semibold text-stone-700 border border-stone-200 px-4 py-2 rounded-xl hover:bg-stone-50 hover:border-stone-300 transition-colors mb-5">
          <Plus className="w-4 h-4" /> Add Sector
        </button>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Baggage Allowance (kg)">
            <input type="number" min={0} max={100} value={data.baggageAllowance}
              onChange={e => onChange('baggageAllowance', parseFloat(e.target.value) || 0)}
              className={inputCls} />
          </Field>
          <Field label="Commission %">
            <input type="number" min={0} max={100} step={0.5} value={data.commissionPct}
              onChange={e => onChange('commissionPct', parseFloat(e.target.value) || 0)}
              className={inputCls} />
          </Field>
        </div>
      </Sec>

      {/* Additional Products */}
      <Sec title="Additional Products & Services" subtitle="Add any extra offerings not covered above." icon={<Package className="w-4 h-4" />}>
        <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 mb-4">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-3">Add New Product</p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Product Name" required>
              <input className={inputCls} value={newProduct.name} placeholder="e.g. Excess Baggage, VIP Lounge"
                onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addProduct(); } }} />
            </Field>
            <Field label="Unit">
              <select className={inputCls} value={newProduct.unit} onChange={e => setNewProduct(p => ({ ...p, unit: e.target.value }))}>
                {['Per Person', 'Per Kg', 'Per Flight', 'Flat'].map(u => <option key={u}>{u}</option>)}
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
                        {['Per Person', 'Per Kg', 'Per Flight', 'Flat'].map(u => <option key={u}>{u}</option>)}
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