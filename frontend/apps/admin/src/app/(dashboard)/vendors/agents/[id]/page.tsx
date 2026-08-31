'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { inventoryApi } from '@/lib/api/vendorApi';
import { AgentHeader } from './components/AgentHeader';
import { OverviewTab } from './components/OverviewTab';
import { ItinerariesTab } from './components/ItinerariesTab';
import { BookingsTab } from './components/BookingsTab';
import { TimelineTab } from './components/TimelineTab';

type TabKey = 'overview' | 'itineraries' | 'bookings' | 'timeline';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'itineraries', label: 'Itineraries' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'timeline', label: 'Timeline' },
];

/**
 * Agent 360 — reuses the OverviewTab/TimelineTab/BookingsTab pattern from
 * crm/customers/[id]/components (Phase 4, item 2), filtered to this agent's
 * itineraries/bookings via the selectedAgentIds / agentId links already on
 * those entities. No new activity system — the Timeline tab is the same
 * TimelineFeed component the CRM uses, just with entityType="agent".
 */
export default function AgentDetailPage() {
  const params = useParams<{ id: string }>();
  const agentId = params.id;

  const [tab, setTab] = useState<TabKey>('overview');

  const { data: agent, isLoading } = useQuery({
    queryKey: ['agent', agentId],
    queryFn: () => inventoryApi.getAgent(agentId),
    enabled: !!agentId,
  });

  return (
    <Can
      permission="vendors.view"
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action="view this agent" />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {isLoading || !agent ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          </div>
        ) : (
          <>
            <AgentHeader agent={agent} />

            <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-sm">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors',
                    tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              {tab === 'overview' && <OverviewTab agent={agent} />}
              {tab === 'itineraries' && <ItinerariesTab agentId={agent.id} />}
              {tab === 'bookings' && <BookingsTab agentId={agent.id} />}
              {tab === 'timeline' && <TimelineTab agentId={agent.id} />}
            </div>
          </>
        )}
      </div>
    </Can>
  );
}