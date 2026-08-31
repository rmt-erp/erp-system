'use client';

// Itinerary search-and-link picker for the Lead form's "Travel Inquiry"
// section (see LeadForm.tsx). Mirrors party-picker.tsx's debounced
// search + selected-state pattern, but searches Itineraries instead of
// Customers/Leads — a Lead is now linked to a real, user-created Itinerary
// instead of typing destination/package/travel-date in free-text.

import { useEffect, useState } from 'react';
import { Search, MapPin, Users, X, Ban } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { itineraryApi } from '@/lib/api/itineraryApi';

export interface SelectedItinerary {
  id: string;
  title: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  groupSize: number;
  status: 'draft' | 'confirmed' | 'cancelled';
}

function formatDateRange(start: string | null, end: string | null): string | null {
  if (!start && !end) return null;
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return fmt(start ?? end!);
}

const STATUS_META: Record<SelectedItinerary['status'], { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'bg-amber-500/10 text-amber-600 border-amber-500/20' },
  confirmed: { label: 'Confirmed', className: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' },
  cancelled: { label: 'Cancelled', className: 'bg-red-500/10 text-red-600 border-red-500/20' },
};

export function ItineraryPicker({
  value,
  onChange,
  disabled,
  unlinkedOnly = true,
}: {
  value: SelectedItinerary | null;
  onChange: (itinerary: SelectedItinerary | null) => void;
  disabled?: boolean;
  /** Only offer itineraries not already linked to another lead/customer. Defaults to true — the only current caller (Lead form) needs this to avoid a confusing 400 on save. */
  unlinkedOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [results, setResults] = useState<SelectedItinerary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    itineraryApi
      .list({ search: debounced || undefined, unlinked: unlinkedOnly || undefined })
      .then((rows) =>
        rows.map((it) => ({
          id: it.id,
          title: it.title,
          destination: it.destination,
          startDate: it.startDate,
          endDate: it.endDate,
          groupSize: it.groupSize,
          status: it.status,
        })),
      )
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [debounced, open, unlinkedOnly]);

  if (value) {
    const meta = STATUS_META[value.status];
    const dateRange = formatDateRange(value.startDate, value.endDate);
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/30 px-3 py-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            {value.title}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {value.destination ?? '—'}
            {dateRange && <> · {dateRange}</>}
            {value.groupSize ? (
              <>
                {' '}
                · <Users className="inline h-3 w-3 -mt-0.5" /> {value.groupSize}
              </>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${meta.className}`}>
            {meta.label}
          </span>
          {!disabled && (
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onChange(null)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-start text-muted-foreground" disabled={disabled}>
          <Search className="mr-2 h-3.5 w-3.5" /> Search itineraries…
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <div className="p-2">
          <Input
            autoFocus
            placeholder="Search by title or destination…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div className="max-h-64 overflow-y-auto px-1 pb-2">
          {loading && <p className="px-2 py-3 text-xs text-muted-foreground">Searching…</p>}
          {!loading && results.length === 0 && (
            <div className="flex flex-col items-center gap-1 px-2 py-6 text-center">
              <Ban className="h-4 w-4 text-muted-foreground/60" />
              <p className="text-xs text-muted-foreground">
                {unlinkedOnly ? 'No unlinked itineraries found.' : 'No itineraries found.'}
              </p>
              {unlinkedOnly && (
                <p className="max-w-56 text-[10.5px] text-muted-foreground/70">
                  Itineraries already linked to another lead or customer aren't shown here.
                </p>
              )}
            </div>
          )}
          {!loading &&
            results.map((it) => {
              const meta = STATUS_META[it.status];
              const dateRange = formatDateRange(it.startDate, it.endDate);
              return (
                <button
                  key={it.id}
                  onClick={() => {
                    onChange(it);
                    setOpen(false);
                    setSearch('');
                  }}
                  className="flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="truncate font-medium text-foreground">{it.title}</span>
                    <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${meta.className}`}>
                      {meta.label}
                    </span>
                  </span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {it.destination ?? '—'}
                    {dateRange && <> · {dateRange}</>}
                  </span>
                </button>
              );
            })}
        </div>
      </PopoverContent>
    </Popover>
  );
}