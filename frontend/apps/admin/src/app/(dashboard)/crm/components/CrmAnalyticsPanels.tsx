'use client';

import { useQuery } from '@tanstack/react-query';
import { BarChart3, GitBranch, Percent } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmAnalyticsApi } from '@/lib/api/crmAnalyticsApi';

function formatMoney(amount: number, currency: string) {
  return amount.toLocaleString(undefined, { style: 'currency', currency, maximumFractionDigits: 0 });
}

function formatMultiCurrency(byCurrency: Record<string, number>) {
  const entries = Object.entries(byCurrency).filter(([, v]) => v > 0);
  if (entries.length === 0) return '—';
  return entries.map(([cur, val]) => formatMoney(val, cur)).join(' · ');
}

function StatusLabel({ status }: { status: string }) {
  return <span className="capitalize">{status.replace(/_/g, ' ')}</span>;
}

function CardShell({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ElementType;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b border-border/70 bg-muted/20 px-5 py-4">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-8 w-full animate-pulse rounded-lg bg-muted/60" />
      ))}
    </div>
  );
}

/**
 * Phase 5 — CRM analytics. Extends crm/page.tsx (items 1-3; item 4 is
 * RemindersSummaryCard, fetched separately since it's also embedded on the
 * main dashboard) with pipeline value by stage, lead-source → won-quotation
 * → booking-revenue funnel, and quotation win-rate/time-to-close — all
 * newly possible because Phase 1 linked Lead → Quotation → Itinerary →
 * Booking with real foreign keys instead of ad-hoc lookups.
 */
export function CrmAnalyticsPanels() {
  const { data, isLoading } = useQuery({
    queryKey: ['crm-analytics'],
    queryFn: () => crmAnalyticsApi.get(),
    staleTime: 60_000,
  });

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Item 1 — Pipeline value by stage */}
      <CardShell icon={BarChart3} title="Pipeline by Stage" subtitle="Leads and quotations at each stage">
        {isLoading || !data ? (
          <SkeletonRows />
        ) : (
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Leads
              </p>
              <div className="space-y-1.5">
                {data.pipelineByStage.leadsByStatus.map((row) => (
                  <div key={row.status} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      <StatusLabel status={row.status} />
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">{row.count}</span>
                  </div>
                ))}
                {data.pipelineByStage.leadsByStatus.length === 0 && (
                  <p className="text-xs text-muted-foreground">No leads yet.</p>
                )}
              </div>
            </div>

            <div className="border-t border-border/60 pt-3.5">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Quotations
              </p>
              <div className="space-y-2">
                {data.pipelineByStage.quotationsByStatus.map((row) => (
                  <div key={row.status} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      <StatusLabel status={row.status} /> <span className="text-xs">({row.count})</span>
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatMultiCurrency(row.valueByCurrency)}
                    </span>
                  </div>
                ))}
                {data.pipelineByStage.quotationsByStatus.length === 0 && (
                  <p className="text-xs text-muted-foreground">No quotations yet.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </CardShell>

      {/* Item 2 — Lead-source → won-quotation-value → booking revenue */}
      <CardShell icon={GitBranch} title="Revenue by Lead Source" subtitle="Won quotations vs. actual booking revenue">
        {isLoading || !data ? (
          <SkeletonRows />
        ) : data.funnelBySource.length === 0 ? (
          <p className="text-xs text-muted-foreground">No leads yet.</p>
        ) : (
          <div className="space-y-3">
            {data.funnelBySource
              .slice()
              .sort((a, b) => b.leadCount - a.leadCount)
              .map((row) => (
                <div key={row.source} className="rounded-xl border border-border/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium capitalize text-foreground">
                      {row.source.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs text-muted-foreground">{row.leadCount} leads</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-muted-foreground">Won quotations</p>
                      <p className="font-semibold tabular-nums text-foreground">
                        {formatMultiCurrency(row.wonQuotationValueByCurrency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Booking revenue</p>
                      <p className="font-semibold tabular-nums text-emerald-600">
                        {formatMultiCurrency(row.bookingRevenueByCurrency)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        )}
      </CardShell>

      {/* Item 3 — Quotation win-rate and average time-to-close */}
      <CardShell icon={Percent} title="Quotation Performance" subtitle="Win rate and time-to-close, closed quotations only">
        {isLoading || !data ? (
          <SkeletonRows count={3} />
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] text-muted-foreground">Win rate</p>
                <p
                  className={cn(
                    'text-2xl font-bold tabular-nums',
                    data.quotationConversion.winRate >= 50 ? 'text-emerald-600' : 'text-foreground',
                  )}
                >
                  {data.quotationConversion.winRate}%
                </p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>{data.quotationConversion.wonCount} won</p>
                <p>{data.quotationConversion.lostCount} lost</p>
              </div>
            </div>

            <div className="border-t border-border/60 pt-3.5">
              <p className="text-[11px] text-muted-foreground">Avg. time to close</p>
              <p className="text-xl font-bold tabular-nums text-foreground">
                {data.quotationConversion.avgTimeToCloseDays !== null
                  ? `${data.quotationConversion.avgTimeToCloseDays} days`
                  : '—'}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">From sent to accepted/rejected</p>
            </div>
          </div>
        )}
      </CardShell>
    </div>
  );
}