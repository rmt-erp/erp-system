'use client';

import { useState, useEffect } from 'react';
import { X, Plus, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { partnerGroupApi } from '@/lib/api/vendorApi';
import { serviceApi } from '@/lib/api/serviceApi';
import type { VendorCategory } from '../app/types/vendor';
import { apiClient } from '@/lib/api/client';

interface PartnerGroup {
  id: string;
  categoryId: string;
  name: string;
  color: string;
  description: string;
  baseCommPct: number;
  fitMargin: number;
  gitMargin: number;
  commissionMargin: number;
  code: string;
  partnerType?: string | null;
  markupPercentage?: number | null;
  // Airline-specific
  serviceType?: 'international' | 'national' | null;
  fuelSurcharge?: number | null;
  airportTax?: number | null;
}

const CATEGORY_META: Record<string, { emoji: string; accent: string; pill: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', accent: '#0ea5e9', pill: 'bg-sky-50 text-sky-700 border-sky-200' },
  'Transport':       { emoji: '🚐', accent: '#10b981', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  'Airline':         { emoji: '✈️', accent: '#8b5cf6', pill: 'bg-violet-50 text-violet-700 border-violet-200' },
  'Guide / Staff':   { emoji: '🧭', accent: '#f97316', pill: 'bg-orange-50 text-orange-700 border-orange-200' },
  'DMC / Receptive': { emoji: '🌐', accent: '#14b8a6', pill: 'bg-teal-50 text-teal-700 border-teal-200' },
  'Permit':          { emoji: '📋', accent: '#f43f5e', pill: 'bg-rose-50 text-rose-700 border-rose-200' },
  'Miscellaneous':   { emoji: '📦', accent: '#78716c', pill: 'bg-stone-100 text-stone-600 border-stone-200' },
};

const PREFIXES: Record<string, string> = {
  'Hotel / Lodge':   'HTL',
  'Transport':       'TRN',
  'Airline':         'AIR',
  'Guide / Staff':   'GDE',
  'DMC / Receptive': 'DMC',
  'Activity':        'ACT',
  'Permit':          'PMT',
  'Miscellaneous':   'MSC',
};

const GROUP_COLORS = [
  '#6366f1', '#10b981', '#f59e0b', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#84cc16',
];

function MarginField({
  label, value, onChange,
}: {
  label: string; value: number; onChange: (v: number) => void;
}) {
  return (
    <div className="bg-stone-50 rounded-lg px-2.5 py-2">
      <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1.5">{label}</p>
      <div className="flex items-baseline gap-0.5">
        <input
          type="number" min={0}
          value={value === 0 ? '' : value}
          placeholder="0"
          onChange={e => onChange(e.target.value === '' ? 0 : +e.target.value)}
          className="w-10 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:border-stone-500 focus:outline-none text-center"
        />
        <span className="text-xs font-semibold text-stone-500">%</span>
      </div>
    </div>
  );
}

function NumericField({
  label, value, onChange, prefix, suffix, accent,
}: {
  label: string; value: number; onChange: (v: number) => void;
  prefix?: string; suffix?: string; accent?: string;
}) {
  return (
    <div className={cn('rounded-lg px-2.5 py-2', accent ?? 'bg-stone-50')}>
      <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1.5">{label}</p>
      <div className="flex items-baseline gap-0.5">
        {prefix && <span className="text-xs text-stone-400 mr-0.5">{prefix}</span>}
        <input
          type="number" min={0}
          value={value === 0 ? '' : value}
          placeholder="0"
          onChange={e => onChange(e.target.value === '' ? 0 : +e.target.value)}
          className="w-16 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:border-stone-500 focus:outline-none text-center"
        />
        {suffix && <span className="text-xs font-semibold text-stone-500 ml-0.5">{suffix}</span>}
      </div>
    </div>
  );
}

// ── Per-category margin fields ─────────────────────────────────────────────────
function CategoryMarginFields({
  catName, group, onUpdate,
}: {
  catName: string; group: PartnerGroup; onUpdate: (key: keyof PartnerGroup, value: any) => void;
}) {
  if (catName === 'Airline') {
    return (
      <div className="space-y-2">
        {/* Service type selector */}
        <div className="bg-violet-50 border border-violet-100 rounded-lg px-2.5 py-2">
          <p className="text-[9px] font-bold uppercase tracking-widest text-violet-400 mb-1.5">Service Type</p>
          <div className="flex gap-2">
            {(['international', 'national'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => onUpdate('serviceType', t)}
                className={cn(
                  'flex-1 text-[10px] font-semibold py-1 rounded-md border transition-all',
                  group.serviceType === t
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-stone-600 border-stone-200 hover:border-violet-300',
                )}
              >
                {t === 'international' ? '🌐 Intl' : '📍 National'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <NumericField
            label="Fuel Surcharge"
            value={group.fuelSurcharge ?? 0}
            onChange={v => onUpdate('fuelSurcharge', v)}
            accent="bg-amber-50 border border-amber-100"
          />
          <NumericField
            label="Airport Tax"
            value={group.airportTax ?? 0}
            onChange={v => onUpdate('airportTax', v)}
            accent="bg-blue-50 border border-blue-100"
          />
        </div>

        {/* Live preview */}
        {(group.fuelSurcharge ?? 0) > 0 || (group.airportTax ?? 0) > 0 ? (
          <div className="bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-2 text-[10px] text-stone-500 leading-relaxed">
            <span className="font-semibold text-stone-700">Selling = </span>
            Base + VAT% + <span className="text-amber-600 font-bold">{group.fuelSurcharge ?? 0}</span> fuel + <span className="text-blue-600 font-bold">{group.airportTax ?? 0}</span> tax
            {group.serviceType === 'international' && <span className="text-violet-600 font-medium"> → USD (ceil)</span>}
          </div>
        ) : null}
      </div>
    );
  }

  if (catName === 'Transport') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-stone-50 rounded-lg px-2.5 py-2 col-span-2">
          <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1.5">Partner Type</p>
          <select
            value={group.partnerType ?? ''}
            onChange={e => onUpdate('partnerType', e.target.value || null)}
            className="w-full text-xs font-semibold text-stone-800 bg-white border border-stone-200 rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-stone-300"
          >
            <option value="">— Select —</option>
            <option value="FLAT_RATE">Flat Rate</option>
            <option value="RATE_WITH_KM">Rate with KM</option>
            <option value="LOCAL_VEHICLE">Local Vehicle</option>
            <option value="4WD_VEHICLE">4WD Vehicle</option>
          </select>
        </div>
        <MarginField label="Markup %" value={group.markupPercentage ?? 0} onChange={v => onUpdate('markupPercentage', v)} />
      </div>
    );
  }

  if (catName === 'Guide / Staff') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <MarginField label="Markup %" value={group.markupPercentage ?? 0} onChange={v => onUpdate('markupPercentage', v)} />
        {(group.markupPercentage ?? 0) > 0 && (
          <div className="bg-orange-50 border border-orange-200 rounded-lg px-2.5 py-2 flex flex-col justify-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-orange-400 mb-1">Example</p>
            <p className="text-[10px] text-orange-700 font-medium leading-tight">
              NPR 1,000 + {group.markupPercentage}%<br />
              <span className="font-bold">= NPR {(1000 * (1 + (group.markupPercentage ?? 0) / 100)).toLocaleString()}</span>
            </p>
          </div>
        )}
      </div>
    );
  }

  if (catName === 'Permit') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <MarginField label="Markup %" value={group.markupPercentage ?? 0} onChange={v => onUpdate('markupPercentage', v)} />
        {(group.markupPercentage ?? 0) > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2 flex flex-col justify-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-rose-400 mb-1">Example</p>
            <p className="text-[10px] text-rose-700 font-medium leading-tight">
              NPR 1,000 + {group.markupPercentage}%<br />
              <span className="font-bold">= NPR {(1000 * (1 + (group.markupPercentage ?? 0) / 100)).toLocaleString()}</span>
            </p>
          </div>
        )}
      </div>
    );
  }

  // Default: FIT + GIT
  return (
    <div className="grid grid-cols-2 gap-2">
      <MarginField label="FIT Margin" value={group.fitMargin} onChange={v => onUpdate('fitMargin', v)} />
      <MarginField label="GIT Margin" value={group.gitMargin} onChange={v => onUpdate('gitMargin', v)} />
    </div>
  );
}

