'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Search } from 'lucide-react';
import { fetchAirportServices, type AirportService } from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// Pick ONE transport service whose name includes "airport arrival" / "airport departure" (any letter case).
// Used by "Custom transport" (PaxCustomTransport.tsx) and by the Edit form of a saved transfer
// (SavedTransfersEditor.tsx). It reads the same list as the Airport arrival / departure steps of the modal.
// ─────────────────────────────────────────────────────────────────────────────

export function AirportServicePicker({
  kind,
  value,
  disabled,
  onPick,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  /** The chosen service (null = none yet). */
  value: AirportService | null;
  disabled?: boolean;
  onPick: (service: AirportService) => void;
}) {
  const [search, setSearch] = useState('');
  const phrase = kind === 'airport_arrival' ? 'airport arrival' : 'airport departure';
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['booking-additional-airport-services', kind],
    queryFn: () => fetchAirportServices(kind),
    staleTime: 5 * 60 * 1000,
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q));
  }, [data, search]);

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          value={search}
          disabled={disabled}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search services with “${phrase}” in the name`}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
        />
      </div>

      <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
        {isLoading && (
          <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading transport services…
          </div>
        )}
        {isError && (
          <div className="px-3 py-3 text-center text-xs text-red-600">
            Could not load the transport services.{' '}
            <button type="button" onClick={() => refetch()} className="font-semibold underline">
              Try again
            </button>
          </div>
        )}
        {!isLoading && !isError && shown.length === 0 && (
          <p className="px-3 py-3 text-center text-xs text-slate-400">
            {(data ?? []).length === 0 ? `No transport service has “${phrase}” in its name.` : 'No service matches your search.'}
          </p>
        )}
        {shown.map((s) => {
          const on = value?.id === s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => onPick(s)}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed ${on ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-slate-800">{s.name}</span>
                {s.code && <span className="block text-[11px] text-slate-400">{s.code}</span>}
              </span>
              {on && <Check className="h-3.5 w-3.5 shrink-0 text-slate-700" />}
            </button>
          );
        })}
      </div>

      {value && !shown.some((s) => s.id === value.id) && <p className="text-[11px] text-slate-500">Selected: {value.name}</p>}
    </div>
  );
}