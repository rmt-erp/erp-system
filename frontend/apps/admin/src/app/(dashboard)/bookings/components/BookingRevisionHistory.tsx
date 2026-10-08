'use client';

import { ExternalLink } from 'lucide-react';
import type { BookingRevisionSummary } from '@/lib/api/bookingApi';
import {
  scopeLabel,
  tripChangeLines,
  daysLabel,
  formatWhen,
  latestRevisionNumber,
  revisionHref,
  versionLabel,
} from '@/lib/booking-revision-view';

const money = (n: number) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** One-line price effect of a version, e.g. "Total USD 1,200 → 1,350", or null for the baseline. */
export function costingSummary(r: BookingRevisionSummary): string | null {
  if (r.kind === 'original') return null;
  const c = r.changes?.costing;
  if (!c) return 'Price unchanged';
  if (!c.changed) return 'Costing updated, total unchanged';
  return `Total ${c.currency} ${money(c.oldTotal)} → ${money(c.newTotal)}`;
}

/**
 * Every version of the booking, newest first: who made it, when, which days,
 * what changed line by line, the price effect and the reason given.
 * Used by the "Amendments" tab of the booking page and the version page.
 */
export function BookingRevisionHistory({
  bookingId,
  revisions,
  highlight,
}: {
  bookingId: string;
  revisions: BookingRevisionSummary[];
  /** Version number to mark as the one being viewed. */
  highlight?: number;
}) {
  const latest = latestRevisionNumber(revisions);
  const sorted = [...revisions].sort((a, b) => b.revisionNumber - a.revisionNumber);

  if (sorted.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 py-12 text-center">
        <p className="text-sm font-medium text-slate-700">This booking has not been amended.</p>
        <p className="text-xs text-slate-400 mt-1">Every amendment will be listed here with who made it and what changed.</p>
      </div>
    );
  }

  return (
    <ol className="space-y-3">
      {sorted.map((r) => {
        const price = costingSummary(r);
        const dayChanges = r.changes?.days ?? [];
        const tripLines = tripChangeLines(r);
        return (
          <li
            key={r.id}
            className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${
              highlight === r.revisionNumber ? 'border-sky-300 ring-1 ring-sky-200' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {versionLabel(r)}
                  {r.revisionNumber === latest && (
                    <span className="ml-2 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Latest
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {r.kind === 'original'
                    ? `The booking as it was when locked. Saved ${formatWhen(r.createdAt)}.`
                    : `${formatWhen(r.createdAt)}${r.createdByName ? ` by ${r.createdByName}` : ''}`}
                </p>
              </div>
              <a
                href={revisionHref(bookingId, r.revisionNumber, latest)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              >
                View in new tab
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            </div>

            {r.kind === 'amendment' && (
              <div className="px-5 py-3.5 space-y-3">
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                  {r.scope && <span>Amended: <span className="font-medium text-slate-700">{scopeLabel(r.scope)}</span></span>}
                  {daysLabel(r.amendedDayNumbers) && <span>Selected: <span className="font-medium text-slate-700">{daysLabel(r.amendedDayNumbers)}</span></span>}
                  {price && <span className="font-medium text-slate-700">{price}</span>}
                </div>

                {dayChanges.length > 0 ? (
                  <div className="space-y-2">
                    {dayChanges.map((d) => (
                      <div key={d.dayNumber} className="rounded-lg bg-slate-50 px-3 py-2">
                        <p className="text-xs font-semibold text-slate-700">Day {d.dayNumber}</p>
                        <ul className="mt-1 space-y-0.5">
                          {d.lines.map((line, i) => (
                            <li key={i} className="text-xs text-slate-600">{line}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : tripLines.length === 0 ? (
                  <p className="text-xs text-slate-400">No itinerary content changed in this version.</p>
                ) : null}

                {tripLines.length > 0 && (
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs font-semibold text-slate-700">Trip details</p>
                    <ul className="mt-1 space-y-0.5">
                      {tripLines.map((line, i) => (
                        <li key={i} className="text-xs text-slate-600">{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {r.reason && (
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">Reason: </span>
                    {r.reason}
                  </p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}