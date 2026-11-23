'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { useRouter } from 'next/navigation';
import {
  Plus, List, Users2, Search, Building2,
  Star, Truck, Plane,
  Globe, Compass, Package, Hotel, Activity,
  ArrowUpRight, Network,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, fetchVendorCategories } from '@/lib/api/vendorApi';
import type { Vendor, VendorCategory, CategoryStat } from '../../../types/vendor';
import { AddVendorDialog } from '@/components/AddVendorDailog';
import VendorDetailPage from './VendorDetailPage';
import { VendorPartnerGroupsModal } from '../components/VendorPartnerGroup';
import { Can } from '@/components/can';
import { usePermission } from '@/hooks/use-permission';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

// ── Category icons ─────────────────────────────────────────────────────────
const CAT_ICON: Record<string, React.ElementType> = {
  'Hotel / Lodge':   Hotel,
  'Transport':       Truck,
  'Airline':         Plane,
  'Guide / Staff':   Compass,
  'DMC / Receptive': Globe,
  'Activity Supplier':        Activity,
  'Partner Inbound': Globe,
  'Miscellaneous':   Package,
};

const CAT_COLOR: Record<string, { text: string; bg: string; border: string; dot: string }> = {
  'Hotel / Lodge':   { text: 'text-sky-600',     bg: 'bg-sky-50',     border: 'border-sky-100',    dot: 'bg-sky-400'    },
  'Transport':       { text: 'text-teal-600',    bg: 'bg-teal-50',    border: 'border-teal-100',   dot: 'bg-teal-400'   },
  'Airline':         { text: 'text-indigo-600',  bg: 'bg-indigo-50',  border: 'border-indigo-100', dot: 'bg-indigo-400' },
  'Guide / Staff':   { text: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-100',  dot: 'bg-amber-400'  },
  'DMC / Receptive': { text: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-100',dot: 'bg-emerald-400'},
  'Activity Supplier':        { text: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-100',   dot: 'bg-rose-400'   },
  'Partner Inbound': { text: 'text-violet-600',  bg: 'bg-violet-50',  border: 'border-violet-100', dot: 'bg-violet-400' },
  'Miscellaneous':   { text: 'text-slate-500',   bg: 'bg-slate-50',   border: 'border-slate-100',  dot: 'bg-slate-400'  },
};

const colorFor = (name: string) =>
  CAT_COLOR[name] ?? { text: 'text-slate-500', bg: 'bg-slate-50', border: 'border-slate-100', dot: 'bg-slate-400' };

// ── Status config ──────────────────────────────────────────────────────────
const STATUS: Record<string, { dot: string; label: string; text: string }> = {
  active:   { dot: 'bg-emerald-400', label: 'Active',   text: 'text-emerald-700' },
  inactive: { dot: 'bg-slate-300',   label: 'Inactive', text: 'text-slate-500'   },
  pending:  { dot: 'bg-amber-400',   label: 'Pending',  text: 'text-amber-700'   },
};

// ── Star rating ────────────────────────────────────────────────────────────
function StarRating({ n }: { n: number | null }) {
  if (!n) return null;
  return (
    <span className="flex items-center gap-px">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={cn('w-2.5 h-2.5', i < n ? 'fill-amber-400 text-amber-400' : 'fill-slate-200 text-slate-200')} />
      ))}
    </span>
  );
}

// ── Tier badge ─────────────────────────────────────────────────────────────
function TierBadge({ tier }: { tier: string }) {
  const s: Record<string, string> = {
    Primary:   'bg-slate-100 text-slate-700 border-slate-200',
    Secondary: 'bg-slate-50 text-slate-500 border-slate-100',
    Tertiary:  'bg-white text-slate-400 border-slate-100',
  };
  return (
    <span className={cn('text-[9px] font-semibold uppercase tracking-widest px-1.5 py-0.5 rounded border', s[tier] ?? s.Tertiary)}>
      {tier}
    </span>
  );
}

