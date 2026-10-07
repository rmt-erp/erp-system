'use client';

import { ChevronDown, ExternalLink, History } from 'lucide-react';
import type { BookingRevisionSummary } from '@/lib/api/bookingApi';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDay, latestRevisionNumber, revisionHref, versionLabel } from '@/lib/booking-revision-view';

/**
 * "Version 3" dropdown on the booking page (and on an old version's page).
 * Choosing a version opens it in a NEW TAB, so the current and the older
 * version can sit side by side for comparing. The latest version opens the
 * booking page itself, which always shows the latest data.
 *
 * `viewing` is the version number of the page the switcher is on; the live
 * booking page passes nothing (it is always the latest).
 */
export function BookingVersionSwitcher({
  bookingId,
  revisions,
  viewing,
}: {
  bookingId: string;
  /** Newest first, as returned by GET /bookings/:id/revisions. */
  revisions: BookingRevisionSummary[];
  viewing?: number;
}) {
  const latest = latestRevisionNumber(revisions);
  if (revisions.length === 0) return null;
  const current = viewing ?? latest;
  const sorted = [...revisions].sort((a, b) => b.revisionNumber - a.revisionNumber);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <History className="w-3.5 h-3.5 text-slate-400" />
          Version {current}
          {current === latest && <span className="text-slate-400 font-normal">(latest)</span>}
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-[11px] font-normal text-slate-400">
          Opens in a new tab, so you can compare side by side
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {sorted.map((r) => (
          <DropdownMenuItem key={r.id} asChild disabled={r.revisionNumber === current}>
            <a
              href={revisionHref(bookingId, r.revisionNumber, latest)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start justify-between gap-3"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-800">
                  {versionLabel(r)}
                  {r.revisionNumber === latest && <span className="ml-1.5 text-[10px] font-semibold text-emerald-600">Latest</span>}
                  {r.revisionNumber === current && <span className="ml-1.5 text-[10px] font-semibold text-sky-600">Viewing</span>}
                </span>
                <span className="block text-[11px] text-slate-400 truncate">
                  {formatDay(r.createdAt)}
                  {r.kind === 'original' ? ', as locked' : r.createdByName ? `, ${r.createdByName}` : ''}
                </span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5" />
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}