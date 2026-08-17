'use client';

import { useState, useEffect } from 'react';
import { X, Plus, Loader2, Truck, DollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';
import { partnerGroupApi } from '@/lib/api/vendorApi';
import { usePermission } from '@/hooks/use-permission';
import type { VendorCategory } from '../../../types/vendor';
import {
  type PartnerGroup,
  type AirlineType,
  SERVICE_CATEGORIES,
  CAT_ICON, CAT_BADGE, PREFIXES, AIRLINE_PREFIXES, GROUP_COLORS,
  GroupTable,
  AirlineSubTabs,
} from '@/components/PartnerGroupShared';

export function ServicePartnerGroupsModal({
  open, onClose, categories,
}: {
  open:       boolean;
  onClose:    () => void;
  categories: VendorCategory[];
}) {
  const visibleCats = categories.filter(c => SERVICE_CATEGORIES.includes(c.name));
  const canCreate = usePermission('vendors.create');
  const canEdit   = usePermission('vendors.edit');
  const canDelete = usePermission('vendors.delete');
  const canSave   = canCreate || canEdit;

  const [activeCatId,      setActiveCatId]      = useState<string>('');
  const [activeAirlineType, setActiveAirlineType] = useState<AirlineType>('local');
  const [groups,           setGroups]           = useState<Record<string, PartnerGroup[]>>({});
  const [loading,          setLoading]          = useState(false);
  const [saving,           setSaving]           = useState(false);
  const [saveError,        setSaveError]        = useState<string | null>(null);
  const [deletingIds,      setDeletingIds]      = useState<Set<string>>(new Set());

  useEffect(() => {
    if (visibleCats.length > 0 && !activeCatId) setActiveCatId(visibleCats[0].id);
  }, [visibleCats, activeCatId]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setSaveError(null);
    partnerGroupApi.listAll()
      .then((all: any[]) => {
        const grouped: Record<string, PartnerGroup[]> = {};
        all.forEach((g: any) => {
          if (!grouped[g.categoryId]) grouped[g.categoryId] = [];
          // Normalize airlineType: if the category is Airline and airlineType
          // is missing/null, infer it from the code prefix so legacy records
          // aren't silently bucketed into the wrong sub-tab.
          const isAirline = g.category?.name === 'Airline' ||
            (g.code && (g.code.startsWith('AIR-L') || g.code.startsWith('AIR-F') || g.code.startsWith('AIR')));
          let airlineType = g.airlineType ?? null;
          if (isAirline && !airlineType) {
            // Infer from code prefix if present, otherwise leave null (won't match either tab)
            if (g.code?.startsWith('AIR-F')) airlineType = 'foreigner';
            else if (g.code?.startsWith('AIR-L')) airlineType = 'local';
            // Plain 'AIR-' codes: leave null so they surface as orphans, not silently misplaced
          }
          grouped[g.categoryId].push({ ...g, airlineType });
        });
        setGroups(grouped);
      })
      .catch((e: Error) => setSaveError(`Failed to load groups: ${e.message}`))
      .finally(() => setLoading(false));
  }, [open]);

  const activeCat    = visibleCats.find(c => c.id === activeCatId);
  const isAirlineCat = activeCat?.name === 'Airline';
  const isPermitCat  = activeCat?.name === 'Permit';

  // All groups for the active category
  const allCatGroups = [...(groups[activeCatId] ?? [])].sort((a, b) => {
    const numA = parseInt(a.code?.split('-G')[1] ?? '0', 10);
    const numB = parseInt(b.code?.split('-G')[1] ?? '0', 10);
    return numA - numB;
  });

  // For Airline: filter by airlineType sub-tab strictly (no fallback default)
  const catGroups = isAirlineCat
    ? allCatGroups.filter(g => g.airlineType === activeAirlineType)
    : allCatGroups;

  // Counts for the airline sub-tab badges
  const localCount     = isAirlineCat ? allCatGroups.filter(g => g.airlineType === 'local').length     : 0;
  const foreignerCount = isAirlineCat ? allCatGroups.filter(g => g.airlineType === 'foreigner').length : 0;

  const addGroup = () => {
    if (!canCreate) return;
    if (!activeCatId || !activeCat) return;

    let prefix: string;
    let groupNumber: number;

    if (isAirlineCat) {
      // Use airline-type-specific prefix and count only within that sub-tab
      prefix      = AIRLINE_PREFIXES[activeAirlineType];
      groupNumber = catGroups.length + 1;
    } else {
      prefix      = PREFIXES[activeCat.name] ?? 'GRP';
      groupNumber = allCatGroups.length + 1;
    }

    const newGroup: PartnerGroup = {
      id:               `new-${Date.now()}`,
      categoryId:       activeCatId,
      name:             '',
      color:            GROUP_COLORS[(isAirlineCat ? catGroups.length : allCatGroups.length) % GROUP_COLORS.length],
      description:      '',
      baseCommPct:      10,
      fitMargin:        0,
      gitMargin:        0,
      commissionMargin: 0,
      code:             `${prefix}-G${groupNumber}`,
      partnerType:      null,
      markupPercentage: 0,
      serviceType:      isAirlineCat ? 'non-commission' : null,
      airlineType:      isAirlineCat ? activeAirlineType : null,
      // Permit-specific: default to false (NPR pricing)
      isUsd:            isPermitCat ? false : undefined,
    };

    setGroups(prev => ({
      ...prev,
      [activeCatId]: [...(prev[activeCatId] ?? []), newGroup],
    }));
  };

  const removeGroup = async (id: string) => {
    if (id.startsWith('new-')) {
      // Not yet persisted — discarding a local draft only requires the
      // create permission that was needed to add it in the first place.
      if (!canCreate) return;
      setGroups(prev => ({
        ...prev,
        [activeCatId]: (prev[activeCatId] ?? []).filter(g => g.id !== id),
      }));
      return;
    }
    if (!canDelete) {
      setSaveError('You do not have permission to delete partner groups.');
      return;
    }
    setDeletingIds(prev => new Set(prev).add(id));
    setSaveError(null);
    try {
      await partnerGroupApi.remove(id);
      setGroups(prev => ({
        ...prev,
        [activeCatId]: (prev[activeCatId] ?? []).filter(g => g.id !== id),
      }));
    } catch (e: any) {
      setSaveError(`Failed to delete: ${e instanceof Error ? e.message : 'Unknown error'}`);
    } finally {
      setDeletingIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    }
  };

  const updateGroup = (id: string, key: keyof PartnerGroup, value: any) => {
    setGroups(prev => ({
      ...prev,
      [activeCatId]: (prev[activeCatId] ?? []).map(g =>
        g.id === id ? { ...g, [key]: value } : g,
      ),
    }));
  };

  const saveAll = async () => {
    if (!canSave) {
      setSaveError('You do not have permission to save partner groups.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await partnerGroupApi.saveAll(groups);
      onClose();
    } catch (e: any) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/20 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative bg-white w-full sm:rounded-2xl sm:max-w-3xl flex flex-col max-h-[92vh] sm:max-h-[85vh] overflow-hidden shadow-xl ring-1 ring-black/5">

        {/* ── Header ── */}
        <div className="flex-shrink-0 px-6 pt-5 pb-0">
          <div className="flex items-start justify-between mb-5">
            <div>
              <h2 className="text-[13px] font-semibold text-stone-900 tracking-tight">Service partner groups</h2>
              <p className="text-xs text-stone-400 mt-0.5">Configure groups and pricing settings for service categories</p>
            </div>
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-all -mt-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* ── Tab bar ── */}
          <div className="flex items-end gap-0 border-b border-stone-100 -mx-6 px-6 overflow-x-auto scrollbar-none">
            {visibleCats.map(cat => {
              const Icon   = CAT_ICON[cat.name] ?? Truck;
              const active = cat.id === activeCatId;
              // For Airline, badge shows total across both sub-types
              const count  = (groups[cat.id] ?? []).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCatId(cat.id)}
                  className={cn(
                    'flex items-center gap-1.5 whitespace-nowrap text-xs font-medium px-3.5 py-2.5 border-b-[1.5px] transition-all flex-shrink-0 -mb-px',
                    active
                      ? 'border-stone-900 text-stone-900'
                      : 'border-transparent text-stone-400 hover:text-stone-600',
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {cat.name}
                  {count > 0 && (
                    <span className={cn(
                      'text-[10px] font-semibold px-1.5 py-px rounded border tabular-nums',
                      active
                        ? (CAT_BADGE[cat.name] ?? 'bg-stone-100 text-stone-600 border-stone-200')
                        : 'bg-stone-100 text-stone-400 border-stone-150',
                    )}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Body ── */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-40 gap-2 text-stone-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-xs">Loading…</span>
            </div>
          ) : (
            <>
              {/* Airline sub-tabs — only rendered for the Airline category */}
              {isAirlineCat && (
                <AirlineSubTabs
                  active={activeAirlineType}
                  onChange={setActiveAirlineType}
                  localCount={localCount}
                  foreignerCount={foreignerCount}
                />
              )}

              {catGroups.length === 0 ? (
                canCreate
                  ? <EmptyState onAdd={addGroup} catName={activeCat?.name ?? ''} />
                  : (
                    <div className="flex flex-col items-center justify-center h-52 gap-2 text-center text-stone-400">
                      <p className="text-sm">No groups yet.</p>
                      <p className="text-xs">You don't have permission to add groups.</p>
                    </div>
                  )
              ) : (
                <>
                  <GroupTable
                    catName={activeCat?.name ?? ''}
                    groups={catGroups}
                    onUpdate={updateGroup}
                    onRemove={removeGroup}
                    deletingIds={deletingIds}
                    canDelete={canDelete}
                  />

                  {/* ── Permit USD toggles ── */}
                  {isPermitCat && (
                    <div className="mt-4 border border-stone-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-100 flex items-center gap-2">
                        <DollarSign className="w-3.5 h-3.5 text-stone-400" />
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">
                          USD pricing type
                        </span>
                        <span className="text-[10px] text-stone-400 ml-1">
                          · controls whether base prices are in NPR (converted to USD) or already in USD
                        </span>
                      </div>
                      <div className="divide-y divide-stone-100">
                        {catGroups.map(grp => {
                          const isUsd = (grp as any).isUsd ?? false;
                          return (
                            <div key={grp.id} className="flex items-center justify-between px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className="w-6 h-6 rounded-md flex items-center justify-center text-white text-[9px] font-bold shrink-0"
                                  style={{ background: (grp as any).color || '#78716c' }}
                                >
                                  {grp.code?.slice(0, 2) ?? grp.name.slice(0, 2).toUpperCase()}
                                </div>
                                <span className="text-xs font-medium text-stone-700">{grp.name || <span className="text-stone-300 italic">Unnamed group</span>}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                {isUsd ? (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                                    <DollarSign className="w-2.5 h-2.5" />USD
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-semibold px-2 py-0.5 rounded border bg-stone-50 text-stone-500 border-stone-200">
                                    NPR
                                  </span>
                                )}
                                {/* Toggle */}
                                <button
                                  type="button"
                                  onClick={() => updateGroup(grp.id, 'isUsd' as keyof PartnerGroup, !isUsd)}
                                  className={cn(
                                    'relative w-9 h-5 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-1',
                                    isUsd
                                      ? 'bg-emerald-500 focus:ring-emerald-400'
                                      : 'bg-stone-300 focus:ring-stone-400',
                                  )}
                                  title={isUsd ? 'Switch to NPR pricing' : 'Switch to USD pricing'}
                                >
                                  <span
                                    className={cn(
                                      'absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200',
                                      isUsd ? 'translate-x-4' : 'translate-x-0',
                                    )}
                                  />
                                </button>
                                <span className="text-[10px] text-stone-400 w-20">
                                  {isUsd ? 'Already in USD' : 'Convert from NPR'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="flex-shrink-0 border-t border-stone-100 px-6 py-3 flex items-center justify-between">
          <div className="flex flex-col gap-1">
            {canCreate && (
              <button
                type="button"
                onClick={addGroup}
                disabled={!activeCatId}
                className="flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAirlineCat
                  ? `Add ${activeAirlineType === 'local' ? 'local' : 'foreigner'} airline group`
                  : 'Add group'
                }
              </button>
            )}
            {saveError && (
              <p className="text-[11px] text-red-500 max-w-xs leading-snug">{saveError}</p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-stone-500 hover:text-stone-800 hover:bg-stone-100 rounded-lg transition-colors"
            >
              {canSave ? 'Cancel' : 'Close'}
            </button>
            {canSave && (
            <button
              type="button"
              onClick={saveAll}
              disabled={saving || deletingIds.size > 0}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              {saving && <Loader2 className="w-3 h-3 animate-spin" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onAdd, catName }: { onAdd: () => void; catName: string }) {
  const Icon = CAT_ICON[catName] ?? Truck;
  return (
    <div className="flex flex-col items-center justify-center h-52 gap-3 text-center">
      <div className="w-9 h-9 rounded-lg border border-stone-200 bg-stone-50 flex items-center justify-center">
        <Icon className="w-4.5 h-4.5 text-stone-300" />
      </div>
      <div>
        <p className="text-sm font-medium text-stone-600">No groups yet</p>
        <p className="text-xs text-stone-400 mt-0.5">Add a group to define pricing settings.</p>
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Add first group
      </button>
    </div>
  );
}