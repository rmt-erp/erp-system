'use client';

import { useState, useEffect } from 'react';
import { X, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { partnerGroupApi } from '@/lib/api/vendorApi';
import type { VendorCategory } from '../app/types/vendor';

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
}

const CATEGORY_META: Record<string, { emoji: string; bg: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', bg: 'bg-sky-50' },
  'Transport':       { emoji: '🚐', bg: 'bg-emerald-50' },
  'Airline':         { emoji: '✈️', bg: 'bg-violet-50' },
  'Guide / Staff':   { emoji: '🧭', bg: 'bg-orange-50' },
  'DMC / Receptive': { emoji: '🌐', bg: 'bg-teal-50' },
  'Activity':        { emoji: '🎯', bg: 'bg-rose-50' },
  'Miscellaneous':   { emoji: '📦', bg: 'bg-stone-100' },
};

const PREFIXES: Record<string, string> = {
  'Hotel / Lodge': 'HTL', 'Transport': 'TRN', 'Airline': 'AIR',
  'Guide / Staff': 'GDE', 'DMC / Receptive': 'DMC', 'Activity': 'ACT', 'Miscellaneous': 'MSC',
};

const GROUP_COLORS = ['#6366f1','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#f97316','#84cc16'];

export function PartnerGroupsModal({ open, onClose, categories }: {
  open: boolean;
  onClose: () => void;
  categories: VendorCategory[];
}) {
  const [activeCatId, setActiveCatId] = useState(categories[0]?.id ?? '');
  const [groups, setGroups]           = useState<Record<string, PartnerGroup[]>>({});
  const [loading, setLoading]         = useState(false);
  const [saving,  setSaving]          = useState(false);
  const [saveError, setSaveError]     = useState<string | null>(null);
  // Track which group ids are currently being deleted so we can show a spinner
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());

  // ── Load all groups when the modal opens ────────────────────────────────────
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

  const activeCat     = categories.find(c => c.id === activeCatId);
  const activeCatMeta = activeCat ? (CATEGORY_META[activeCat.name] ?? { emoji: '🏢', bg: 'bg-stone-100' }) : null;
  const catGroups     = groups[activeCatId] ?? [];

  // ── Add group (local only — saved on "Save Changes") ────────────────────────
  const addGroup = () => {
    const newGroup: PartnerGroup = {
      id:               `new-${Date.now()}`,
      categoryId:       activeCatId,
      name:             'New Group',
      color:            GROUP_COLORS[catGroups.length % GROUP_COLORS.length],
      description:      '',
      baseCommPct:      10,
      fitMargin:        0,
      gitMargin:        0,
      commissionMargin: 0,
      code:             `${PREFIXES[activeCat?.name ?? ''] ?? 'GRP'}-G${catGroups.length + 1}`,
    };
    setGroups(prev => ({ ...prev, [activeCatId]: [...catGroups, newGroup] }));
  };

  // ── Remove group — fires DELETE immediately for real UUIDs ──────────────────
  //
  // KEY FIX: we no longer defer deletes to saveAll(). Deferring caused two bugs:
  //   1. saveAll only knew about the active category tab's groups, so it would
  //      accidentally delete all groups from other tabs on every save.
  //   2. The group reappeared after modal close/reopen because the deferred
  //      delete never actually fired (or fired for the wrong id).
  //
  // For unsaved groups (id starts with "new-") we just remove from local state.
  // For persisted groups we call DELETE immediately, then remove from local state
  // only on success, so the UI stays consistent with the server.
  const removeGroup = async (id: string) => {
    if (id.startsWith('new-')) {
      // Never persisted — just drop from local state
      setGroups(prev => ({
        ...prev,
        [activeCatId]: catGroups.filter(g => g.id !== id),
      }));
      return;
    }

    // Optimistically mark as deleting
    setDeletingIds(prev => new Set(prev).add(id));
    setSaveError(null);

    try {
      await partnerGroupApi.remove(id);
      // Remove from local state only after server confirms
      setGroups(prev => ({
        ...prev,
        [activeCatId]: (prev[activeCatId] ?? []).filter(g => g.id !== id),
      }));
    } catch (e: any) {
      setSaveError(
        `Failed to delete group: ${e instanceof Error ? e.message : 'Unknown error'}`,
      );
    } finally {
      setDeletingIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // ── Update a field on a group (local only) ──────────────────────────────────
  const updateGroup = (id: string, key: keyof PartnerGroup, value: any) => {
    setGroups(prev => ({
      ...prev,
      [activeCatId]: catGroups.map(g => g.id === id ? { ...g, [key]: value } : g),
    }));
  };

  // ── Save: POST new groups, PATCH changed groups ─────────────────────────────
  // Deletes are already done — saveAll only handles creates and updates.
  const saveAll = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await partnerGroupApi.saveAll(groups);
      onClose();
    } catch (e: any) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save groups. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl mx-4 flex flex-col max-h-[88vh] overflow-hidden">

        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-stone-100 flex-shrink-0">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold text-stone-900">Partner Groups &amp; Contracts</h2>
              <p className="text-xs text-stone-400 font-mono mt-0.5">
                Category-specific partner groups with commission &amp; margin settings
              </p>
            </div>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-700">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Category tabs */}
          <div className="flex flex-wrap gap-2 mt-4">
            {categories.map(cat => {
              const meta   = CATEGORY_META[cat.name] ?? { emoji: '🏢', bg: 'bg-stone-100' };
              const active = cat.id === activeCatId;
              const count  = (groups[cat.id] ?? []).length;
              return (
                <button key={cat.id} type="button" onClick={() => setActiveCatId(cat.id)}
                  className={cn(
                    'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border-2 transition-all',
                    active
                      ? 'border-stone-900 bg-stone-50 text-stone-900 font-semibold'
                      : 'border-stone-200 text-stone-600 hover:border-stone-300',
                  )}>
                  <span>{meta.emoji}</span>
                  {cat.name}
                  {count > 0 && <span className="font-bold ml-0.5">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
          ) : (
            <>
              {activeCat && (
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xl">{activeCatMeta?.emoji}</span>
                  <div>
                    <p className="text-sm font-semibold text-stone-800">{activeCat.name} Groups</p>
                    <p className="text-xs text-stone-500">{catGroups.length} partner groups configured</p>
                  </div>
                </div>
              )}

              {catGroups.length === 0 && !loading && (
                <p className="text-sm text-stone-400 italic text-center py-6">
                  No groups yet — click "+ Add Group" below to create one.
                </p>
              )}

              <div className="grid grid-cols-2 gap-4">
                {catGroups.map(g => {
                  const isDeleting = deletingIds.has(g.id);
                  return (
                    <div key={g.id}
                      className={cn(
                        'border border-stone-200 rounded-xl p-4 bg-white relative transition-opacity',
                        isDeleting && 'opacity-40 pointer-events-none',
                      )}>

                      {/* X button — fires DELETE immediately */}
                      <button
                        type="button"
                        onClick={() => removeGroup(g.id)}
                        disabled={isDeleting}
                        className="absolute top-3 right-3 text-stone-300 hover:text-red-500 transition-colors disabled:cursor-not-allowed"
                        title="Delete group"
                      >
                        {isDeleting
                          ? <span className="text-[10px] text-stone-400">…</span>
                          : <X className="w-4 h-4" />
                        }
                      </button>

                      {/* Name + code */}
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-4 h-4 rounded-full border border-stone-200 flex-shrink-0"
                          style={{ background: g.color || '#6b7280' }} />
                        <input
                          value={g.name}
                          onChange={e => updateGroup(g.id, 'name', e.target.value)}
                          className="flex-1 font-semibold text-stone-800 text-sm bg-transparent border-b border-transparent hover:border-stone-300 focus:border-stone-500 focus:outline-none pb-0.5"
                        />
                        <span className="text-[10px] bg-stone-100 px-1.5 py-0.5 rounded font-mono text-stone-600">
                          {g.code}
                        </span>
                      </div>

                      {/* Description */}
                      <input
                        value={g.description}
                        onChange={e => updateGroup(g.id, 'description', e.target.value)}
                        placeholder="Description…"
                        className="w-full text-xs text-stone-500 bg-transparent border-b border-transparent hover:border-stone-200 focus:border-stone-400 focus:outline-none mb-3 pb-0.5"
                      />

                      {/* Margin inputs */}
                      <div className="grid grid-cols-3 gap-2 bg-stone-50 rounded-lg p-3">
                        {[
                          { key: 'baseCommPct'      as const, label: 'Base Comm.' },
                          { key: 'fitMargin'        as const, label: 'FIT Margin' },
                          { key: 'gitMargin'        as const, label: 'GIT Margin' },
                        ].map(({ key, label }) => (
                          <div key={key}>
                            <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">{label}</p>
                            <div className="flex items-center gap-0.5">
                              <input
                                type="number" min={0}
                                value={g[key] === 0 ? '' : g[key]}
                                placeholder="0"
                                onChange={e => updateGroup(g.id, key, e.target.value === '' ? 0 : +e.target.value)}
                                className="w-12 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:outline-none text-center"
                              />
                              <span className="text-sm font-bold text-stone-800">%</span>
                            </div>
                          </div>
                        ))}

                        <div className="col-span-3">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-stone-400 mb-1">Commission Margin</p>
                          <div className="flex items-center gap-0.5">
                            <input
                              type="number" min={0}
                              value={g.commissionMargin === 0 ? '' : g.commissionMargin}
                              placeholder="0"
                              onChange={e => updateGroup(g.id, 'commissionMargin', e.target.value === '' ? 0 : +e.target.value)}
                              className="w-12 text-sm font-bold text-stone-800 bg-transparent border-b border-stone-300 focus:outline-none text-center"
                            />
                            <span className="text-sm font-bold text-stone-800">%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-stone-100 flex-shrink-0">
          <div className="flex flex-col gap-1">
            <button type="button" onClick={addGroup}
              className="flex items-center gap-1.5 text-sm font-medium text-stone-700 border border-stone-200 px-4 py-2 rounded-lg hover:bg-stone-50 transition-colors">
              <Plus className="w-4 h-4" /> Add Group
            </button>
            {saveError && (
              <p className="text-xs text-red-600 max-w-xs mt-1">{saveError}</p>
            )}
          </div>

          <button type="button" onClick={saveAll} disabled={saving || deletingIds.size > 0}
            className="bg-stone-900 hover:bg-stone-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-40">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}