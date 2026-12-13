'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, Pencil, ShoppingBag } from 'lucide-react';
import { bookingApi, type EditLogEntry } from '@/lib/api/bookingApi';
import { formatWhen } from '@/lib/booking-revision-view';
import { AREA_ICON, AREA_TONE, BookingAmendmentLogs, ChangeRow } from './BookingAmendmentLogs';
import { ExtraSaleLogs, useExtraSaleLogs } from './ExtraSaleLog';

/** Column headings shown above the before → after rows on wider screens. */
function ColumnHeadings() {
  return (
    <div className="hidden px-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:grid sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3">
      <span>What changed</span>
      <span className="text-rose-400">Before</span>
      <span className="w-3.5" />
      <span className="text-emerald-500">Now</span>
    </div>
  );
}

function EditEntryCard({ entry, isLatest }: { entry: EditLogEntry; isLatest: boolean }) {
  const rowCount = entry.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.changes.length, 0), 0);
  return (
    <li className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
            <Pencil className="h-4 w-4 text-slate-400" />
            {entry.headline}
            {isLatest && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Latest
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Edited {formatWhen(entry.createdAt)}
            {entry.createdByName ? ` by ${entry.createdByName}` : ''}
            {' · '}
            {rowCount} change{rowCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {entry.sections.map((s) => {
            const Icon = AREA_ICON[s.area];
            return (
              <span key={s.area} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${AREA_TONE[s.area]}`}>
                <Icon className="h-3 w-3" />
                {s.title}
              </span>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 px-5 py-4">
        {entry.sections.length === 0 && <p className="text-xs text-slate-400">No readable changes were recorded for this edit.</p>}

        {entry.sections.map((section) => {
          const Icon = AREA_ICON[section.area];
          return (
            <div key={section.area} className="space-y-2">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <Icon className="h-3.5 w-3.5" />
                {section.title}
              </p>
              {section.groups.map((group, gi) => (
                <div key={`${group.title}-${gi}`} className="rounded-lg bg-slate-50 px-3 py-2.5">
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">{group.title}</p>
                  <ColumnHeadings />
                  <ul className="mt-1 space-y-1.5">
                    {group.changes.map((c, i) => (
                      <ChangeRow key={i} change={c} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </li>
  );
}

/**
 * Edit Logs: every save of the booking Edit page, newest first — what was changed (itinerary, travel dates,
 * pax details, pricing, booking details), what it was BEFORE and what it is NOW. Visible to everyone who can
 * open the booking.
 */
export function BookingEditLogs({ bookingId }: { bookingId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['booking-edit-logs', bookingId],
    queryFn: () => bookingApi.listEditLogs(bookingId),
    // Coming back from the Edit page must always show the newest edits.
    refetchOnMount: 'always',
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
        <p className="text-xs text-slate-400">Loading edit logs…</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <p className="text-sm font-medium text-slate-700">The edit logs could not be loaded.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          Try again
        </button>
      </div>
    );
  }

  const entries = data ?? [];
  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <p className="text-sm font-medium text-slate-700">This booking has not been edited yet.</p>
        <p className="mt-1 text-xs text-slate-400">Every save on the Edit page will be listed here with what it was before and what it is now.</p>
      </div>
    );
  }

  return (
    <ol className="space-y-3">
      {entries.map((e, i) => (
        <EditEntryCard key={e.id} entry={e} isLatest={i === 0} />
      ))}
    </ol>
  );
}

type LogsView = 'amendments' | 'edits' | 'extra';

/**
 * The "Amendment Logs" tab of the booking page: three clearly separated sections —
 * Amendment Logs (amendments of a locked booking), Edit Logs (saves of the Edit page) and
 * Extra Sales Logs (amendments of the extra sales of this booking).
 */
export function BookingLogsPanel({ bookingId, initialView = 'amendments' }: { bookingId: string; initialView?: LogsView }) {
  const [view, setView] = useState<LogsView>(initialView);

  // Same query keys as the two lists below, so these only read the shared cache (no extra requests).
  const { data: amendmentLogs } = useQuery({
    queryKey: ['booking-revisions', 'logs', bookingId],
    queryFn: () => bookingApi.listAmendmentLogs(bookingId),
    retry: false,
  });
  const { data: editLogs } = useQuery({
    queryKey: ['booking-edit-logs', bookingId],
    queryFn: () => bookingApi.listEditLogs(bookingId),
    refetchOnMount: 'always',
    retry: false,
  });

  const { data: extraLogs } = useExtraSaleLogs(bookingId);

  const options: { key: LogsView; label: string; count: number | undefined; Icon: typeof History }[] = [
    { key: 'amendments', label: 'Amendment Logs', count: amendmentLogs?.length, Icon: History },
    { key: 'edits', label: 'Edit Logs', count: editLogs?.length, Icon: Pencil },
    { key: 'extra', label: 'Extra Sales Logs', count: extraLogs?.length, Icon: ShoppingBag },
  ];

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
        {options.map(({ key, label, count, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {typeof count === 'number' && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${view === key ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-600'}`}>
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === 'amendments' ? (
        <div>
          <p className="mb-3 text-xs text-slate-500">Amendments of the confirmed booking, latest first.</p>
          <BookingAmendmentLogs bookingId={bookingId} />
        </div>
      ) : view === 'extra' ? (
        <div>
          <p className="mb-3 text-xs text-slate-500">
            Amendments of the extra sales of this booking, latest first: who asked, who approved, and what changed (before and now).
          </p>
          <ExtraSaleLogs bookingId={bookingId} />
        </div>
      ) : (
        <div>
          <p className="mb-3 text-xs text-slate-500">Every save on the Edit page, latest first: what was changed, what it was before and what it is now.</p>
          <BookingEditLogs bookingId={bookingId} />
        </div>
      )}
    </div>
  );
}