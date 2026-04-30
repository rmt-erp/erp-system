'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus, List, Search, Truck, Plane, Compass,
  AlertCircle, Users2, FileText,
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
import { PartnerGroupsModal } from '@/components/PartnerGroupsModal';

const SERVICE_CATEGORIES = ['Transport', 'Airline', 'Guide / Staff', 'Permit'];

const CAT_META: Record<string, { emoji: string; bg: string; icon: React.ElementType; color: string }> = {
  Transport:       { emoji: '🚐', bg: 'bg-emerald-50', icon: Truck,    color: 'text-emerald-600' },
  Airline:         { emoji: '✈️', bg: 'bg-violet-50',  icon: Plane,    color: 'text-violet-600'  },
  'Guide / Staff': { emoji: '🧭', bg: 'bg-orange-50',  icon: Compass,  color: 'text-orange-600'  },
  Permit:          { emoji: '📋', bg: 'bg-rose-50',    icon: FileText, color: 'text-rose-600'    },
};

const metaFor = (name: string) =>
  CAT_META[name] ?? { emoji: '🏢', bg: 'bg-stone-100', icon: Truck, color: 'text-stone-500' };

interface ServiceCategory { id: string; name: string; isActive: boolean; }

function ServiceRow({
  service, selected, checked, bulkMode, onSelect, onCheck,
}: {
  service: Service; selected: boolean; checked: boolean; bulkMode: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const meta    = metaFor(service.category?.name ?? '');
  const catName = service.category?.name ?? '';
  const chipCls =
    catName === 'Transport'     ? 'bg-emerald-50 text-emerald-700' :
    catName === 'Airline'       ? 'bg-violet-50 text-violet-700'   :
    catName === 'Guide / Staff' ? 'bg-orange-50 text-orange-700'   :
    catName === 'Permit'        ? 'bg-rose-50 text-rose-700'       :
                                  'bg-stone-50 text-stone-600';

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
          <p className="text-sm font-medium text-stone-800 truncate leading-snug">{service.name}</p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[10px] font-mono text-stone-400">{service.code}</span>
            {service.partnerGroupName && (
              <><span className="text-stone-300 text-[10px]">·</span>
              <span className="text-[10px] text-stone-400">{service.partnerGroupName}</span></>
            )}
            <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full', chipCls)}>
              {catName}
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={cn(
            'text-[10px] font-semibold leading-none',
            service.status === 'active' ? 'text-emerald-600' : 'text-red-500',
          )}>
            ● {service.status.toUpperCase()}
          </span>
        </div>
      </button>
    </div>
  );
}

function StatCard({ category, count, onClick }: {
  category: ServiceCategory; count: number; onClick: () => void;
}) {
  const meta = metaFor(category.name);
  return (
    <button onClick={onClick}
      className={cn('rounded-xl p-5 flex flex-col items-center gap-2 transition-all hover:shadow-md hover:scale-[1.02] active:scale-100', meta.bg)}>
      <span className="text-3xl select-none">{meta.emoji}</span>
      <span className="text-4xl font-bold text-stone-800 leading-none tabular-nums">{count}</span>
      <span className="text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">{category.name}</span>
    </button>
  );
}

