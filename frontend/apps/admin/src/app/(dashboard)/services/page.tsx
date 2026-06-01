'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useFiscalYear } from '@/hooks/use-fiscal-year';
import { FiscalYearSelector } from '@/components/FiscalYearSelector';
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
  const meta    = metaFor(service.category?.name ?? '');
  const Icon    = meta.icon;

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
      <button
        onClick={onSelect}
        className="flex-1 flex items-center gap-3 px-4 py-3 text-left min-w-0"
      >
        <div className={cn(
          'w-8 h-8 rounded-lg border border-stone-200 flex items-center justify-center shrink-0 bg-white',
        )}>
          <Icon className={cn('w-4 h-4', meta.accent)} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-stone-800 truncate">{service.name}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] font-mono text-stone-400">{service.code}</span>
            {service.category?.name && (
              <CategoryBadge name={service.category.name} />
            )}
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

function OverviewPanel({ categories, countMap, onCategoryClick }: {
  categories:      ServiceCategory[];
  countMap:        Map<string, number>;
  onCategoryClick: (id: string) => void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-8">
      <div className="text-center">
        <h2 className="text-2xl font-semibold text-stone-800">Service Network</h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto leading-relaxed">
          Manage transport, airline, guide, permit and activity services. Select a service to view its profile and pricing.
        </p>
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

export default function ServiceMasterPage() {
  const router = useRouter();

  const { years, selectedFyId, setSelectedFyId, loading: fyLoading } = useFiscalYear();
  const [services,         setServices]         = useState<Service[]>([]);
  const [categories,       setCategories]       = useState<ServiceCategory[]>([]);
  const [search,           setSearch]           = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedService,  setSelectedService]  = useState<Service | null>(null);
  const [loading,          setLoading]          = useState(true);
  const [bulkMode,         setBulkMode]         = useState(false);
  const [checkedIds,       setCheckedIds]       = useState<Set<string>>(new Set());
  const [error,            setError]            = useState<string | null>(null);
  const [groupsOpen,       setGroupsOpen]       = useState(false);
  const [detailKey,        setDetailKey]        = useState(0);

  const loadData = useCallback(async (fyId?: string | null) => {
    setError(null);
    try {
      const [svcs, cats] = await Promise.all([
        serviceApi.list(fyId ? { fiscalYearId: fyId } : {}),
        fetchServiceCategories(),
      ]);
      const serviceCats = (cats as ServiceCategory[])
        .filter(c => SERVICE_CATEGORIES.includes(c.name))
        .sort((a, b) => SERVICE_CATEGORIES.indexOf(a.name) - SERVICE_CATEGORIES.indexOf(b.name));
      const serviceCatIds = new Set(serviceCats.map(c => c.id));
      const filtered = (svcs as Service[]).filter(s => serviceCatIds.has(s.categoryId));
      setServices(filtered);
      setCategories(serviceCats);
      setSelectedService(prev =>
        prev ? (filtered.find(s => s.id === prev.id) ?? prev) : null,
      );
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load services.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (!fyLoading) loadData(selectedFyId); }, [selectedFyId, fyLoading, loadData]);

  const handleGroupsClose = useCallback(async () => {
    setGroupsOpen(false);
    await loadData(selectedFyId);
    setDetailKey(k => k + 1);
  }, [loadData]);

  const countMap = useMemo(() =>
    categories.reduce((m, cat) => {
      m.set(cat.id, services.filter(s => s.categoryId === cat.id).length);
      return m;
    }, new Map<string, number>()),
  [services, categories]);

  const chips = useMemo(() => [
    { id: null, label: 'All', count: services.length },
    ...categories.map(cat => ({
      id:    cat.id,
      label: cat.name,
      count: services.filter(s => s.categoryId === cat.id).length,
    })),
  ], [services, categories]);

  const filteredServices = useMemo(() => services.filter(s => {
    const matchCat    = !activeCategoryId || s.categoryId === activeCategoryId;
    const q           = search.toLowerCase();
    const matchSearch = !q
      || s.name.toLowerCase().includes(q)
      || s.code.toLowerCase().includes(q)
      || (s.partnerGroupName ?? '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  }), [services, activeCategoryId, search]);

  const allChecked = filteredServices.length > 0 && filteredServices.every(s => checkedIds.has(s.id));
  const toggleAll  = () => {
    if (allChecked) setCheckedIds(new Set());
    else setCheckedIds(new Set(filteredServices.map(s => s.id)));
  };
  const toggleOne = (id: string, val: boolean) => {
    const next = new Set(checkedIds);
    val ? next.add(id) : next.delete(id);
    setCheckedIds(next);
  };
  const exitBulk = () => { setBulkMode(false); setCheckedIds(new Set()); };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${checkedIds.size} service(s)?`)) return;
    await Promise.all([...checkedIds].map(id => serviceApi.remove(id)));
    exitBulk();
    loadData();
  };

  return (
    <div className="flex h-screen bg-stone-50">
      {/* Sidebar */}
      <div className="w-72 shrink-0 flex flex-col border-r border-stone-200 bg-white">

        {/* Top actions */}
        {/* Fiscal Year Selector */}
        <div className="px-3 py-2 border-b border-stone-100">
          <FiscalYearSelector
            years={years}
            selectedFyId={selectedFyId}
            onChange={(id) => { setSelectedFyId(id); setSelectedService(null); }}
            loading={fyLoading}
            className="w-full"
          />
        </div>
        {bulkMode && checkedIds.size > 0 ? (
          <BulkBar count={checkedIds.size} onDelete={handleBulkDelete} onExit={exitBulk} />
        ) : (
          <div className="flex items-center gap-2 px-3 py-3 border-b border-stone-100">
            <Button
              size="sm"
              className="inline-flex items-center bg-blue-900 hover:bg-blue-700 text-white text-xs gap-1.5 h-8 shadow-none rounded-xl transition-colors"
              onClick={() => router.push('/services/add')}
            >
              <Plus className="h-3.5 w-3.5" />
              service
            </Button>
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
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 h-8 text-xs px-2.5 shadow-none border-stone-200 rounded-md"
              onClick={() => setGroupsOpen(true)}
            >
              <UsersRound className="h-3.5 w-3.5" />
            </Button>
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

        {/* Category filter */}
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
                <span className={cn(
                  'text-[10px] tabular-nums',
                  active ? 'text-blue-300' : 'text-blue-400',
                )}>
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bulk select all */}
        {bulkMode && filteredServices.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-2 bg-blue-50 border-b border-blue-100">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={toggleAll}
              className="w-4 h-4 accent-blue-900 cursor-pointer rounded"
            />
            <span className="text-xs text-blue-500">Select all ({filteredServices.length})</span>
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
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
          ) : filteredServices.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-stone-400 text-sm gap-2">
              <Truck className="w-6 h-6 text-stone-300" />
              <p>No services found</p>
              <button
                onClick={() => router.push('/services/add')}
                className="text-xs text-stone-500 underline underline-offset-2 hover:text-stone-800"
              >
                Add your first service
              </button>
            </div>
          ) : filteredServices.map(s => (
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
        </div>
      </div>

      {/* Detail pane */}
      <div className="flex-1 overflow-y-auto">
        {selectedService ? (
          <ServiceDetailPage
            key={`${selectedService.id}-${detailKey}`}
            serviceId={selectedService.id}
            onDeleted={loadData}
          />
        ) : (
          <OverviewPanel
            categories={categories}
            countMap={countMap}
            onCategoryClick={id => { setActiveCategoryId(id); setSelectedService(null); }}
          />
        )}
      </div>

      <ServicePartnerGroupsModal
        open={groupsOpen}
        onClose={handleGroupsClose}
        categories={categories as any}
      />
    </div>
  );
}