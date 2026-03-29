'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, List, Users2, Search, Building2, Mail, Phone, MapPin, StickyNote, Trash2, Tag, Star, Calendar, CreditCard, Banknote, AlertTriangle, FileText, ShoppingCart, BarChart3, Clock, DollarSign } from 'lucide-react';
import { Button }   from '@/components/ui/button';
import { Input }    from '@/components/ui/input';
import { cn }       from '@/lib/utils';
import { vendorApi, fetchVendorCategories, partnerGroupApi } from '@/lib/api/vendorApi';
import type { Vendor, VendorCategory, CategoryStat } from '../../../types/vendor';
import { AddVendorDialog } from '@/components/AddVendorDailog';
import { PartnerGroupsModal } from '@/components/PartnerGroupsModal';
import VendorDetailPage from './VendorDetailPage';

const CAT_META: Record<string, { emoji: string; bg: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', bg: 'bg-sky-50' },
  'Transport':       { emoji: '🚐', bg: 'bg-emerald-50' },
  'Airline':         { emoji: '✈️', bg: 'bg-violet-50' },
  'Guide / Staff':   { emoji: '🧭', bg: 'bg-orange-50' },
  'DMC / Receptive': { emoji: '🌐', bg: 'bg-teal-50' },
  'Activity':        { emoji: '🎯', bg: 'bg-rose-50' },
  'Miscellaneous':   { emoji: '📦', bg: 'bg-stone-100' },
};
const metaFor = (name: string) =>
  CAT_META[name] ?? { emoji: '🏢', bg: 'bg-stone-100' };

function TierBadge({ tier }: { tier: string }) {
  const s: Record<string, string> = {
    Primary:   'bg-blue-100 text-blue-700',
    Secondary: 'bg-amber-100 text-amber-700',
    Tertiary:  'bg-stone-100 text-stone-600',
  };
  return <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full leading-none', s[tier] ?? s.Tertiary)}>{tier}</span>;
}

