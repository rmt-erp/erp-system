'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { useRouter } from 'next/navigation';
import {
  Plus, List, Search, Truck, Plane, Users, FileText, Activity,
  AlertCircle, UsersRound, ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  serviceApi,
  fetchServiceCategories,
  type Service,
} from '@/lib/api/serviceApi';
import ServiceDetailPage from './ServiceDetailPage';
import { ServicePartnerGroupsModal } from './components/ServicePartnerGroup';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { usePermission } from '@/hooks/use-permission';

const SERVICE_CATEGORIES = ['Transport', 'Airline', 'Guide / Staff', 'Permit', 'Activities'];

const CAT_META: Record<string, { icon: React.ElementType; accent: string }> = {
  Transport:       { icon: Truck,     accent: 'text-teal-600'   },
  Airline:         { icon: Plane,     accent: 'text-indigo-600' },
  'Guide / Staff': { icon: Users,     accent: 'text-amber-600'  },
  Permit:          { icon: FileText,  accent: 'text-rose-600'   },
  Activities:      { icon: Activity,  accent: 'text-violet-600' },
};

const CAT_BADGE: Record<string, string> = {
  Transport:       'bg-teal-50 text-teal-700 border-teal-200',
  Airline:         'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Guide / Staff': 'bg-amber-50 text-amber-700 border-amber-200',
  Permit:          'bg-rose-50 text-rose-700 border-rose-200',
  Activities:      'bg-violet-50 text-violet-700 border-violet-200',
};

const metaFor = (name: string) =>
  CAT_META[name] ?? { icon: Truck, accent: 'text-stone-400' };

interface ServiceCategory { id: string; name: string; isActive: boolean; }

function CategoryBadge({ name }: { name: string }) {
  return (
    <span className={cn(
      'inline-flex items-center text-[10px] font-semibold tracking-wide px-2 py-0.5 rounded border',
      CAT_BADGE[name] ?? 'bg-stone-50 text-stone-500 border-stone-200',
    )}>
      {name}
    </span>
  );
}

