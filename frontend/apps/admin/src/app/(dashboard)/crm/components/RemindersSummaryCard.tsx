'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BellRing, CalendarClock, FileWarning, IdCard } from 'lucide-react';
import { Can } from '@/components/can';
import { cn } from '@/lib/utils';
import { crmAnalyticsApi } from '@/lib/api/crmAnalyticsApi';

function formatMoney(amount: number, currency: string) {
  return amount.toLocaleString(undefined, { style: 'currency', currency, maximumFractionDigits: 0 });
}

/**
 * Phase 5, item 4 — "Upcoming reminders" summary. Reads the same
 * source-of-truth fields the Phase 3 schedulers email on (Lead.nextFollowUpDate,
 * Quotation.validTill, CustomerDocument/CustomerFamilyMember expiry dates) via
 * GET /crm/analytics/reminders, but as a forward-looking count rather than a
 * one-time notification — no overlap with MyFollowUpsWidget, which is scoped
 * to the current user's Activity tasks, a different data source entirely.
 *
 * Shared between crm/page.tsx and dashboard/page.tsx (dashboard/page.tsx
 * already embeds MyFollowUpsWidget the same way — this follows that
 * precedent rather than being duplicated per page).
 *
 * `hideWhenEmpty`: the main dashboard only shows this card when there is at least one reminder;
 * the CRM page keeps showing it (with zeros) so the section is always there.
 */
export function RemindersSummaryCard({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const { data, isLoading } = useQuery({
    queryKey: ['crm-upcoming-reminders'],
    queryFn: () => crmAnalyticsApi.getReminders(),
    staleTime: 60_000,
  });

  const quotationValueEntries = data ? Object.entries(data.quotationsExpiring.totalValueByCurrency) : [];

  // `hideWhenEmpty` (used on the main dashboard): render nothing while loading, on error, and when
  // there is not a single reminder (no overdue / upcoming follow-ups, expiring quotations or documents).
  if (hideWhenEmpty) {
    if (isLoading || !data) return null;
    const total =
      data.followUps.overdue +
      data.followUps.dueThisWeek +
      data.quotationsExpiring.count +
      data.documentsExpiring.count;
    if (total === 0) return null;
  }

  return (
    <Can permission="crm.leads.view">
      <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-5 py-4">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Upcoming Reminders</h2>
          </div>
          <Link
            href="/crm"
            className="flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            View CRM
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-3">
          {isLoading || !data ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/60" />
            ))
          ) : (
            <>
              <Link
                href="/crm/leads?followUp=overdue"
                className="group flex flex-col justify-between rounded-xl border border-border/70 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="flex items-center gap-2 text-muted-foreground">
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span className="text-xs font-medium">Lead follow-ups</span>
                </div>
                <div className="mt-2">
                  <span
                    className={cn(
                      'text-xl font-bold tabular-nums',
                      data.followUps.overdue > 0 ? 'text-rose-600' : 'text-foreground',
                    )}
                  >
                    {data.followUps.overdue}
                  </span>
                  <span className="ml-1 text-[11px] text-muted-foreground">overdue</span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {data.followUps.dueThisWeek} due in the next 7 days
                </p>
              </Link>

              <Link
                href="/crm/quotations"
                className="group flex flex-col justify-between rounded-xl border border-border/70 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="flex items-center gap-2 text-muted-foreground">
                  <FileWarning className="h-3.5 w-3.5" />
                  <span className="text-xs font-medium">Quotations expiring</span>
                </div>
                <div className="mt-2">
                  <span
                    className={cn(
                      'text-xl font-bold tabular-nums',
                      data.quotationsExpiring.count > 0 ? 'text-amber-600' : 'text-foreground',
                    )}
                  >
                    {data.quotationsExpiring.count}
                  </span>
                  <span className="ml-1 text-[11px] text-muted-foreground">
                    in the next {data.quotationsExpiring.windowDays} days
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {quotationValueEntries.length > 0
                    ? quotationValueEntries.map(([cur, val]) => formatMoney(val, cur)).join(' · ')
                    : 'No value at risk'}
                </p>
              </Link>

              <Link
                href="/crm/customers"
                className="group flex flex-col justify-between rounded-xl border border-border/70 p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="flex items-center gap-2 text-muted-foreground">
                  <IdCard className="h-3.5 w-3.5" />
                  <span className="text-xs font-medium">Documents expiring</span>
                </div>
                <div className="mt-2">
                  <span
                    className={cn(
                      'text-xl font-bold tabular-nums',
                      data.documentsExpiring.count > 0 ? 'text-sky-600' : 'text-foreground',
                    )}
                  >
                    {data.documentsExpiring.count}
                  </span>
                  <span className="ml-1 text-[11px] text-muted-foreground">
                    in the next {data.documentsExpiring.windowDays} days
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Passports &amp; visas</p>
              </Link>
            </>
          )}
        </div>
      </div>
    </Can>
  );
}