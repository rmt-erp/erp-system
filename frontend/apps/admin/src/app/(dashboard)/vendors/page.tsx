'use client';

import { useState, useEffect, useMemo } from 'react';
import { Plus, List, Users2, Search, Building2, Mail, Phone, MapPin, StickyNote } from 'lucide-react';
import { Button }   from '@/components/ui/button';
import { Input }    from '@/components/ui/input';
import { cn }       from '@/lib/utils';
import { vendorApi } from '@/lib/api/vendorApi';
import type { Vendor, CategoryStat } from '../../types/vendor';
// import { AddVendorDialog } from '@/components/AddVendorDailog';

// ─────────────────────────────────────────────────────────────────────────────
// Category visual config  (emoji + tint)
// ─────────────────────────────────────────────────────────────────────────────
const CAT_META: Record<string, { emoji: string; bg: string; ring: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', bg: 'bg-sky-50',    ring: 'ring-sky-200' },
  'Transport':       { emoji: '🚐', bg: 'bg-emerald-50',ring: 'ring-emerald-200' },
  'Airline':         { emoji: '✈️', bg: 'bg-violet-50', ring: 'ring-violet-200' },
  'Guide / Staff':   { emoji: '🧭', bg: 'bg-orange-50', ring: 'ring-orange-200' },
  'DMC / Receptive': { emoji: '🌐', bg: 'bg-teal-50',   ring: 'ring-teal-200' },
  'Activity':        { emoji: '🎯', bg: 'bg-rose-50',   ring: 'ring-rose-200' },
  'Miscellaneous':   { emoji: '📦', bg: 'bg-stone-100', ring: 'ring-stone-200' },
};
const metaFor = (name: string) =>
  CAT_META[name] ?? { emoji: '🏢', bg: 'bg-stone-100', ring: 'ring-stone-200' };