// ── Main modal ─────────────────────────────────────────────────────────────────
export function PartnerGroupsModal({ open, onClose, categories: categoriesProp }: {
  open: boolean; onClose: () => void; categories: VendorCategory[];
}) {
  const [activeCatId,  setActiveCatId]  = useState<string>('');
  const [groups,       setGroups]       = useState<Record<string, PartnerGroup[]>>({});
  const [loading,      setLoading]      = useState(false);
  const [saving,       setSaving]       = useState(false);
  const [saveError,    setSaveError]    = useState<string | null>(null);
  const [deletingIds,  setDeletingIds]  = useState<Set<string>>(new Set());
  const [vatRate, setVatRate] = useState<number>(13);

  const categories = categoriesProp;

  useEffect(() => {
    if (categories.length > 0 && !activeCatId) setActiveCatId(categories[0].id);
  }, [categories, activeCatId]);

  useEffect(() => {
    if (!open) return;
    setLoading(true); setSaveError(null);
    Promise.all([
      partnerGroupApi.listAll(),
      apiClient.get<{ vatRate: number }>('/settings/financial-policy').then(r => r.data).catch(() => null),
    ])
      .then(([all, fp]) => {
        if (fp?.vatRate) setVatRate(Number(fp.vatRate));
        const grouped: Record<string, PartnerGroup[]> = {};
        (all as any[]).forEach((g: any) => {
          if (!grouped[g.categoryId]) grouped[g.categoryId] = [];
          grouped[g.categoryId].push(g);
        });
        setGroups(grouped);
      })
      .catch((e: Error) => setSaveError(`Failed to load groups: ${e.message}`))
      .finally(() => setLoading(false));
  }, [open]);

  const activeCat     = categories.find(c => c.id === activeCatId);
  const activeCatMeta = activeCat
    ? (CATEGORY_META[activeCat.name] ?? { emoji: '🏢', accent: '#78716c', pill: 'bg-stone-100 text-stone-600 border-stone-200' })
    : null;

  const catGroups = [...(groups[activeCatId] ?? [])].sort((a, b) => {
    const numA = parseInt(a.code?.split('-G')[1] ?? '0', 10);
    const numB = parseInt(b.code?.split('-G')[1] ?? '0', 10);
    return numA - numB;
  });

  const addGroup = () => {
    if (!activeCatId) return;
    const newGroup: PartnerGroup = {
      id:               `new-${Date.now()}`,
      categoryId:       activeCatId,
      name:             '',
      color:            GROUP_COLORS[catGroups.length % GROUP_COLORS.length],
      description:      '',
      baseCommPct:      10,
      fitMargin:        0,
      gitMargin:        0,
      commissionMargin: 0,
      code:             `${PREFIXES[activeCat?.name ?? ''] ?? 'GRP'}-G${catGroups.length + 1}`,
      partnerType:      null,
      markupPercentage: 0,
      serviceType:      activeCat?.name === 'Airline' ? 'international' : null,
      fuelSurcharge:    0,
      airportTax:       0,
    };
    setGroups(prev => ({ ...prev, [activeCatId]: [newGroup, ...(prev[activeCatId] ?? [])] }));
  };

  const removeGroup = async (id: string) => {
    if (id.startsWith('new-')) {
      setGroups(prev => ({ ...prev, [activeCatId]: catGroups.filter(g => g.id !== id) }));
      return;
    }
    setDeletingIds(prev => new Set(prev).add(id));
    setSaveError(null);
    try {
      await partnerGroupApi.remove(id);
      setGroups(prev => ({ ...prev, [activeCatId]: (prev[activeCatId] ?? []).filter(g => g.id !== id) }));
    } catch (e: any) {
      setSaveError(`Failed to delete: ${e instanceof Error ? e.message : 'Unknown error'}`);
    } finally {
      setDeletingIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    }
  };

  const updateGroup = (id: string, key: keyof PartnerGroup, value: any) => {
    setGroups(prev => ({
      ...prev,
      [activeCatId]: (prev[activeCatId] ?? []).map(g => g.id === id ? { ...g, [key]: value } : g),
    }));
  };

  const saveAll = async () => {
    setSaving(true); setSaveError(null);
    try {
      await partnerGroupApi.saveAll(groups);

      if (activeCat?.name === 'Airline') {
        const existingAirlineGroups = (groups[activeCatId] ?? []).filter(
          g => !g.id.startsWith('new-'),
        );

        if (existingAirlineGroups.length > 0) {
          const results = await Promise.allSettled(
            existingAirlineGroups.map(g =>
              serviceApi.recalculateAirline(g.id, {
                fuelSurcharge: g.fuelSurcharge ?? 0,
                airportTax:    g.airportTax    ?? 0,
                vatRate,
              }),
            ),
          );

          const failed = results.filter(r => r.status === 'rejected');
          if (failed.length > 0) {
            console.error('Airline recalc failures:', failed);
            setSaveError(
              `Groups saved but ${failed.length} service recalculation(s) failed. ` +
              `Prices may be stale — reopen this modal and save again.`,
            );
            setSaving(false);
            return;
          }
        }
      }

      onClose();
    } catch (e: any) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save groups. Please try again.');
    } finally {
      setSaving(false);
    }
  };
  

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh] overflow-hidden ring-1 ring-black/5">

        {/* Header */}
        <div className="px-6 pt-5 pb-0 flex-shrink-0">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              {activeCatMeta && (
                <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
                  style={{ background: `${activeCatMeta.accent}15` }}>
                  {activeCatMeta.emoji}
                </div>
              )}
              <div>
                <h2 className="text-[15px] font-semibold text-stone-900 leading-tight">Partner Groups</h2>
                <p className="text-[11px] text-stone-400 mt-0.5">Configure groups &amp; margin settings per category</p>
              </div>
            </div>
            <button onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-all">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Category tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0 scrollbar-none -mx-6 px-6">
            {categories.map(cat => {
              const meta   = CATEGORY_META[cat.name] ?? { emoji: '🏢', accent: '#78716c', pill: 'bg-stone-100 text-stone-600 border-stone-200' };
              const active = cat.id === activeCatId;
              const count  = (groups[cat.id] ?? []).length;
              return (
                <button key={cat.id} type="button" onClick={() => setActiveCatId(cat.id)}
                  className={cn(
                    'flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium px-3 py-2 rounded-t-lg border-b-2 transition-all flex-shrink-0',
                    active ? 'border-stone-900 text-stone-900 bg-stone-50' : 'border-transparent text-stone-500 hover:text-stone-700 hover:bg-stone-50',
                  )}>
                  <span className="text-sm">{meta.emoji}</span>
                  {cat.name}
                  {count > 0 && (
                    <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full border', active ? 'bg-stone-900 text-white border-stone-900' : meta.pill)}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="h-px bg-stone-100 -mx-6" />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2 text-stone-400">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-xs">Loading groups…</span>
            </div>
          ) : catGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-36 gap-3 text-stone-400">
              <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center text-xl">{activeCatMeta?.emoji}</div>
              <p className="text-sm text-stone-400">No groups yet for this category</p>
              <button type="button" onClick={addGroup}
                className="flex items-center gap-1.5 text-xs font-medium text-stone-600 border border-stone-200 px-3 py-1.5 rounded-lg hover:bg-stone-50 transition-colors">
                <Plus className="w-3.5 h-3.5" /> Add first group
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {catGroups.map(g => {
                const isDeleting = deletingIds.has(g.id);
                return (
                  <div key={g.id}
                    className={cn(
                      'group relative border border-stone-200 rounded-xl bg-white overflow-hidden transition-all duration-200',
                      isDeleting ? 'opacity-40 pointer-events-none' : 'hover:border-stone-300 hover:shadow-sm',
                    )}>
                    <div className="h-1 w-full" style={{ background: g.color }} />
                    <div className="p-4 space-y-3">
                      <button type="button" onClick={() => removeGroup(g.id)} disabled={isDeleting}
                        className="absolute top-3 right-3 w-6 h-6 rounded-md flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all disabled:cursor-not-allowed"
                        title="Delete group">
                        {isDeleting ? <Loader2 className="w-3 h-3 animate-spin text-stone-400" /> : <X className="w-3.5 h-3.5" />}
                      </button>

                      {/* Name row */}
                      <div className="flex items-center gap-2 pr-6">
                        <button type="button" title="Change color"
                          onClick={() => {
                            const idx = GROUP_COLORS.indexOf(g.color);
                            updateGroup(g.id, 'color', GROUP_COLORS[(idx + 1) % GROUP_COLORS.length]);
                          }}
                          className="w-3 h-3 rounded-full flex-shrink-0 ring-2 ring-white shadow-sm hover:scale-125 transition-transform"
                          style={{ background: g.color }} />
                        <input value={g.name} onChange={e => updateGroup(g.id, 'name', e.target.value)}
                          placeholder="New Group"
                          className="flex-1 min-w-0 font-semibold text-[13px] text-stone-800 placeholder:text-stone-400 placeholder:font-normal bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-stone-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-100 rounded-md px-2 py-1 transition-all" />
                        <span className="text-[9px] font-mono bg-stone-100 text-stone-500 px-1.5 py-0.5 rounded flex-shrink-0">{g.code}</span>
                      </div>

                      {/* Description */}
                      <input value={g.description} onChange={e => updateGroup(g.id, 'description', e.target.value)}
                        placeholder="Add a description…"
                        className="w-full text-[11px] text-stone-600 placeholder:text-stone-400 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-stone-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-100 rounded-md px-2 py-1.5 transition-all" />

                      {/* Category-specific fields */}
                      <CategoryMarginFields catName={activeCat?.name ?? ''} group={g} onUpdate={(key, val) => updateGroup(g.id, key, val)} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-stone-100 bg-stone-50/60 flex-shrink-0">
          <div className="flex flex-col gap-1">
            <button type="button" onClick={addGroup} disabled={!activeCatId}
              className="flex items-center gap-1.5 text-[12px] font-medium text-stone-600 border border-stone-200 bg-white px-3.5 py-2 rounded-lg hover:bg-stone-50 hover:border-stone-300 transition-all shadow-sm disabled:opacity-40 disabled:cursor-not-allowed">
              <Plus className="w-3.5 h-3.5" /> Add Group
            </button>
            {saveError && <p className="text-[11px] text-red-500 max-w-xs leading-snug">{saveError}</p>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose}
              className="text-[12px] font-medium text-stone-500 px-4 py-2 rounded-lg hover:bg-stone-100 transition-colors">
              Cancel
            </button>
            <button type="button" onClick={saveAll} disabled={saving || deletingIds.size > 0}
              className="flex items-center gap-2 bg-stone-900 hover:bg-stone-700 text-white text-[12px] font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-40 shadow-sm">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}