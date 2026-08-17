'use client';

import { useState, useEffect } from 'react';
import { X, Plus, Loader2, Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { partnerGroupApi } from '@/lib/api/vendorApi';
import type { VendorCategory } from '../../../types/vendor';
import {
  type PartnerGroup,
  VENDOR_CATEGORIES,
  CAT_ICON, CAT_BADGE, PREFIXES, GROUP_COLORS,
  GroupTable,
} from '@/components/PartnerGroupShared';
import { usePermission } from '@/hooks/use-permission';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

export function VendorPartnerGroupsModal({
  open, onClose, categories,
}: {
  open:       boolean;
  onClose:    () => void;
  categories: VendorCategory[];
}) {
  const visibleCats = categories.filter(c => VENDOR_CATEGORIES.includes(c.name));

  const canView   = usePermission('vendors.view');
  const canCreate = usePermission('vendors.create');
  const canEdit   = usePermission('vendors.edit');
  const canDelete = usePermission('vendors.delete');
  // saveAll() bulk-persists both new (POST) and existing (PATCH) rows in one
  // call, so the "Add group" / "Save changes" actions need both rights.
  const canManage = canCreate && canEdit;

  const [activeCatId, setActiveCatId] = useState<string>('');
  const [groups,      setGroups]      = useState<Record<string, PartnerGroup[]>>({});
  const [loading,     setLoading]     = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [saveError,   setSaveError]   = useState<string | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());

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
          grouped[g.categoryId].push(g);
        });
        setGroups(grouped);
      })
      .catch((e: Error) => setSaveError(`Failed to load groups: ${e.message}`))
      .finally(() => setLoading(false));
  }, [open]);

  const activeCat = visibleCats.find(c => c.id === activeCatId);

  const catGroups = [...(groups[activeCatId] ?? [])].sort((a, b) => {
    const numA = parseInt(a.code?.split('-G')[1] ?? '0', 10);
    const numB = parseInt(b.code?.split('-G')[1] ?? '0', 10);
    return numA - numB;
  });

  const addGroup = () => {
    if (!canManage || !activeCatId || !activeCat) return;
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
      code:             `${PREFIXES[activeCat.name] ?? 'GRP'}-G${catGroups.length + 1}`,
      partnerType:      null,
      markupPercentage: 0,
      serviceType:      null,
    };
    setGroups(prev => ({ ...prev, [activeCatId]: [...(prev[activeCatId] ?? []), newGroup] }));
  };

  const removeGroup = async (id: string) => {
    if (!canDelete) return;
    if (id.startsWith('new-')) {
      setGroups(prev => ({ ...prev, [activeCatId]: (prev[activeCatId] ?? []).filter(g => g.id !== id) }));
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
    if (!canManage) return;
    setGroups(prev => ({
      ...prev,
      [activeCatId]: (prev[activeCatId] ?? []).map(g => g.id === id ? { ...g, [key]: value } : g),
    }));
  };

  const saveAll = async () => {
    if (!canManage) return;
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

  if (!canView) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/20 backdrop-blur-[2px]" onClick={onClose} />
        <div className="relative bg-white rounded-2xl shadow-xl ring-1 ring-black/5 p-6">
          <AccessDeniedFallback mode="inline" action="view vendor partner groups" />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/20 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative bg-white w-full sm:rounded-2xl sm:max-w-3xl flex flex-col max-h-[92vh] sm:max-h-[85vh] overflow-hidden shadow-xl ring-1 ring-black/5">

        {/* ── Header ── */}
        <div className="flex-shrink-0 px-6 pt-5 pb-0">
          <div className="flex items-start justify-between mb-5">
            <div>
              <h2 className="text-[13px] font-semibold text-stone-900 tracking-tight">Partner groups</h2>
              <p className="text-xs text-stone-400 mt-0.5">Configure groups and margin settings per vendor category</p>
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
              const Icon   = CAT_ICON[cat.name] ?? Building2;
              const active = cat.id === activeCatId;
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
          ) : catGroups.length === 0 ? (
            canManage
              ? <EmptyState onAdd={addGroup} catName={activeCat?.name ?? ''} />
              : (
                <div className="flex flex-col items-center justify-center h-40 gap-2 text-stone-400">
                  <span className="text-xs">No groups configured for this category.</span>
                </div>
              )
          ) : (
            <GroupTable
              catName={activeCat?.name ?? ''}
              groups={catGroups}
              onUpdate={updateGroup}
              onRemove={removeGroup}
              deletingIds={deletingIds}
              canDelete={canDelete}
            />
          )}
        </div>

        {/* ── Footer ── */}
        <div className="flex-shrink-0 border-t border-stone-100 px-6 py-3 flex items-center justify-between">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={addGroup}
              disabled={!activeCatId}
              className="flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              Add group
            </button>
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
              Cancel
            </button>
            <button
              type="button"
              onClick={saveAll}
              disabled={saving || deletingIds.size > 0}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-stone-900 hover:bg-stone-700 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              {saving && <Loader2 className="w-3 h-3 animate-spin" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onAdd, catName }: { onAdd: () => void; catName: string }) {
  const Icon = CAT_ICON[catName] ?? Building2;
  return (
    <div className="flex flex-col items-center justify-center h-52 gap-3 text-center">
      <div className="w-9 h-9 rounded-lg border border-stone-200 bg-stone-50 flex items-center justify-center">
        <Icon className="w-4.5 h-4.5 text-stone-300" />
      </div>
      <div>
        <p className="text-sm font-medium text-stone-600">No groups yet</p>
        <p className="text-xs text-stone-400 mt-0.5">Add a group to define margin settings.</p>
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