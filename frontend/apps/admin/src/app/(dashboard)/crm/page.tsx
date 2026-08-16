'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Users, Flame, Thermometer, Snowflake, TrendingUp } from 'lucide-react';
import { leadsApi } from '@/lib/api/leadsApi';
import type { LeadStats } from '../../types/lead';
import { LeadTemperature } from '../../types/lead';

function statCount(stats: LeadStats | null, value: string) {
  if (!stats) return 0;
  const row = stats.byTemperature?.find((r: any) => r.temperature === value);
  return row ? Number(row.count) : 0;
}

export default function CRMPage() {
  const [stats, setStats] = useState<LeadStats | null>(null);

  useEffect(() => {
    leadsApi
      .stats()
      .then(setStats)
      .catch(() => setStats(null));
  }, []);

  const cards = [
    { label: 'Total Leads', value: stats?.total ?? 0, icon: Users, color: 'text-slate-600 bg-slate-100' },
    { label: 'Hot Leads', value: statCount(stats, LeadTemperature.HOT), icon: Flame, color: 'text-red-600 bg-red-50' },
    { label: 'Warm Leads', value: statCount(stats, LeadTemperature.WARM), icon: Thermometer, color: 'text-amber-600 bg-amber-50' },
    { label: 'Cold Leads', value: statCount(stats, LeadTemperature.COLD), icon: Snowflake, color: 'text-sky-600 bg-sky-50' },
    { label: 'Conversion Rate', value: `${stats?.conversionRate ?? 0}%`, icon: TrendingUp, color: 'text-emerald-600 bg-emerald-50' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">CRM</h1>
        <p className="text-muted-foreground">Manage leads, customers, and communications.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border bg-card text-card-foreground shadow p-6">
            <div className="flex items-center gap-2">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${c.color}`}>
                <c.icon className="h-4 w-4" />
              </div>
              <div className="text-sm font-medium text-muted-foreground">{c.label}</div>
            </div>
            <div className="mt-3 text-2xl font-bold">{c.value}</div>
          </div>
        ))}
      </div>

      <Link
        href="/crm/leads"
        className="group flex items-center justify-between rounded-xl border bg-card p-6 shadow transition-colors hover:border-primary/50"
      >
        <div>
          <h2 className="text-lg font-semibold text-foreground">Lead Management</h2>
          <p className="text-sm text-muted-foreground">
            Track every travel inquiry from first contact to conversion — filter by hot/warm/cold, pipeline stage,
            owner, and follow-up due date.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
      </Link>
    </div>
  );
}