function Stars({ n }: { n: number | null }) {
  if (!n) return null;
  return (
    <span className="text-amber-400 text-[11px] leading-none tracking-tight">
      {'★'.repeat(n)}<span className="text-stone-200">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

// ── Vendor row with checkbox for bulk ────────────────────────────────────────
function VendorRow({ vendor, selected, checked, bulkMode, onSelect, onCheck }: {
  vendor: Vendor; selected: boolean; checked: boolean; bulkMode: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const meta = metaFor(vendor.category?.name ?? '');
  return (
    <div className={cn(
      'flex items-center gap-0 border-b border-stone-100 transition-colors hover:bg-stone-50',
      selected && 'bg-stone-100 border-l-2 border-l-stone-500',
      checked  && 'bg-blue-50',
    )}>
      {bulkMode && (
        <div className="px-3 py-3 flex-shrink-0">
          <input type="checkbox" checked={checked} onChange={e => onCheck(e.target.checked)}
            className="w-4 h-4 accent-stone-900 cursor-pointer rounded" />
        </div>
      )}
      <button onClick={onSelect} className="flex-1 flex items-center gap-3 px-2 py-3 text-left min-w-0">
        <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 select-none', meta.bg)}>
          {meta.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-stone-800 truncate leading-snug">{vendor.name}</p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[10px] font-mono text-stone-400">{vendor.code}</span>
            {vendor.city && <><span className="text-stone-300 text-[10px]">·</span><span className="text-[10px] text-stone-400">{vendor.city}</span></>}
            <Stars n={vendor.starRating} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <TierBadge tier={vendor.tier} />
          <span className={cn('text-[10px] font-semibold leading-none', vendor.status === 'active' ? 'text-emerald-600' : 'text-red-500')}>
            ● {vendor.status.toUpperCase()}
          </span>
        </div>
      </button>
    </div>
  );
}

function StatCard({ category, count, onClick }: { category: VendorCategory; count: number; onClick: () => void }) {
  const meta = metaFor(category.name);
  return (
    <button onClick={onClick} className={cn('rounded-xl p-5 flex flex-col items-center gap-2 transition-all hover:shadow-md hover:scale-[1.02] active:scale-100', meta.bg)}>
      <span className="text-3xl select-none">{meta.emoji}</span>
      <span className="text-4xl font-bold text-stone-800 leading-none tabular-nums">{count}</span>
      <span className="text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">{category.name}</span>
    </button>
  );
}

// ── Info row helper ──────────────────────────────────────────────────────────
function InfoRow({ label, value, valueClass }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between py-2.5 border-b border-stone-100 last:border-0">
      <span className="text-sm text-stone-500 flex-shrink-0 w-40">{label}</span>
      <span className={cn("text-sm text-right font-medium text-stone-800 flex-1", valueClass)}>{value}</span>
    </div>
  );
}

function OverviewPanel({ categories, countMap, onCategoryClick }: {
  categories: VendorCategory[]; countMap: Map<string,number>; onCategoryClick: (id:string)=>void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-10">
      <div className="text-center">
        <div className="text-6xl mb-4 select-none">🏢</div>
        <h2 className="text-3xl font-semibold text-stone-800 tracking-tight">Supplier Network Overview</h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto">Select a vendor from the list to view their profile, rates, and documents.</p>
      </div>
      {categories.length > 0 && (
        <div className="grid grid-cols-3 gap-4 w-full max-w-lg">
          {categories.map(cat => (
            <StatCard key={cat.id} category={cat} count={countMap.get(cat.id) ?? 0} onClick={() => onCategoryClick(cat.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Bulk action bar
// ─────────────────────────────────────────────────────────────────────────────
function BulkBar({ count, onStatus, onGroup, onPriority, onDelete, onExit }: {
  count: number;
  onStatus: () => void;
  onGroup: () => void;
  onPriority: () => void;
  onDelete: () => void;
  onExit: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-900 border-b border-stone-200">
      <span className="text-white text-sm font-semibold mr-1">{count} selected</span>
      <button onClick={onStatus}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        🚀 Status
      </button>
      <button onClick={onGroup}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        ⇄ Group
      </button>
      <button onClick={onPriority}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        ⭐ Priority
      </button>
      <button onClick={onDelete}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-red-500/80 text-white hover:bg-red-500 transition-colors">
        🗑 Delete
      </button>
      <div className="flex-1" />
      <button onClick={onExit}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-white/30 text-white hover:bg-white/10 transition-colors">
        ✕ Exit
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────
export default function VendorsPage() {
  const router = useRouter();
  const [vendors,          setVendors]          = useState<Vendor[]>([]);
  const [categories,       setCategories]       = useState<VendorCategory[]>([]);
  const [stats,            setStats]            = useState<CategoryStat[]>([]);
  const [search,           setSearch]           = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedVendor,   setSelectedVendor]   = useState<Vendor | null>(null);
  const [dialogOpen,       setDialogOpen]       = useState(false);
  const [groupsOpen,       setGroupsOpen]       = useState(false);
  const [loading,          setLoading]          = useState(true);
  const [bulkMode,         setBulkMode]         = useState(false);
  const [checkedIds,       setCheckedIds]       = useState<Set<string>>(new Set());

  const loadData = async () => {
    try {
      const [v, s, cats] = await Promise.all([vendorApi.list(), vendorApi.stats(), fetchVendorCategories()]);
      console.log(v);
      setVendors(v);
      setStats(s);
      setCategories(cats.filter((c: any) => c.isActive));
      // Sync selectedVendor from the fresh list so detail panel shows updated data
      setSelectedVendor(prev => prev ? (v.find((x: any) => x.id === prev.id) ?? prev) : null);
    } finally { setLoading(false); }
  };
  useEffect(() => { loadData(); }, []);

  const countMap = useMemo(() => new Map(stats.map(s => [s.categoryId, s.count])), [stats]);

  const chips = useMemo(() => [
    { id: null, label: 'All', count: vendors.length, emoji: null },
    ...categories.map(cat => ({ id: cat.id, label: cat.name, count: countMap.get(cat.id) ?? 0, emoji: metaFor(cat.name).emoji })),
  ], [vendors.length, categories, countMap]);

  const filtered = useMemo(() => vendors.filter(v => {
    const matchCat = !activeCategoryId || v.categoryId === activeCategoryId;
    const q = search.toLowerCase();
    const matchSearch = !q || v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q) || (v.city ?? '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  }), [vendors, activeCategoryId, search]);

  // Bulk helpers
  const allChecked = filtered.length > 0 && filtered.every(v => checkedIds.has(v.id));
  const toggleAll = () => {
    if (allChecked) setCheckedIds(new Set());
    else setCheckedIds(new Set(filtered.map(v => v.id)));
  };
  const toggleOne = (id: string, v: boolean) => {
    const next = new Set(checkedIds);
    v ? next.add(id) : next.delete(id);
    setCheckedIds(next);
  };
  const exitBulk = () => { setBulkMode(false); setCheckedIds(new Set()); };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${checkedIds.size} vendors?`)) return;
    await Promise.all([...checkedIds].map(id => vendorApi.remove(id)));
    exitBulk(); loadData();
  };

  const handleBulkStatus = async () => {
    const status = window.prompt('Set status (active/inactive/pending):');
    if (!status) return;
    await Promise.all([...checkedIds].map(id => vendorApi.update(id, { status: status as any })));
    exitBulk(); loadData();
  };

  return (
    <div className="flex h-screen bg-stone-100">
      {/* ── Left pane (toolbar lives here so it only spans sidebar width) ── */}
      <div className="w-[360px] shrink-0 flex flex-col border-r border-stone-200 bg-white">
        {/* ── Toolbar ── */}
        {bulkMode && checkedIds.size > 0 ? (
          <BulkBar
            count={checkedIds.size}
            onStatus={handleBulkStatus}
            onGroup={() => {}}
            onPriority={() => {}}
            onDelete={handleBulkDelete}
            onExit={exitBulk}
          />
        ) : (
          <div className="flex items-center gap-2 px-3 py-2.5 bg-white border-b border-stone-200 flex-shrink-0">
            <Button size="sm" className="bg-stone-900 hover:bg-stone-700 text-white text-xs gap-1.5 h-8 flex-1"
              onClick={() => router.push('/vendors/add')}>
              <Plus className="h-3.5 w-3.5" /> Add New Vendor
            </Button>
            <Button variant="outline" size="sm" className={cn("gap-1.5 h-8 text-xs px-2.5", bulkMode && "bg-stone-900 text-white hover:bg-stone-700")}
              onClick={() => bulkMode ? exitBulk() : setBulkMode(true)}>
              <List className="h-3.5 w-3.5" /> Bulk
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs px-2.5" onClick={() => setGroupsOpen(true)}>
              <Users2 className="h-3.5 w-3.5" /> Groups
            </Button>
          </div>
        )}
          <div className="px-3 pt-3 pb-2 border-b border-stone-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <Input className="pl-8 h-8 text-sm bg-stone-50 border-stone-200" placeholder="Search by name, code or city…"
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-stone-100">
            {chips.map(chip => {
              const active = chip.id === activeCategoryId;
              return (
                <button key={chip.id ?? '__all__'}
                  onClick={() => { setActiveCategoryId(chip.id); setSelectedVendor(null); }}
                  className={cn('flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full border transition-colors',
                    active ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50')}>
                  {chip.emoji && <span className="text-xs">{chip.emoji}</span>}
                  {chip.label} {chip.count}
                </button>
              );
            })}
          </div>

          {/* Select all row (bulk mode) */}
          {bulkMode && filtered.length > 0 && (
            <div className="flex items-center gap-3 px-3 py-2 bg-stone-50 border-b border-stone-100">
              <input type="checkbox" checked={allChecked} onChange={toggleAll}
                className="w-4 h-4 accent-stone-900 cursor-pointer rounded" />
              <span className="text-xs text-stone-500">Select all ({filtered.length})</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
            ) : filtered.length === 0 ? (
              <div className="flex items-center justify-center h-24 text-stone-400 text-sm">No vendors found</div>
            ) : filtered.map(v => (
              <VendorRow
                key={v.id}
                vendor={v}
                selected={selectedVendor?.id === v.id}
                checked={checkedIds.has(v.id)}
                bulkMode={bulkMode}
                onSelect={() => setSelectedVendor(v)}
                onCheck={(val) => toggleOne(v.id, val)}
              />
            ))}
          </div>
      </div>

      {/* ── Right pane ── */}
      <div className="flex-1 overflow-y-auto bg-stone-50">
        {selectedVendor
          ? <VendorDetailPage vendorId={selectedVendor.id} />
          : <OverviewPanel categories={categories} countMap={countMap}
              onCategoryClick={id => { setActiveCategoryId(id); setSelectedVendor(null); }} />
        }
      </div>

      <AddVendorDialog open={dialogOpen} onOpenChange={setDialogOpen} onSuccess={loadData} />
      <PartnerGroupsModal open={groupsOpen} onClose={() => setGroupsOpen(false)} categories={categories} />
    </div>
  );
}