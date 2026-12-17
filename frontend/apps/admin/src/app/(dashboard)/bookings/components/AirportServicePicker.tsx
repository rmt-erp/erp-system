'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Car, Loader2, Pencil, Search, X } from 'lucide-react';
import { fetchAirportServices, fetchOtherTransportServices, type AirportService } from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// Pick ONE transport service whose name includes "airport arrival" / "airport departure" (any letter case).
// Looks and works like the hotel card of a pre / post night (AdditionalHotelPicker.tsx): a card with the chosen
// service and a Select / Change button that opens a search list, where each row has its own Select button.
// Used by "Custom transport" (PaxCustomTransport.tsx) and by the Edit form of a saved transfer
// (SavedTransfersEditor.tsx). It reads the same list as the Airport arrival / departure steps of the modal.
// With `other` it lists the OTHER transport services instead: every transport service that is NOT an airport arrival /
// departure one (used by the "Other transport" step and by the Edit form of a saved other transport).
// ─────────────────────────────────────────────────────────────────────────────

export function AirportServicePicker({
  kind,
  other = false,
  value,
  disabled,
  onPick,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  /** List the transport services that are NOT airport arrival / departure ones (`kind` is then not used for the list). */
  other?: boolean;
  /** The chosen service (null = none yet). */
  value: AirportService | null;
  disabled?: boolean;
  onPick: (service: AirportService) => void;
}) {
  const [search, setSearch] = useState('');
  // Nothing chosen yet → the list is open straight away, like choosing a hotel; once chosen it folds into the card.
  const [open, setOpen] = useState(false);
  const phrase = kind === 'airport_arrival' ? 'airport arrival' : 'airport departure';
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: other ? ['booking-additional-other-transport-services'] : ['booking-additional-airport-services', kind],
    queryFn: () => (other ? fetchOtherTransportServices() : fetchAirportServices(kind)),
    staleTime: 5 * 60 * 1000,
    enabled: open,
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q));
  }, [data, search]);

  const pick = (s: AirportService) => {
    onPick(s);
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">
          <Car className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{value ? value.name : 'No service selected'}</p>
          <p className="text-[11px] text-slate-500">
            {value
              ? (value.code ? `${value.code} · ` : '') + 'Press Change to use a different service.'
              : other
                ? 'Press Select to choose a transport service.'
                : `Press Select to choose a service with “${phrase}” in its name.`}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {open ? <X className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
          {open ? 'Close' : value ? 'Change' : 'Select'}
        </button>
      </div>

      {open && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              autoFocus
              value={search}
              disabled={disabled}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={other ? 'Search transport services' : `Search services with “${phrase}” in the name`}
              aria-label="Search transport services"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
            />
          </div>

          <div className="max-h-[26vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {isLoading && (
              <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading transport services…
              </div>
            )}
            {isError && (
              <div className="px-4 py-5 text-center text-xs text-red-600">
                Could not load the transport services.{' '}
                <button type="button" onClick={() => refetch()} className="font-semibold underline">
                  Try again
                </button>
              </div>
            )}
            {!isLoading && !isError && shown.length === 0 && (
              <p className="px-4 py-5 text-center text-xs text-slate-400">
                {(data ?? []).length === 0
                  ? other
                    ? 'There is no other transport service (every transport service is an airport arrival / departure one).'
                    : `No transport service has “${phrase}” in its name.`
                  : 'No service matches your search.'}
              </p>
            )}
            {shown.map((s) => {
              const on = value?.id === s.id;
              return (
                <div key={s.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{s.name}</span>
                    {s.code && <span className="block truncate text-[11px] text-slate-400">{s.code}</span>}
                  </span>
                  {on && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Selected</span>}
                  <button
                    type="button"
                    disabled={disabled || on}
                    onClick={() => pick(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Select
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}