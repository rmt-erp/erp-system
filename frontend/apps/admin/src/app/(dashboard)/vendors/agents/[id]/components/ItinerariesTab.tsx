'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { MapPin, ArrowUpRight } from 'lucide-react';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { formatDateForDisplay } from '@/lib/date-format';

export function ItinerariesTab({ agentId }: { agentId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['agent-itineraries', agentId],
    queryFn: () => itineraryApi.list({ agentId }),
  });

  const itineraries = data ?? [];

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    );
  }

  if (itineraries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
        <MapPin className="h-8 w-8 text-muted-foreground/50" />
        <p className="mt-3 text-sm font-medium text-foreground">No itineraries yet</p>
        <p className="mt-1 text-xs text-muted-foreground">Itineraries quoted with this agent will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {itineraries.map((it) => (
        <Link
          key={it.id}
          href={`/itinerary/plan/${it.id}`}
          className="group flex items-center justify-between rounded-xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
        >
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{it.title}</p>
              <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
                {it.status}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {it.destination ?? '—'}
              {it.startDate && it.endDate
                ? ` · ${formatDateForDisplay(it.startDate)} – ${formatDateForDisplay(it.endDate)}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <p className="text-[11px] text-muted-foreground">{it.groupSize} pax</p>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </Link>
      ))}
    </div>
  );
}