'use client';

import { useEffect, useState } from 'react';
import { Mail, RefreshCw, Search } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEmailLogs } from '@/hooks/use-email-logs';
import { useIsSuperAdmin } from '@/hooks/use-is-super-admin';
import { EmailLogTable } from '@/app/(dashboard)/itinerary/sent-email/components/EmailLogTable';
import { EmailLogStatus, type EmailLogFilters } from '@/app/types/email';

const PAGE_SIZE = 10;

/**
 * "Email Logs" section of the booking's Memo tab: every email that was sent from THIS booking (customer PDF, agent,
 * vendor / reservation, ticketing, guide), newest first, with the exact content, recipients and attachments.
 *
 * It reuses the itinerary Email Logs list + detail drawer, so attachments can be downloaded and deleted here too.
 * Visibility is enforced by the API (GET /email-logs?bookingId=...): a normal user only ever gets the emails THEY sent;
 * a Super Admin gets everyone's, and each card / the opened email then shows who sent it.
 */
export function BookingEmailLogsPanel({ bookingId }: { bookingId: string }) {
  const qc = useQueryClient();
  const isSuperAdmin = useIsSuperAdmin();

  const [filters, setFilters] = useState<EmailLogFilters>({ page: 1, limit: PAGE_SIZE, bookingId });
  const [searchText, setSearchText] = useState('');

  // Typing waits a moment before it hits the API, and always goes back to page 1.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setFilters((f) => ((f.search ?? '') === searchText.trim() ? f : { ...f, search: searchText.trim() || undefined, page: 1 }));
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchText]);

  // A different booking starts again from the first page.
  useEffect(() => {
    setFilters((f) => (f.bookingId === bookingId ? f : { ...f, bookingId, page: 1 }));
  }, [bookingId]);

  const { data, isLoading, isFetching } = useEmailLogs(filters);

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={isSuperAdmin ? 'Search subject, recipient, file name, sender…' : 'Search subject, recipient, file name…'}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm text-slate-800 outline-none focus:border-slate-400"
          />
        </div>

        <select
          value={filters.status ?? ''}
          onChange={(e) => setFilters((f) => ({ ...f, status: (e.target.value || undefined) as EmailLogStatus | undefined, page: 1 }))}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value={EmailLogStatus.SENT}>Sent</option>
          <option value={EmailLogStatus.FAILED}>Failed</option>
        </select>

        <button
          type="button"
          onClick={() => qc.invalidateQueries({ queryKey: ['email-logs'] })}
          disabled={isFetching}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
        <Mail className="h-3 w-3" />
        {data
          ? `${data.total.toLocaleString()} ${isSuperAdmin ? 'emails sent from this booking by everyone' : 'emails you sent from this booking'}`
          : 'Loading emails…'}
      </p>

      <EmailLogTable
        data={data}
        isLoading={isLoading}
        filters={filters}
        onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
        showSender={isSuperAdmin}
      />
    </div>
  );
}