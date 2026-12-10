'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, FileText, Receipt, Users, Wrench } from 'lucide-react';
import { bookingApi, type AmendmentLogChange, type AmendmentLogEntry, type AmendmentLogSection } from '@/lib/api/bookingApi';
import { formatWhen } from '@/lib/booking-revision-view';

export const AREA_ICON: Record<AmendmentLogSection['area'], typeof FileText> = {
  itinerary: FileText,
  dates: CalendarDays,
  pax: Users,
  pricing: Receipt,
  other: Wrench,
};

export const AREA_TONE: Record<AmendmentLogSection['area'], string> = {
  itinerary: 'bg-violet-50 text-violet-700 border-violet-200',
  dates: 'bg-sky-50 text-sky-700 border-sky-200',
  pax: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pricing: 'bg-amber-50 text-amber-800 border-amber-200',
  other: 'bg-slate-50 text-slate-600 border-slate-200',
};

/** One before → after row. A row with neither side is a plain note (older versions only stored text lines). */
export function ChangeRow({ change }: { change: AmendmentLogChange }) {
  const { label, before, after } = change;
  if (before === null && after === null) {
    return <li className="text-xs text-slate-600">{label}</li>;
  }
  return (
    <li className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start sm:gap-3">
      <span className="text-xs font-medium text-slate-700">{label}</span>
      <span className="min-w-0 break-words rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-700">
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-rose-400 sm:hidden">Before</span>
        {before === null ? <span className="italic text-rose-400">—</span> : <span className="line-through decoration-rose-300">{before}</span>}
      </span>
      <ArrowRight className="hidden h-3.5 w-3.5 self-center text-slate-300 sm:block" />
      <span className="min-w-0 break-words rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-500 sm:hidden">Now</span>
        {after === null ? <span className="italic text-emerald-500">removed</span> : after}
      </span>
    </li>
  );
}

function EntryCard({ entry, isLatest }: { entry: AmendmentLogEntry; isLatest: boolean }) {
  return (
    <li className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">
            {entry.headline}
            {isLatest && (
              <span className="ml-2 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Latest
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Version {entry.revisionNumber}
            {entry.previousRevisionNumber ? ` (changed from version ${entry.previousRevisionNumber})` : ''}
            {' · '}
            {formatWhen(entry.createdAt)}
            {entry.createdByName ? ` by ${entry.createdByName}` : ''}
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
        {entry.reason && (
          <p className="text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Reason: </span>
            {entry.reason}
          </p>
        )}

        {entry.sections.length === 0 && (
          <p className="text-xs text-slate-400">No readable changes were recorded for this version.</p>
        )}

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
                  <ul className="space-y-1.5">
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
 * Amendment Logs: the full history of amendments of a booking, newest first — for every user who can open the
 * booking. Each amendment says what kind of change it was (itinerary, pax details, travel dates, pricing) and
 * shows what it was BEFORE and what it is NOW.
 */
export function BookingAmendmentLogs({ bookingId }: { bookingId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    // Starts with 'booking-revisions' so every amendment flow that refreshes the revisions refreshes this too.
    queryKey: ['booking-revisions', 'logs', bookingId],
    queryFn: () => bookingApi.listAmendmentLogs(bookingId),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
        <p className="text-xs text-slate-400">Loading amendment logs…</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <p className="text-sm font-medium text-slate-700">The amendment logs could not be loaded.</p>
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
        <p className="text-sm font-medium text-slate-700">This booking has not been amended.</p>
        <p className="mt-1 text-xs text-slate-400">Every amendment will be listed here with what it was before and what it is now.</p>
      </div>
    );
  }

  return (
    <ol className="space-y-3">
      {entries.map((e, i) => (
        <EntryCard key={e.id} entry={e} isLatest={i === 0} />
      ))}
    </ol>
  );
}