// ── Vendor row ─────────────────────────────────────────────────────────────
function VendorRow({ vendor, selected, checked, bulkMode, onSelect, onCheck }: {
  vendor: Vendor; selected: boolean; checked: boolean; bulkMode: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const col  = colorFor(vendor.category?.name ?? '');
  const Icon = CAT_ICON[vendor.category?.name ?? ''] ?? Building2;
  const stat = STATUS[vendor.status] ?? STATUS.pending;

  return (
    <div className={cn(
      'group flex items-center border-b border-slate-100 transition-all duration-100',
      selected ? 'bg-green-50 border-l-2 border-l-emerald-400' : 'hover:bg-green-50/80',
      checked && !selected && 'bg-blue-50/40',
    )}>
      {bulkMode && (
        <div className="pl-4 pr-2 flex-shrink-0">
          <input
            type="checkbox" checked={checked}
            onChange={e => onCheck(e.target.checked)}
            className="w-4 h-4 accent-emerald-600 cursor-pointer rounded"
          />
        </div>
      )}
      <button onClick={onSelect} className="flex-1 flex items-center gap-3 px-4 py-3 text-left min-w-0">
        <div className={cn('w-8 h-8 rounded-lg border flex items-center justify-center shrink-0', col.bg, col.border)}>
          <Icon className={cn('w-3.5 h-3.5', col.text)} />
        </div>
        <div className="flex-1 min-w-0">
          <p className={cn('text-sm font-medium truncate leading-snug', selected ? 'text-slate-900' : 'text-slate-800')}>
            {vendor.name}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] font-mono text-slate-400">{vendor.code}</span>
            {vendor.city && (
              <>
                <span className="text-slate-200">·</span>
                <span className="text-[10px] text-slate-400">{vendor.city}</span>
              </>
            )}
            <StarRating n={vendor.starRating} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <TierBadge tier={vendor.tier} />
          <div className="flex items-center gap-1">
            <span className={cn('w-1.5 h-1.5 rounded-full', stat.dot)} />
            <span className={cn('text-[10px] font-medium', stat.text)}>{stat.label}</span>
          </div>
        </div>
      </button>
    </div>
  );
}

// ── Stat card ──────────────────────────────────────────────────────────────
function StatCard({ category, count, onClick }: {
  category: VendorCategory; count: number; onClick: () => void;
}) {
  const col  = colorFor(category.name);
  const Icon = CAT_ICON[category.name] ?? Building2;
  return (
    <button
      onClick={onClick}
      className="group flex flex-col items-start p-4 bg-white border border-slate-100 rounded-xl hover:border-slate-200 hover:shadow-sm transition-all text-left"
    >
      <div className={cn('w-9 h-9 rounded-lg border flex items-center justify-center mb-3', col.bg, col.border)}>
        <Icon className={cn('w-4 h-4', col.text)} />
      </div>
      <span className="text-2xl font-semibold text-slate-800 leading-none tabular-nums mb-1">{count}</span>
      <span className="text-[11px] font-medium text-slate-500">{category.name}</span>
      <div className="flex items-center gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <span className="text-[10px] text-emerald-600 font-medium">View all</span>
        <ArrowUpRight className="w-3 h-3 text-emerald-500" />
      </div>
    </button>
  );
}

