'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Users, Flame, Thermometer, Snowflake, TrendingUp, Contact, IdCard, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { leadsApi } from '@/lib/api/leadsApi';
import type { LeadStats } from '../../types/lead';
import { LeadTemperature } from '../../types/lead';
import { CrmAnalyticsPanels } from './components/CrmAnalyticsPanels';
import { RemindersSummaryCard } from './components/RemindersSummaryCard';

function statCount(stats: LeadStats | null, value: string) {
  if (!stats) return 0;
  const row = stats.byTemperature?.find((r: any) => r.temperature === value);
  return row ? Number(row.count) : 0;
}

export default function CRMPage() {
  const [stats, setStats] = useState<LeadStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    leadsApi
      .stats()
      .then(setStats)
      .catch(() => setStats(null))
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: 'Total Leads', value: stats?.total ?? 0, icon: Users, accent: 'bg-slate-600' },
    { label: 'Hot Leads', value: statCount(stats, LeadTemperature.HOT), icon: Flame, accent: 'bg-red-500' },
    { label: 'Warm Leads', value: statCount(stats, LeadTemperature.WARM), icon: Thermometer, accent: 'bg-amber-500' },
    { label: 'Cold Leads', value: statCount(stats, LeadTemperature.COLD), icon: Snowflake, accent: 'bg-sky-500' },
    { label: 'Conversion Rate', value: `${stats?.conversionRate ?? 0}%`, icon: TrendingUp, accent: 'bg-emerald-500' },
  ];

  return (
    <div className="page-enter mx-auto w-full max-w-[1600px] space-y-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Page Header */}
      <div className="border-b border-border/70 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">CRM</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Manage leads, customers, and communications.
        </p>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div
            key={c.label}
            className="card-enter relative overflow-hidden rounded-2xl border border-border/80 bg-card p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5"
          >
            <div
              className={cn(
                'absolute -right-4 -top-4 h-24 w-24 rounded-full opacity-20 blur-2xl',
                c.accent,
              )}
            />
            <div className="relative z-10 flex items-center justify-between">
              <h3 className="text-sm font-medium text-muted-foreground">{c.label}</h3>
              <div
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm',
                  c.accent,
                )}
              >
                <c.icon className="h-4 w-4" />
              </div>
            </div>
            <div className="relative z-10 mt-3 text-3xl font-bold tabular-nums text-foreground">
              {loading ? (
                <span className="inline-block h-8 w-14 animate-pulse rounded-md bg-muted" />
              ) : (
                c.value
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Phase 5 — CRM analytics: pipeline by stage, revenue by lead source, quotation win-rate/time-to-close */}
      <CrmAnalyticsPanels />

      {/* Phase 5, item 4 — upcoming reminders (follow-ups, expiring quotations, expiring documents) */}
      <RemindersSummaryCard />

      {/* Lead Management entry point */}
      <Link
        href="/crm/leads"
        className="card-enter group flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-black/5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Contact className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Lead Management</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Track every travel inquiry from first contact to conversion — filter by hot/warm/cold, pipeline stage,
              owner, and follow-up due date.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 self-end text-sm font-medium text-primary sm:self-center">
          Open
          <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
        </div>
      </Link>

      {/* Customer 360 entry point */}
      <Link
        href="/crm/customers"
        className="card-enter group flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-black/5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <IdCard className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Customers</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Full customer 360 profiles — contact details, family members, documents, loyalty tier and points,
              booking history, and the full activity timeline.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 self-end text-sm font-medium text-primary sm:self-center">
          Open
          <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
        </div>
      </Link>

      {/* Quotations entry point */}
      <Link
        href="/crm/quotations"
        className="card-enter group flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-black/5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Quotations</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Build pricing proposals with line items, send them to leads or customers, track the
              status pipeline through to acceptance, and version revisions without losing history.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 self-end text-sm font-medium text-primary sm:self-center">
          Open
          <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
        </div>
      </Link>
    </div>
  );
}