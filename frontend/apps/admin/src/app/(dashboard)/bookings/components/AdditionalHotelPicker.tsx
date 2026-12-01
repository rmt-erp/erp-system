'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Hotel, Loader2, Pencil, RotateCcw, Search, X } from 'lucide-react';
import { vendorApi } from '@/lib/api/vendorApi';
import { toast } from '@/hooks/use-toast';
import { fetchVendorsByCategory, fetchInventoryRoomTypes } from '@/app/(dashboard)/itinerary/plan/[id]/components/planHelpers';
import { buildHotelLineFromVendor } from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// "Hotel" card of a pre night / post night.
//
//   • By default it shows the hotel the night would extend (taken from the trip) — nothing to do.
//   • "Update" opens a search of every hotel vendor. Picking one replaces the hotel for the nights added AFTER
//     that point (nights already on the "To be added" list keep the hotel they were added with).
//   • "Use trip hotel" goes back to the default.
//
// The picked hotel is turned into a hotel line with its own rate card (buildHotelLineFromVendor), so the next
// step offers that hotel's own room types.
// ─────────────────────────────────────────────────────────────────────────────

const PAGE = 20;

/** Waits `ms` after the last change before the value is used (so a search is not sent on every key). */
function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function HotelCard({
  label,
  hotels,
  isCustom,
  nprPerUsd,
  disabled,
  onPick,
  onReset,
}: {
  /** "pre night" / "post night" — only used in the wording. */
  label: string;
  /** The hotel line(s) the next added night will use. */
  hotels: any[];
  /** True once the user picked a hotel with Update (false = the trip's own hotel). */
  isCustom: boolean;
  /** Exchange rate copied from the trip's own hotel line, so the new line prices the same way. */
  nprPerUsd?: number | null;
  disabled?: boolean;
  onPick: (lines: any[]) => void;
  onReset: () => void;
}) {
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const q = useDebounced(search.trim());

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['booking-additional-hotel-search', q],
    queryFn: () => fetchVendorsByCategory('hotel', q, 1, PAGE),
    enabled: searching,
    staleTime: 60 * 1000,
  });

  const names = Array.from(new Set(hotels.map((h) => String(h?.vendorName ?? '').trim()).filter(Boolean)));
  const currentIds = new Set(hotels.map((h) => String(h?.vendorId ?? '')));

  const pick = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      // The list rows do not carry the rate card, so the full vendor record is loaded (same as the plan page does).
      const [vendor, roomTypes] = await Promise.all([vendorApi.get(id), fetchInventoryRoomTypes().catch(() => [])]);
      const line = buildHotelLineFromVendor(vendor, roomTypes as any[], nprPerUsd);
      onPick([line]);
      if (!Array.isArray(line.hotelInventory) || line.hotelInventory.length === 0) {
        toast({
          title: `${line.vendorName} has no room rates`,
          description: `The ${label} will be saved at this hotel without room types.`,
        });
      }
      setSearching(false);
      setSearch('');
    } catch (e: any) {
      toast({
        title: 'Could not load this hotel',
        description: e?.response?.data?.message ? String(e.response.data.message) : e?.message || 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">
          <Hotel className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-slate-600">Hotel for the {label}</p>
          <p className="truncate text-sm font-semibold text-slate-900">{names.length ? names.join(', ') : 'No hotel selected'}</p>
          <p className="text-[11px] text-slate-500">
            {isCustom
              ? 'Hotel you picked. Applies to the nights you add from now on.'
              : names.length
                ? 'Selected automatically from the trip. Press Update to use a different hotel.'
                : 'The trip has no hotel here. Press Update to choose one.'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isCustom && (
            <button
              type="button"
              disabled={disabled}
              onClick={onReset}
              title="Go back to the hotel of the trip"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-white hover:text-slate-800 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Use trip hotel
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setSearching((v) => !v)}
            aria-expanded={searching}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {searching ? <X className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
            {searching ? 'Close' : 'Update'}
          </button>
        </div>
      </div>

      {searching && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hotels by name, code or city"
              aria-label="Search hotels"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-slate-400"
            />
          </div>

          <div className="max-h-[26vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {isLoading && (
              <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching hotels…
              </div>
            )}
            {isError && (
              <div className="px-4 py-5 text-center text-xs text-red-600">
                Could not load the hotels.{' '}
                <button type="button" onClick={() => refetch()} className="font-semibold underline">
                  Try again
                </button>
              </div>
            )}
            {!isLoading && !isError && (data?.items ?? []).length === 0 && (
              <p className="px-4 py-5 text-center text-xs text-slate-400">{q ? 'No hotel matches your search.' : 'No hotels found.'}</p>
            )}
            {(data?.items ?? []).map((h) => {
              const isCurrent = currentIds.has(h.id);
              return (
                <div key={h.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{h.label}</span>
                    <span className="block truncate text-[11px] text-slate-400">{[h.badge, h.subtitle].filter(Boolean).join(' · ')}</span>
                  </span>
                  {isCurrent && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Selected</span>}
                  <button
                    type="button"
                    disabled={!!busyId || isCurrent}
                    onClick={() => pick(h.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busyId === h.id && <Loader2 className="h-3 w-3 animate-spin" />}
                    Select
                  </button>
                </div>
              );
            })}
          </div>
          {(data?.total ?? 0) > (data?.items.length ?? 0) && (
            <p className="text-[11px] text-slate-400">Showing the first {data?.items.length} hotels — type to narrow the search.</p>
          )}
        </div>
      )}
    </div>
  );
}