// ── Overview panel ─────────────────────────────────────────────────────────
function OverviewPanel({ categories, countMap, total, onCategoryClick }: {
  categories: VendorCategory[]; countMap: Map<string, number>; total: number; onCategoryClick: (id: string) => void;
}) {
  return (
    <div className="h-full flex flex-col p-8 gap-8">
      <div className="flex items-start justify-between pb-6 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center">
              <Network className="w-4 h-4 text-emerald-600" />
            </div>
            <h2 className="text-lg font-semibold text-slate-800">Vendor Network</h2>
          </div>
          <p className="text-sm text-slate-400 max-w-sm">
            Select a vendor from the list to view their profile, rates, and documents.
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-semibold text-slate-800 tabular-nums">{total}</p>
          <p className="text-xs text-slate-400 font-medium mt-0.5">Total vendors</p>
        </div>
      </div>
      {categories.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-4">By Category</p>
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
            {categories.map(cat => (
              <StatCard
                key={cat.id}
                category={cat}
                count={countMap.get(cat.id) ?? 0}
                onClick={() => onCategoryClick(cat.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Bulk action bar ────────────────────────────────────────────────────────
function BulkBar({ count, onStatus, onGroup, onPriority, onDelete, onExit }: {
  count: number; onStatus: () => void; onGroup: () => void;
  onPriority: () => void; onDelete: () => void; onExit: () => void;
}) {
  return (
    <div className="flex items-center gap-1 px-1 py-2.5 rounded-md">
      <span className="text-slate-700 text-xs font-semibold mr-1">{count}</span>
      <Can permission="vendors.edit">
        {[
          { label: 'Status',   fn: onStatus   },
          { label: 'Group',    fn: onGroup    },
          { label: 'Priority', fn: onPriority },
        ].map(a => (
          <button key={a.label} onClick={a.fn}
            className="text-[11px] px-2.5 py-1.5 rounded-md bg-white border border-slate-200 text-slate-600 hover:border-slate-300 font-medium transition-colors">
            {a.label}
          </button>
        ))}
      </Can>
      <Can permission="vendors.delete">
        <button onClick={onDelete}
          className="text-[11px] px-2.5 py-1.5 rounded-md bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 font-medium transition-colors">
          Delete
        </button>
      </Can>
      <div className="flex-1" />
      <button onClick={onExit}
        className="text-[11px] px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100 font-medium transition-colors">
        Exit
      </button>
    </div>
  );
}

// ── Constants ──────────────────────────────────────────────────────────────
const PAGE_LIMIT = 50;
const ALLOWED_CATS = ['Hotel / Lodge', 'Transport', 'Airline', 'Activity Supplier', 'Partner Inbound'];

// ── Main page ──────────────────────────────────────────────────────────────
export default function VendorsPage() {
  const router = useRouter();
  const { selectedFyId, setSelectedFyId } = useFiscalYear();

  const canView   = usePermission('vendors.view');
  const canCreate = usePermission('vendors.create');
  const canEdit   = usePermission('vendors.edit');
  const canDelete = usePermission('vendors.delete');
  

  // Data state
  const [vendors,          setVendors]          = useState<Vendor[]>([]);
  const [totalVendors,     setTotalVendors]      = useState(0);
  const [currentPage,      setCurrentPage]      = useState(1);
  const [hasMore,          setHasMore]          = useState(false);
  const [loadingMore,      setLoadingMore]      = useState(false);
  const [categories,       setCategories]       = useState<VendorCategory[]>([]);
  const [stats,            setStats]            = useState<CategoryStat[]>([]);

  // UI state
  const [search,           setSearch]           = useState('');
  const [debouncedSearch,  setDebouncedSearch]  = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedVendor,   setSelectedVendor]   = useState<Vendor | null>(null);
  const [dialogOpen,       setDialogOpen]       = useState(false);
  const [groupsOpen,       setGroupsOpen]       = useState(false);
  const [loading,          setLoading]          = useState(true);
  const [bulkMode,         setBulkMode]         = useState(false);
  const [checkedIds,       setCheckedIds]       = useState<Set<string>>(new Set());

  const listRef = useRef<HTMLDivElement>(null);

  // ── Debounce search input (300 ms) ────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // ── Build query params ────────────────────────────────────────────────────
  const buildQuery = useCallback((page: number, fyId?: string | null) => ({
    page,
    limit: PAGE_LIMIT,
    ...(fyId              ? { fiscalYearId: fyId }              : {}),
    ...(activeCategoryId  ? { categoryId: activeCategoryId }   : {}),
    ...(debouncedSearch   ? { search: debouncedSearch }        : {}),
  }), [activeCategoryId, debouncedSearch]);

  // ── Initial / filter-change load (replaces list) ──────────────────────────
  const loadPage1 = useCallback(async (fyId?: string | null) => {
    setLoading(true);
    setVendors([]);
    setCurrentPage(1);
    try {
      const [res, s, cats] = await Promise.all([
        vendorApi.list(buildQuery(1, fyId)),
        vendorApi.stats(),
        fetchVendorCategories(),
      ]);
      setVendors(res.data);
      setTotalVendors(res.total);
      setHasMore(res.data.length < res.total);
      setCurrentPage(1);
      setStats(s);
      setCategories(cats.filter((c: any) => c.isActive && ALLOWED_CATS.includes(c.name)));
      setSelectedVendor(prev => prev ? (res.data.find((x: any) => x.id === prev.id) ?? prev) : null);
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  // ── Re-fetch page 1 when fiscal year, category filter, or debounced search changes ──
  useEffect(() => {
    loadPage1(selectedFyId);
  }, [selectedFyId, activeCategoryId, debouncedSearch]);

  // ── Load next page on scroll ──────────────────────────────────────────────
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;

    const onScroll = async () => {
      if (loadingMore || !hasMore) return;
      if (el.scrollTop + el.clientHeight < el.scrollHeight - 100) return;

      setLoadingMore(true);
      const nextPage = currentPage + 1;
      try {
        const res = await vendorApi.list(buildQuery(nextPage, selectedFyId));
        setVendors(prev => {
          // Deduplicate by id in case of concurrent calls
          const existingIds = new Set(prev.map(v => v.id));
          const fresh = res.data.filter((v: Vendor) => !existingIds.has(v.id));
          return [...prev, ...fresh];
        });
        setTotalVendors(res.total);
        setCurrentPage(nextPage);
        setHasMore(vendors.length + res.data.length < res.total);
      } finally {
        setLoadingMore(false);
      }
    };

    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, [loadingMore, hasMore, currentPage, selectedFyId, buildQuery, vendors.length]);

  // ── Stats-derived data ────────────────────────────────────────────────────
  const countMap = useMemo(() => new Map(stats.map(s => [s.categoryId, s.count])), [stats]);

  const chips = useMemo(() => [
    { id: null,  label: 'All', count: totalVendors },
    ...categories.map(cat => ({ id: cat.id, label: cat.name, count: countMap.get(cat.id) ?? 0 })),
  ], [totalVendors, categories, countMap]);

  // ── Bulk actions ──────────────────────────────────────────────────────────
  const allChecked = vendors.length > 0 && vendors.every(v => checkedIds.has(v.id));
  const toggleAll  = () => allChecked
    ? setCheckedIds(new Set())
    : setCheckedIds(new Set(vendors.map(v => v.id)));
  const toggleOne  = (id: string, val: boolean) => {
    const n = new Set(checkedIds);
    val ? n.add(id) : n.delete(id);
    setCheckedIds(n);
  };
  const exitBulk = () => { setBulkMode(false); setCheckedIds(new Set()); };

  const handleBulkDelete = async () => {
    if (!canDelete) return;
    if (!window.confirm(`Delete ${checkedIds.size} vendors?`)) return;
    await Promise.all([...checkedIds].map(id => vendorApi.remove(id)));
    exitBulk();
    loadPage1(selectedFyId);
  };

  const handleBulkStatus = async () => {
    if (!canEdit) return;
    const status = window.prompt('Set status (active/inactive/pending):');
    if (!status) return;
    await Promise.all([...checkedIds].map(id => vendorApi.update(id, { status: status as any })));
    exitBulk();
    loadPage1(selectedFyId);
  };

  if (!canView) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 p-8">
        <AccessDeniedFallback mode="inline" action="view vendors" />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-50 font-sans">
      {/* ── Left sidebar ── */}
      <div className="w-[340px] shrink-0 flex flex-col border-r border-slate-100 bg-white shadow-sm">

        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100">
          <div className="flex items-center gap-2 mb-3 mt-3">
            <div className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center">
              <Building2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <span className="text-sm font-semibold text-slate-800">Vendor Master</span>
          </div>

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
            <div className="flex items-center gap-1.5">
              <Can permission="vendors.create">
                <button
                  onClick={() => router.push('/vendors/add')}
                  className="flex items-center gap-1.5 h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" /> Vendor
                </button>
              </Can>
              <Can permission="vendors.delete">
                <button
                  onClick={() => bulkMode ? exitBulk() : setBulkMode(true)}
                  className={cn(
                    'flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors',
                    bulkMode
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </Can>
              <button
                onClick={() => setGroupsOpen(true)}
                className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 transition-colors"
              >
                <Users2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Search */}
        <div className="px-3 pt-3 pb-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="w-full h-8 pl-8 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-300 focus:bg-white placeholder:text-slate-400 transition-colors"
              placeholder="Search name, code, city…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Category chips */}
        <div className="flex flex-wrap gap-1 px-3 py-2 border-b border-slate-100">
          {chips.map(chip => {
            const active = chip.id === activeCategoryId;
            return (
              <button
                key={chip.id ?? '__all__'}
                onClick={() => { setActiveCategoryId(chip.id); setSelectedVendor(null); }}
                className={cn(
                  'flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border transition-all',
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                {chip.label}
                <span className={cn('text-[9px] tabular-nums', active ? 'text-emerald-100' : 'text-slate-400')}>
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bulk select-all */}
        {bulkMode && vendors.length > 0 && (
          <div className="flex items-center gap-3 px-3 py-2 bg-slate-50 border-b border-slate-100">
            <input type="checkbox" checked={allChecked} onChange={toggleAll}
              className="w-4 h-4 accent-emerald-600 cursor-pointer rounded" />
            <span className="text-xs text-slate-500 font-medium">Select all ({vendors.length} loaded)</span>
          </div>
        )}

        {/* Vendor list */}
        <div ref={listRef} className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="space-y-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 animate-pulse">
                  <div className="w-8 h-8 rounded-lg bg-slate-100" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 bg-slate-100 rounded w-3/4" />
                    <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : vendors.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2 text-slate-400">
              <Search className="w-5 h-5" />
              <span className="text-xs font-medium">No vendors found</span>
            </div>
          ) : (
            <>
              {vendors.map(v => (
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
              {loadingMore && (
                <div className="flex items-center justify-center py-4 gap-2 text-[11px] text-slate-400">
                  <div className="w-3 h-3 rounded-full border-2 border-slate-300 border-t-emerald-500 animate-spin" />
                  Loading more…
                </div>
              )}
              {!loadingMore && !hasMore && vendors.length > 0 && (
                <div className="flex items-center justify-center py-3 text-[10px] text-slate-300">
                  All {totalVendors} vendors loaded
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer count */}
        <div className="border-t border-slate-100 px-4 py-2">
          <p className="text-[10px] text-slate-400 font-medium">
            {vendors.length} of {totalVendors} vendors
          </p>
        </div>
      </div>

      {/* ── Right pane ── */}
      <div className="flex-1 overflow-y-auto bg-slate-50">
        {selectedVendor
          ? <VendorDetailPage vendorId={selectedVendor.id} />
          : <OverviewPanel
              categories={categories}
              countMap={countMap}
              total={totalVendors}
              onCategoryClick={id => { setActiveCategoryId(id); setSelectedVendor(null); }}
            />
        }
      </div>

      <AddVendorDialog open={dialogOpen} onOpenChange={setDialogOpen} onSuccess={() => loadPage1(selectedFyId)} />
      <VendorPartnerGroupsModal open={groupsOpen} onClose={() => setGroupsOpen(false)} categories={categories} />
    </div>
  );
}