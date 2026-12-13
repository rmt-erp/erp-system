'use client';

import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { extraSaleAmendmentsApi, type ExtraSaleAmendment } from '@/lib/api/extraSaleAmendmentsApi';
import { formatWhen } from '@/lib/booking-revision-view';
import { AREA_ICON, AREA_TONE, ChangeRow } from './BookingAmendmentLogs';

const STATUS: Record<ExtraSaleAmendment['status'], { label: string; tone: string }> = {
  pending: { label: 'Request waiting for the Super Admin', tone: 'border-amber-200 bg-amber-50 text-amber-800' },
  approved: { label: 'Confirmed — not edited yet', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  declined: { label: 'Request declined', tone: 'border-slate-200 bg-slate-50 text-slate-600' },
  submitted: { label: 'Edited — waiting for verification', tone: 'border-sky-200 bg-sky-50 text-sky-800' },
  completed: { label: 'Approved and applied', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  rejected: { label: 'Edit declined', tone: 'border-slate-200 bg-slate-50 text-slate-600' },
  cancelled: { label: 'Withdrawn', tone: 'border-slate-200 bg-slate-50 text-slate-600' },
};

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="text-xs text-slate-600">
      <span className="font-semibold text-slate-700">{label}: </span>
      {children}
    </p>
  );
}

function EntryCard({ a, isLatest }: { a: ExtraSaleAmendment; isLatest: boolean }) {
  const st = STATUS[a.status];
  const showChanges = a.status === 'completed' || a.status === 'submitted' || a.status === 'rejected';
  const sections = showChanges ? (a.sections ?? []) : [];
  return (
    <li className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
            <ShoppingBag className="h-4 w-4 text-orange-500" />
            {a.exNumber}
            <span className="font-normal text-slate-500">— {a.headline ?? 'Amendment'}</span>
            {isLatest && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Latest</span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Requested {formatWhen(a.createdAt)}
            {a.requestedByName ? ` by ${a.requestedByName}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.label}</span>
          {sections.map((s, i) => {
            const Icon = AREA_ICON[s.area];
            return (
              <span key={`${s.area}-${i}`} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${AREA_TONE[s.area]}`}>
                <Icon className="h-3 w-3" />
                {s.title}
              </span>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 px-5 py-4">
        {a.reason && <Line label="Reason">{a.reason}</Line>}
        {a.decidedAt && (
          <Line label={a.status === 'declined' ? 'Request declined by' : 'Request confirmed by'}>
            {a.decidedByName ?? 'Super Admin'} · {formatWhen(a.decidedAt)}
            {a.decisionNote ? ` — ${a.decisionNote}` : ''}
          </Line>
        )}
        {a.submittedAt && (
          <Line label="Edited by">
            {a.submittedByName ?? '—'} · {formatWhen(a.submittedAt)}
          </Line>
        )}
        {a.reviewedAt && (
          <Line label={a.status === 'rejected' ? 'Edit declined by' : 'Edit approved by'}>
            {a.reviewedByName ?? 'Super Admin'} · {formatWhen(a.reviewedAt)}
            {a.reviewNote ? ` — ${a.reviewNote}` : ''}
          </Line>
        )}

        {a.status === 'rejected' && sections.length > 0 && (
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Changes that were asked for (not applied)</p>
        )}
        {a.status === 'submitted' && sections.length > 0 && (
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Changes waiting for verification (not applied yet)</p>
        )}

        {sections.map((section, si) => {
          const Icon = AREA_ICON[section.area];
          return (
            <div key={`${section.title}-${si}`} className="space-y-2">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <Icon className="h-3.5 w-3.5" />
                {section.title}
              </p>
              {section.groups.map((group, gi) => (
                <div key={`${group.title}-${gi}`} className="rounded-lg bg-slate-50 px-3 py-2.5">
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

/** The query both the list and the tab counter read, so the count costs no extra request. */
export function useExtraSaleLogs(bookingId: string) {
  return useQuery({
    queryKey: ['extra-sale-amendments', 'by-booking', bookingId],
    queryFn: () => extraSaleAmendmentsApi.byBooking(bookingId),
    refetchOnMount: 'always',
    retry: false,
  });
}

/**
 * Extra Sales Logs: every amendment of the extra sales of this booking (the QT booking, or an extra sale's own booking), newest
 * first — who asked and why, who confirmed, who edited, who approved, and what it was BEFORE and what it is NOW.
 */
export function ExtraSaleLogs({ bookingId }: { bookingId: string }) {
  const { data, isLoading, isError, refetch } = useExtraSaleLogs(bookingId);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
        <p className="text-xs text-slate-400">Loading extra sales logs…</p>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center">
        <p className="text-sm font-medium text-slate-700">The extra sales logs could not be loaded.</p>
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
        <p className="text-sm font-medium text-slate-700">No extra sale has been amended.</p>
        <p className="mt-1 text-xs text-slate-400">Every amendment of an extra sale will be listed here with what it was before and what it is now.</p>
      </div>
    );
  }
  return (
    <ol className="space-y-3">
      {entries.map((a, i) => (
        <EntryCard key={a.id} a={a} isLatest={i === 0} />
      ))}
    </ol>
  );
}