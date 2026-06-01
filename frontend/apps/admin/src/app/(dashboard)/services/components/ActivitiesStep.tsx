'use client';

/**
 * ActivitiesStep
 * ──────────────
 * Step-2 tab shown when the user is adding/editing a service and clicks the
 * "Activities" tab in the Classification step.  No partner group is required.
 *
 * Fields per row:
 *   • name        – free-form text (required)
 *   • description – optional textarea
 *   • group       – select pulled from /inventory/activities  (required)
 *
 * The "group" value is the inventory activity's `productName`.
 * We also store `activityId` and `activityName` so the detail page can
 * display a rich label without extra lookups.
 */

import { useEffect, useState } from 'react';
import { Plus, Trash2, Activity, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ServiceActivityRecord } from '@/lib/api/serviceApi';
import { serviceInventoryApi } from '@/lib/api/serviceApi';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InventoryActivity {
  id:          string;
  productName: string;
  description: string | null;
  isActive:    boolean;
}

export interface ActivitiesStepProps {
  /** Current list of activity rows */
  activities:  ServiceActivityRecord[];
  onChange:    (next: ServiceActivityRecord[]) => void;
}

// ── Empty row factory ─────────────────────────────────────────────────────────

function emptyRow(): ServiceActivityRecord {
  return {
    activityId:   '',
    activityName: '',
    name:         '',
    description:  null,
    group:        '',
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ActivitiesStep({ activities, onChange }: ActivitiesStepProps) {
  const [inventoryActivities, setInventoryActivities] = useState<InventoryActivity[]>([]);
  const [loading, setLoading]                         = useState(true);

  // Ensure at least one blank row on mount
  useEffect(() => {
    if (activities.length === 0) onChange([emptyRow()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch inventory activities once
  useEffect(() => {
    setLoading(true);
    serviceInventoryApi
      .getActivities()
      .then(data => setInventoryActivities((data as InventoryActivity[]).filter(a => a.isActive !== false)))
      .finally(() => setLoading(false));
  }, []);

  // ── Row helpers ─────────────────────────────────────────────────────────────

  const updateRow = (idx: number, patch: Partial<ServiceActivityRecord>) => {
    const next = activities.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onChange(next);
  };

  const addRow = () => onChange([...activities, emptyRow()]);

  const removeRow = (idx: number) => {
    const next = activities.filter((_, i) => i !== idx);
    onChange(next.length ? next : [emptyRow()]);
  };

  const handleGroupSelect = (idx: number, activityId: string) => {
    const inv = inventoryActivities.find(a => a.id === activityId);
    if (!inv) return;
    updateRow(idx, {
      activityId:   inv.id,
      activityName: inv.productName,
      group:        inv.productName,
    });
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0">
          <Activity className="w-4 h-4 text-violet-600" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Activities</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add activities included in this service. Select a group from inventory, then give each a name and optional description.
          </p>
        </div>
      </div>

      {/* Rows */}
      <div className="space-y-4">
        {activities.map((row, idx) => (
          <div
            key={idx}
            className="relative border border-stone-200 rounded-xl bg-white p-4 space-y-3 shadow-sm"
          >
            {/* Row number badge */}
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-semibold text-stone-400 uppercase tracking-wider">
                Activity {idx + 1}
              </span>
              {activities.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                  title="Remove activity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Group select (pulls from inventory) */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Group <span className="text-red-500">*</span>
              </label>
              {loading ? (
                <div className="h-9 bg-stone-100 rounded-lg animate-pulse" />
              ) : (
                <div className="relative">
                  <select
                    value={row.activityId}
                    onChange={e => handleGroupSelect(idx, e.target.value)}
                    className={cn(
                      'w-full appearance-none pl-3 pr-8 py-2 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-colors',
                      row.activityId ? 'border-stone-300 text-stone-900' : 'border-stone-200 text-stone-400',
                    )}
                  >
                    <option value="">Select group…</option>
                    {inventoryActivities.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.productName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none" />
                </div>
              )}
              {inventoryActivities.length === 0 && !loading && (
                <p className="text-[11px] text-amber-600 mt-1">
                  No activities found in inventory. Add them under Settings → Inventory → Activities.
                </p>
              )}
            </div>

            {/* Name */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={row.name}
                onChange={e => updateRow(idx, { name: e.target.value })}
                placeholder="e.g. Full-day Everest Base Camp trek"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 placeholder:text-stone-300 transition-colors"
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Description <span className="text-stone-400 font-normal">(optional)</span>
              </label>
              <textarea
                value={row.description ?? ''}
                onChange={e => updateRow(idx, { description: e.target.value || null })}
                placeholder="Additional details about this activity…"
                rows={2}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 placeholder:text-stone-300 resize-none transition-colors"
              />
            </div>
          </div>
        ))}
      </div>

      {/* Add row button */}
      <button
        type="button"
        onClick={addRow}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-violet-300 text-violet-600 text-sm font-medium hover:bg-violet-50 hover:border-violet-400 transition-colors w-full justify-center"
      >
        <Plus className="w-4 h-4" />
        Add another activity
      </button>
    </div>
  );
}