function ServiceRow({
  service, selected, checked, bulkMode, onSelect, onCheck,
}: {
  service: Service; selected: boolean; checked: boolean; bulkMode: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const meta = metaFor(service.category?.name ?? '');
  const Icon = meta.icon;

  return (
    <div className={cn(
      'flex items-center border-b border-stone-100 transition-colors',
      selected ? 'bg-blue-50 border-l-2 border-l-stone-900' : 'hover:bg-blue-50/60',
    )}>
      {bulkMode && (
        <div className="pl-4 pr-2 py-3 flex-shrink-0">
          <input
            type="checkbox"
            checked={checked}
            onChange={e => onCheck(e.target.checked)}
            className="w-4 h-4 accent-stone-900 cursor-pointer rounded"
          />
        </div>
      )}
      <button onClick={onSelect} className="flex-1 flex items-center gap-3 px-4 py-3 text-left min-w-0">
        <div className="w-8 h-8 rounded-lg border border-stone-200 flex items-center justify-center shrink-0 bg-white">
          <Icon className={cn('w-4 h-4', meta.accent)} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-stone-800 truncate">{service.name}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] font-mono text-stone-400">{service.code}</span>
            {service.category?.name && <CategoryBadge name={service.category.name} />}
          </div>
        </div>
        <div className={cn(
          'w-1.5 h-1.5 rounded-full shrink-0',
          service.status === 'active' ? 'bg-emerald-500' : 'bg-stone-300',
        )} />
      </button>
    </div>
  );
}

function StatCard({ category, count, onClick }: {
  category: ServiceCategory; count: number; onClick: () => void;
}) {
  const meta = metaFor(category.name);
  const Icon = meta.icon;
  return (
    <button
      onClick={onClick}
      className="group flex flex-col gap-3 p-5 rounded-xl border border-stone-200 bg-white hover:border-stone-300 hover:shadow-sm transition-all text-left"
    >
      <div className="flex items-center justify-between">
        <div className="w-9 h-9 rounded-lg border border-stone-100 bg-stone-50 flex items-center justify-center">
          <Icon className={cn('w-4 h-4', meta.accent)} />
        </div>
        <ChevronRight className="w-3.5 h-3.5 text-stone-300 group-hover:text-stone-500 transition-colors" />
      </div>
      <div>
        <p className="text-3xl font-semibold text-stone-900 tabular-nums">{count}</p>
        <p className="text-xs text-stone-500 mt-1">{category.name}</p>
      </div>
    </button>
  );
}

function OverviewPanel({ categories, countMap, total, onCategoryClick }: {
  categories:      ServiceCategory[];
  countMap:        Map<string, number>;
  total:           number;
  onCategoryClick: (id: string) => void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-8">
      <div className="text-center">
        <h2 className="text-2xl font-semibold text-stone-800">Service Network</h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto leading-relaxed">
          Manage transport, airline, guide, permit and activity services. Select a service to view its profile and pricing.
        </p>
        <p className="text-stone-300 text-xs mt-1 tabular-nums">{total} services total</p>
      </div>
      {categories.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 w-full max-w-3xl">
          {categories.map(cat => (
            <StatCard
              key={cat.id}
              category={cat}
              count={countMap.get(cat.id) ?? 0}
              onClick={() => onCategoryClick(cat.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function BulkBar({ count, onDelete, onExit }: {
  count: number; onDelete: () => void; onExit: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-900 border-b border-stone-700">
      <span className="text-white text-sm font-medium mr-1">{count} picked</span>
      <button
        onClick={onDelete}
        className="text-xs px-3 py-1.5 rounded-md bg-red-500 text-white hover:bg-red-600 transition-colors font-medium"
      >
        Delete
      </button>
      <div className="flex-1" />
      <button
        onClick={onExit}
        className="text-xs px-3 py-1.5 rounded-md border border-stone-600 text-stone-300 hover:bg-stone-800 transition-colors"
      >
        Cancel
      </button>
    </div>
  );
}

// ── Constants ──────────────────────────────────────────────────────────────
const PAGE_LIMIT = 50;

// ── Main page ──────────────────────────────────────────────────────────────
export default function ServiceMasterPage() {
  const router = useRouter();
  const { selectedFyId, setSelectedFyId } = useFiscalYear();
  const canCreate = usePermission('services.create');
  const canDelete = usePermission('services.delete');
  const canViewVendors = usePermission('vendors.view');

  // Data state
  const [services,         setServices]         = useState<Service[]>([]);
  const [totalServices,    setTotalServices]     = useState(0);
  const [currentPage,      setCurrentPage]      = useState(1);
  const [hasMore,          setHasMore]          = useState(false);
  const [loadingMore,      setLoadingMore]      = useState(false);
  const [categories,       setCategories]       = useState<ServiceCategory[]>([]);

  // UI state
  const [search,           setSearch]           = useState('');
  const [debouncedSearch,  setDebouncedSearch]  = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedService,  setSelectedService]  = useState<Service | null>(null);
  const [loading,          setLoading]          = useState(true);
  const [bulkMode,         setBulkMode]         = useState(false);
  const [checkedIds,       setCheckedIds]       = useState<Set<string>>(new Set());
  const [error,            setError]            = useState<string | null>(null);
  const [groupsOpen,       setGroupsOpen]       = useState(false);
  const [detailKey,        setDetailKey]        = useState(0);

  const listRef = useRef<HTMLDivElement>(null);

  // ── Debounce search input (300 ms) ────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // ── Airline category selected? (airlines are listed A–Z) ──────────────────
  const isAirlineActive = useMemo(
    () => categories.some(c => c.id === activeCategoryId && c.name === 'Airline'),
    [categories, activeCategoryId],
  );

  // ── Build query params ────────────────────────────────────────────────────
  const buildQuery = useCallback((page: number, fyId?: string | null) => ({
    page,
    limit: PAGE_LIMIT,
    ...(fyId             ? { fiscalYearId: fyId }             : {}),
    ...(activeCategoryId ? { categoryId: activeCategoryId }   : {}),
    ...(debouncedSearch  ? { search: debouncedSearch }        : {}),
    ...(isAirlineActive  ? { sort: 'name' }                   : {}),
  }), [activeCategoryId, debouncedSearch, isAirlineActive]);

  // ── Initial / filter-change load ──────────────────────────────────────────
  const loadPage1 = useCallback(async (fyId?: string | null) => {
    setLoading(true);
    setError(null);
    setServices([]);
    setCurrentPage(1);
    try {
      const [res, cats] = await Promise.all([
        serviceApi.list(buildQuery(1, fyId)),
        fetchServiceCategories(),
      ]);
      const serviceCats = (cats as ServiceCategory[])
        .filter(c => SERVICE_CATEGORIES.includes(c.name))
        .sort((a, b) => SERVICE_CATEGORIES.indexOf(a.name) - SERVICE_CATEGORIES.indexOf(b.name));
      const serviceCatIds = new Set(serviceCats.map(c => c.id));

      // Filter to service categories only (backend may return all)
      const filtered = res.data.filter((s: Service) => serviceCatIds.has(s.categoryId));

      setServices(filtered);
      setTotalServices(res.total);
      setHasMore(res.data.length < res.total);
      setCurrentPage(1);
      setCategories(serviceCats);
      setSelectedService(prev => prev ? (filtered.find((s: Service) => s.id === prev.id) ?? prev) : null);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load services.');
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
        const res = await serviceApi.list(buildQuery(nextPage, selectedFyId));
        setServices(prev => {
          const existingIds = new Set(prev.map(s => s.id));
          const fresh = res.data.filter((s: Service) => !existingIds.has(s.id));
          return [...prev, ...fresh];
        });
        setTotalServices(res.total);
        setCurrentPage(nextPage);
        setHasMore(services.length + res.data.length < res.total);
      } finally {
        setLoadingMore(false);
      }
    };

    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, [loadingMore, hasMore, currentPage, selectedFyId, buildQuery, services.length]);

  const handleGroupsClose = useCallback(async () => {
    setGroupsOpen(false);
    await loadPage1(selectedFyId);
    setDetailKey(k => k + 1);
  }, [loadPage1, selectedFyId]);

  // ── Stats (category counts from loaded + total from backend) ──────────────
  const countMap = useMemo(() =>
    categories.reduce((m, cat) => {
      m.set(cat.id, services.filter(s => s.categoryId === cat.id).length);
      return m;
    }, new Map<string, number>()),
  [services, categories]);

  const chips = useMemo(() => [
    { id: null, label: 'All', count: totalServices },
    ...categories.map(cat => ({
      id:    cat.id,
      label: cat.name,
      count: countMap.get(cat.id) ?? 0,
    })),
  ], [totalServices, categories, countMap]);

  // ── Bulk actions ──────────────────────────────────────────────────────────
  const allChecked = services.length > 0 && services.every(s => checkedIds.has(s.id));
  const toggleAll  = () => {
    if (allChecked) setCheckedIds(new Set());
    else setCheckedIds(new Set(services.map(s => s.id)));
  };
  const toggleOne = (id: string, val: boolean) => {
    const next = new Set(checkedIds);
    val ? next.add(id) : next.delete(id);
    setCheckedIds(next);
  };
  const exitBulk = () => { setBulkMode(false); setCheckedIds(new Set()); };

  const handleBulkDelete = async () => {
    if (!canDelete) return;
    if (!window.confirm(`Delete ${checkedIds.size} service(s)?`)) return;
    await Promise.all([...checkedIds].map(id => serviceApi.remove(id)));
    exitBulk();
    loadPage1(selectedFyId);
  };

  return (
    <Can
      permission="services.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-stone-50">
          <AccessDeniedFallback mode="inline" action="view services" />
        </div>
      }
    >
    <div className="flex h-screen bg-stone-50">
      {/* Sidebar */}
      <div className="w-72 shrink-0 flex flex-col border-r border-stone-200 bg-white">

        {/* Toolbar */}
        {bulkMode && checkedIds.size > 0 ? (
          <Can permission="services.delete" fallback={<BulkBar count={checkedIds.size} onDelete={exitBulk} onExit={exitBulk} />}>
            <BulkBar count={checkedIds.size} onDelete={handleBulkDelete} onExit={exitBulk} />
          </Can>
        ) : (
          <div className="flex items-center gap-2 px-3 py-3 border-b border-stone-100">
            <Can permission="services.create">
              <Button
                size="sm"
                className="inline-flex items-center bg-blue-900 hover:bg-blue-700 text-white text-xs gap-1.5 h-8 shadow-none rounded-xl transition-colors"
                onClick={() => router.push('/services/add')}
              >
                <Plus className="h-3.5 w-3.5" />
                service
              </Button>
            </Can>
            <Can permission="services.delete">
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  'gap-1.5 h-8 text-xs px-2.5 shadow-none border-stone-200 rounded-md',
                  bulkMode && 'bg-stone-300 hover:bg-stone-300',
                )}
                onClick={() => bulkMode ? exitBulk() : setBulkMode(true)}
              >
                <List className="h-3.5 w-3.5" />
              </Button>
            </Can>
            <Can permission="vendors.view">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 h-8 text-xs px-2.5 shadow-none border-stone-200 rounded-md"
                onClick={() => setGroupsOpen(true)}
              >
                <UsersRound className="h-3.5 w-3.5" />
              </Button>
            </Can>
          </div>
        )}

        {/* Search */}
        <div className="px-3 py-2.5 border-b border-stone-100">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <Input
              className="pl-8 h-8 text-sm bg-stone-50 border-stone-200 focus-visible:ring-1 focus-visible:ring-stone-400 shadow-none"
              placeholder="Search by name, code or group…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Category chips */}
        <div className="flex flex-wrap gap-1.5 px-3 py-2.5 border-b border-stone-100">
          {chips.map(chip => {
            const active = chip.id === activeCategoryId;
            return (
              <button
                key={chip.id ?? '__all__'}
                onClick={() => { setActiveCategoryId(chip.id); setSelectedService(null); }}
                className={cn(
                  'inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border transition-colors',
                  active
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50 hover:border-blue-300',
                )}
              >
                {chip.label}
                <span className={cn('text-[10px] tabular-nums', active ? 'text-blue-300' : 'text-blue-400')}>
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bulk select all */}
        {bulkMode && services.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-2 bg-blue-50 border-b border-blue-100">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={toggleAll}
              className="w-4 h-4 accent-blue-900 cursor-pointer rounded"
            />
            <span className="text-xs text-blue-500">Select all ({services.length} loaded)</span>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 px-4 py-2.5 text-xs text-red-600 bg-red-50 border-b border-red-100">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {error}
          </div>
        )}

        {/* List */}
        <div ref={listRef} className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="space-y-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3 border-b border-stone-100 animate-pulse">
                  <div className="w-8 h-8 rounded-lg bg-stone-100" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 bg-stone-100 rounded w-3/4" />
                    <div className="h-2.5 bg-stone-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : services.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-stone-400 text-sm gap-2">
              <Truck className="w-6 h-6 text-stone-300" />
              <p>No services found</p>
              <Can permission="services.create">
                <button
                  onClick={() => router.push('/services/add')}
                  className="text-xs text-stone-500 underline underline-offset-2 hover:text-stone-800"
                >
                  Add your first service
                </button>
              </Can>
            </div>
          ) : (
            <>
              {services.map(s => (
                <ServiceRow
                  key={s.id}
                  service={s}
                  selected={selectedService?.id === s.id}
                  checked={checkedIds.has(s.id)}
                  bulkMode={bulkMode}
                  onSelect={() => setSelectedService(s)}
                  onCheck={val => toggleOne(s.id, val)}
                />
              ))}
              {loadingMore && (
                <div className="flex items-center justify-center py-4 gap-2 text-[11px] text-stone-400">
                  <div className="w-3 h-3 rounded-full border-2 border-stone-300 border-t-blue-600 animate-spin" />
                  Loading more…
                </div>
              )}
              {!loadingMore && !hasMore && services.length > 0 && (
                <div className="flex items-center justify-center py-3 text-[10px] text-stone-300">
                  All {totalServices} services loaded
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer count */}
        <div className="border-t border-stone-100 px-4 py-2">
          <p className="text-[10px] text-stone-400 font-medium">
            {services.length} of {totalServices} services
          </p>
        </div>
      </div>

      {/* Detail pane */}
      <div className="flex-1 overflow-y-auto">
        {selectedService ? (
          <ServiceDetailPage
            key={`${selectedService.id}-${detailKey}`}
            serviceId={selectedService.id}
            onDeleted={() => loadPage1(selectedFyId)}
          />
        ) : (
          <OverviewPanel
            categories={categories}
            countMap={countMap}
            total={totalServices}
            onCategoryClick={id => { setActiveCategoryId(id); setSelectedService(null); }}
          />
        )}
      </div>

      <Can permission="vendors.view">
        <ServicePartnerGroupsModal
          open={groupsOpen}
          onClose={handleGroupsClose}
          categories={categories as any}
        />
      </Can>
    </div>
    </Can>
  );
}