// ─────────────────────────────────────────────────────────────────────────────
// Tier badge
// ─────────────────────────────────────────────────────────────────────────────
function TierBadge({ tier }: { tier: string }) {
  const s: Record<string, string> = {
    Primary:   'bg-blue-100  text-blue-700',
    Secondary: 'bg-amber-100 text-amber-700',
    Tertiary:  'bg-stone-100 text-stone-600',
  };
  return (
    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full leading-none', s[tier] ?? s.Tertiary)}>
      {tier}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Stars
// ─────────────────────────────────────────────────────────────────────────────
function Stars({ n }: { n: number | null }) {
  if (!n) return null;
  return (
    <span className="text-amber-400 text-[11px] leading-none tracking-tight">
      {'★'.repeat(n)}
      <span className="text-stone-200">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Vendor list row
// ─────────────────────────────────────────────────────────────────────────────
function VendorRow({
  vendor, selected, onClick,
}: { vendor: Vendor; selected: boolean; onClick: () => void }) {
  const meta = metaFor(vendor.category.name);
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-3 px-4 py-3 text-left border-b border-stone-100',
        'transition-colors duration-100 hover:bg-stone-50',
        selected && 'bg-stone-100 border-l-2 border-l-stone-500',
      )}
    >
      {/* Icon */}
      <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 select-none', meta.bg)}>
        {meta.emoji}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-stone-800 truncate leading-snug">{vendor.name}</p>
        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
          <span className="text-[10px] font-mono text-stone-400">{vendor.code}</span>
          {vendor.city && (
            <>
              <span className="text-stone-300 text-[10px]">·</span>
              <span className="text-[10px] text-stone-400">{vendor.city}</span>
            </>
          )}
          <Stars n={vendor.starRating} />
        </div>
      </div>

      {/* Badges */}
      <div className="flex flex-col items-end gap-1.5 shrink-0">
        <TierBadge tier={vendor.tier} />
        <span className={cn(
          'text-[10px] font-semibold leading-none',
          vendor.status === 'active' ? 'text-emerald-600' : 'text-red-500',
        )}>
          ● {vendor.status.toUpperCase()}
        </span>
      </div>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Stat card (overview grid)
// ─────────────────────────────────────────────────────────────────────────────
function StatCard({
  stat, onClick,
}: { stat: CategoryStat; onClick: () => void }) {
  const meta = metaFor(stat.categoryName);
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-xl p-5 flex flex-col items-center gap-2 transition-all duration-150',
        'hover:shadow-md hover:scale-[1.02] active:scale-100',
        meta.bg,
      )}
    >
      <span className="text-3xl select-none">{meta.emoji}</span>
      <span className="text-4xl font-bold text-stone-800 leading-none tabular-nums">
        {stat.count}
      </span>
      <span className="text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">
        {stat.categoryName}
      </span>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Vendor detail panel
// ─────────────────────────────────────────────────────────────────────────────
function VendorDetail({ vendor }: { vendor: Vendor }) {
  const meta = metaFor(vendor.category.name);

  const fields = [
    { icon: Building2, label: 'Category', value: vendor.category.name },
    { icon: MapPin,    label: 'City',     value: vendor.city ?? '—' },
    { icon: Mail,      label: 'Email',    value: vendor.email ?? '—' },
    { icon: Phone,     label: 'Phone',    value: vendor.phone ?? '—' },
  ];

  return (
    <div className="p-8 h-full flex flex-col gap-6 overflow-y-auto">
      {/* Header */}
      <div className="flex items-start gap-4">
        <div className={cn('w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shrink-0 select-none', meta.bg)}>
          {meta.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-semibold text-stone-800 leading-tight">{vendor.name}</h2>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-xs font-mono text-stone-400">{vendor.code}</span>
            {vendor.city && <span className="text-xs text-stone-400">· {vendor.city}</span>}
            <Stars n={vendor.starRating} />
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <TierBadge tier={vendor.tier} />
          <span className={cn(
            'text-[10px] font-semibold px-2 py-0.5 rounded-full leading-none',
            vendor.status === 'active'
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-red-100 text-red-600',
          )}>
            {vendor.status.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Info grid */}
      <div className="grid grid-cols-2 gap-3">
        {fields.map(({ icon: Icon, label, value }) => (
          <div key={label} className="bg-stone-50 rounded-xl p-4">
            <div className="flex items-center gap-1.5 mb-1">
              <Icon className="h-3.5 w-3.5 text-stone-400" />
              <p className="text-[10px] text-stone-400 uppercase tracking-wider font-semibold">
                {label}
              </p>
            </div>
            <p className="text-sm text-stone-700 font-medium truncate">{value}</p>
          </div>
        ))}
      </div>

      {/* Address */}
      {vendor.address && (
        <div className="bg-stone-50 rounded-xl p-4">
          <div className="flex items-center gap-1.5 mb-1">
            <MapPin className="h-3.5 w-3.5 text-stone-400" />
            <p className="text-[10px] text-stone-400 uppercase tracking-wider font-semibold">Address</p>
          </div>
          <p className="text-sm text-stone-700">{vendor.address}</p>
        </div>
      )}

      {/* Notes */}
      {vendor.notes && (
        <div className="bg-amber-50 rounded-xl p-4 border border-amber-100">
          <div className="flex items-center gap-1.5 mb-1">
            <StickyNote className="h-3.5 w-3.5 text-amber-500" />
            <p className="text-[10px] text-amber-600 uppercase tracking-wider font-semibold">Notes</p>
          </div>
          <p className="text-sm text-stone-700 whitespace-pre-wrap">{vendor.notes}</p>
        </div>
      )}

      {/* Meta */}
      <p className="text-[10px] text-stone-300 mt-auto">
        Added {new Date(vendor.createdAt).toLocaleDateString()}
        {' · '}Updated {new Date(vendor.updatedAt).toLocaleDateString()}
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Overview panel
// ─────────────────────────────────────────────────────────────────────────────
function OverviewPanel({
  stats, onCategoryClick,
}: { stats: CategoryStat[]; onCategoryClick: (id: string) => void }) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-10">
      <div className="text-center">
        <div className="text-6xl mb-4 select-none">🏢</div>
        <h2 className="text-3xl font-semibold text-stone-800 tracking-tight">
          Supplier Network Overview
        </h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto">
          Select a vendor from the list to view their profile, rates, and documents.
        </p>
      </div>

      {stats.length > 0 && (
        <div className="grid grid-cols-3 gap-4 w-full max-w-lg">
          {stats.map(stat => (
            <StatCard
              key={stat.categoryId}
              stat={stat}
              onClick={() => onCategoryClick(stat.categoryId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────
export default function VendorsPage() {
  const [vendors,          setVendors]          = useState<Vendor[]>([]);
  const [stats,            setStats]            = useState<CategoryStat[]>([]);
  const [search,           setSearch]           = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedVendor,   setSelectedVendor]   = useState<Vendor | null>(null);
  const [dialogOpen,       setDialogOpen]       = useState(false);
  const [loading,          setLoading]          = useState(true);

  const loadData = async () => {
    try {
      const [v, s] = await Promise.all([vendorApi.list(), vendorApi.stats()]);
      setVendors(v);
      setStats(s);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  // Rebuild category filter chips from live stats
  const chips = useMemo(() => {
    return [
      { id: null, label: 'All', count: vendors.length, emoji: null },
      ...stats.map(s => ({
        id:    s.categoryId,
        label: s.categoryName,
        count: s.count,
        emoji: metaFor(s.categoryName).emoji,
      })),
    ];
  }, [vendors.length, stats]);

  const filtered = useMemo(() => vendors.filter(v => {
    const matchCat    = !activeCategoryId || v.categoryId === activeCategoryId;
    const q           = search.toLowerCase();
    const matchSearch = !q ||
      v.name.toLowerCase().includes(q) ||
      v.code.toLowerCase().includes(q) ||
      (v.city ?? '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  }), [vendors, activeCategoryId, search]);

  return (
    <div className="flex flex-col h-screen bg-stone-100">
      {/* ── Top toolbar ── */}
      <div className="flex items-center gap-2.5 px-4 py-2.5 bg-stone-100 border-b border-stone-200">
        <Button
          size="sm"
          className="bg-stone-900 hover:bg-stone-700 text-white text-xs gap-1.5 h-8"
          onClick={() => setDialogOpen(true)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add New Vendor
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
          <List className="h-3.5 w-3.5" />
          Bulk
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
          <Users2 className="h-3.5 w-3.5" />
          Groups
        </Button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* ── Left pane ── */}
        <div className="w-[360px] shrink-0 flex flex-col border-r border-stone-200 bg-white">
          {/* Search */}
          <div className="px-3 pt-3 pb-2 border-b border-stone-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <Input
                className="pl-8 h-8 text-sm bg-stone-50 border-stone-200"
                placeholder="Search by name, code or city…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          {/* Category filter chips */}
          <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-stone-100">
            {chips.map(chip => {
              const active = chip.id === activeCategoryId;
              return (
                <button
                  key={chip.id ?? '__all__'}
                  onClick={() => { setActiveCategoryId(chip.id); setSelectedVendor(null); }}
                  className={cn(
                    'flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full',
                    'border transition-colors duration-100',
                    active
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50',
                  )}
                >
                  {chip.emoji && <span className="text-xs">{chip.emoji}</span>}
                  {chip.label} {chip.count}
                </button>
              );
            })}
          </div>

          {/* Vendor list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-24 text-stone-400 text-sm">
                Loading…
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex items-center justify-center h-24 text-stone-400 text-sm">
                No vendors found
              </div>
            ) : filtered.map(v => (
              <VendorRow
                key={v.id}
                vendor={v}
                selected={selectedVendor?.id === v.id}
                onClick={() => setSelectedVendor(v)}
              />
            ))}
          </div>
        </div>

        {/* ── Right pane ── */}
        <div className="flex-1 overflow-y-auto bg-stone-50">
          {selectedVendor
            ? <VendorDetail vendor={selectedVendor} />
            : <OverviewPanel
                stats={stats}
                onCategoryClick={id => {
                  setActiveCategoryId(id);
                  setSelectedVendor(null);
                }}
              />
          }
        </div>
      </div>

      {/* <AddVendorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={loadData}
      /> */}
    </div>
  );
}