function OverviewPanel({ categories, countMap, onCategoryClick }: {
  categories:      ServiceCategory[];
  countMap:        Map<string, number>;
  onCategoryClick: (id: string) => void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-10">
      <div className="text-center">
        <div className="text-6xl mb-4 select-none">🚐✈️🧭📋</div>
        <h2 className="text-3xl font-semibold text-stone-800 tracking-tight">Service Network</h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto">
          Manage Transport, Airline, Guide / Staff and Permit service providers. Select a service to view their profile and pricing.
        </p>
      </div>
      {categories.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full max-w-2xl">
          {categories.map(cat => (
            <StatCard key={cat.id} category={cat} count={countMap.get(cat.id) ?? 0} onClick={() => onCategoryClick(cat.id)} />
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
    <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-900 border-b border-stone-200">
      <span className="text-white text-sm font-semibold mr-1">{count} selected</span>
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

export default function ServiceMasterPage() {
  const router = useRouter();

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
  // Incrementing this remounts ServiceDetailPage, forcing a fresh fetch
  const [detailKey,        setDetailKey]        = useState(0);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [svcs, cats] = await Promise.all([
        serviceApi.list(),
        fetchServiceCategories(),
      ]);

      const serviceCats = (cats as ServiceCategory[])
        .filter(c => SERVICE_CATEGORIES.includes(c.name))
        .sort((a, b) =>
          SERVICE_CATEGORIES.indexOf(a.name) - SERVICE_CATEGORIES.indexOf(b.name),
        );

      const serviceCatIds = new Set(serviceCats.map(c => c.id));
      const filtered = (svcs as Service[]).filter(s => serviceCatIds.has(s.categoryId));

      setServices(filtered);
      setCategories(serviceCats);
      // Keep selected service pointer fresh — update to latest data from API
      setSelectedService(prev =>
        prev ? (filtered.find(s => s.id === prev.id) ?? prev) : null,
      );
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load services.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Called when the partner groups modal closes after saving.
  // Re-fetches the service list AND remounts the detail panel so recalculated
  // airline prices (fuel surcharge, airport tax, selling prices) are shown immediately.
  const handleGroupsClose = useCallback(async () => {
    setGroupsOpen(false);
    await loadData();
    // Bump key to remount ServiceDetailPage — guarantees a fresh serviceApi.get() call
    setDetailKey(k => k + 1);
  }, [loadData]);

  const countMap = useMemo(() =>
    categories.reduce((m, cat) => {
      m.set(cat.id, services.filter(s => s.categoryId === cat.id).length);
      return m;
    }, new Map<string, number>()),
  [services, categories]);

  const chips = useMemo(() => [
    { id: null, label: 'All', count: services.length, emoji: null },
    ...categories.map(cat => ({
      id:    cat.id,
      label: cat.name,
      count: services.filter(s => s.categoryId === cat.id).length,
      emoji: metaFor(cat.name).emoji,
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
    <div className="flex h-screen bg-stone-100">
      {/* ── Left pane ──────────────────────────────────────────────────────── */}
      <div className="w-[360px] shrink-0 flex flex-col border-r border-stone-200 bg-white">

        {bulkMode && checkedIds.size > 0 ? (
          <BulkBar count={checkedIds.size} onDelete={handleBulkDelete} onExit={exitBulk} />
        ) : (
          <div className="flex items-center gap-2 px-3 py-2.5 bg-white border-b border-stone-200 flex-shrink-0">
            <Button size="sm"
              className="bg-stone-900 hover:bg-stone-700 text-white text-xs gap-1.5 h-8 flex-1"
              onClick={() => router.push('/services/add')}>
              <Plus className="h-3.5 w-3.5" /> Add Service
            </Button>
            <Button variant="outline" size="sm"
              className={cn('gap-1.5 h-8 text-xs px-2.5', bulkMode && 'bg-stone-900 text-white hover:bg-stone-700')}
              onClick={() => bulkMode ? exitBulk() : setBulkMode(true)}>
              <List className="h-3.5 w-3.5" /> Bulk
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs px-2.5"
              onClick={() => setGroupsOpen(true)}>
              <Users2 className="h-3.5 w-3.5" /> Groups
            </Button>
          </div>
        )}

        <div className="px-3 pt-3 pb-2 border-b border-stone-100">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <Input className="pl-8 h-8 text-sm bg-stone-50 border-stone-200"
              placeholder="Search by name, code or group…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-stone-100">
          {chips.map(chip => {
            const active = chip.id === activeCategoryId;
            return (
              <button key={chip.id ?? '__all__'}
                onClick={() => { setActiveCategoryId(chip.id); setSelectedService(null); }}
                className={cn(
                  'flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full border transition-colors',
                  active
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50',
                )}>
                {chip.emoji && <span className="text-xs">{chip.emoji}</span>}
                {chip.label} {chip.count}
              </button>
            );
          })}
        </div>

        {bulkMode && filteredServices.length > 0 && (
          <div className="flex items-center gap-3 px-3 py-2 bg-stone-50 border-b border-stone-100">
            <input type="checkbox" checked={allChecked} onChange={toggleAll}
              className="w-4 h-4 accent-stone-900 cursor-pointer rounded" />
            <span className="text-xs text-stone-500">Select all ({filteredServices.length})</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-red-600 bg-red-50 border-b border-red-100">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />{error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
          ) : filteredServices.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-stone-400 text-sm gap-3">
              <span className="text-3xl">🚐✈️🧭📋</span>
              <p>No services found</p>
              <button onClick={() => router.push('/services/add')}
                className="text-xs text-stone-600 underline underline-offset-2 hover:text-stone-900">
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

      {/* ── Right pane ─────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto bg-stone-50">
        {selectedService
          ? (
            <ServiceDetailPage
              key={`${selectedService.id}-${detailKey}`}
              serviceId={selectedService.id}
              onDeleted={loadData}
            />
          )
          : (
            <OverviewPanel
              categories={categories}
              countMap={countMap}
              onCategoryClick={id => { setActiveCategoryId(id); setSelectedService(null); }}
            />
          )
        }
      </div>

      <PartnerGroupsModal
        open={groupsOpen}
        onClose={handleGroupsClose}
        categories={categories as any}
      />
    </div>
  );
}