'use client';

/**
 * ActivitiesTab
 * ─────────────
 * Read-only tab rendered inside ServiceDetailPage to display the
 * service_activities saved on the service record.
 */

import { Activity } from 'lucide-react';
import type { ServiceActivityRecord } from '@/lib/api/serviceApi';
import { fmtDateDisplay } from './ServiceShared';

interface ActivitiesTabProps {
  activities: ServiceActivityRecord[];
}

export function ActivitiesTab({ activities }: ActivitiesTabProps) {
  if (!activities || activities.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <Activity className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No activities added</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add activities.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">
          Activities ({activities.length})
        </span>
      </div>

      {/* Cards */}
      {activities.map((act, idx) => (
        <div
          key={idx}
          className="border border-stone-200 rounded-xl bg-white p-4 flex gap-4 items-start shadow-sm"
        >
          {/* Index bubble */}
          <div className="w-7 h-7 rounded-full bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0 mt-0.5">
            <span className="text-[11px] font-bold text-violet-600">{idx + 1}</span>
          </div>

          <div className="flex-1 min-w-0">
            {/* Name */}
            <p className="text-sm font-semibold text-stone-900 leading-snug">{act.name || '—'}</p>

            {/* Group badge */}
            {act.group && (
              <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full border border-violet-200 bg-violet-50 text-[11px] font-medium text-violet-700">
                {act.group}
              </span>
            )}

            {/* Description */}
            {act.description && (
              <p className="mt-2 text-xs text-stone-500 leading-relaxed">{act.description}</p>
            )}

            {/* Rate + validity (only shown when set) */}
            {((act.rate ?? 0) > 0 || act.validFrom || act.validUntil) && (
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {(act.rate ?? 0) > 0 && (
                  <span className="text-xs font-semibold tabular-nums rounded-md px-2 py-0.5 border bg-emerald-50 text-emerald-700 border-emerald-200">
                    {(act.currency ?? 'USD') === 'NPR' ? 'NPR ' : '$'}{Number(act.rate).toLocaleString()}
                  </span>
                )}
                {(act.validFrom || act.validUntil) && (
                  <span className="text-[11px] font-mono text-stone-400">
                    {act.validFrom ? fmtDateDisplay(act.validFrom) : '?'} → {act.validUntil ? fmtDateDisplay(act.validUntil) : '?'}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}