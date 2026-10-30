'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import {
  collectHotels, buildHotelSheetModel, downloadHotelBookingsExcel, type HotelOption,
} from '@/lib/export/HotelBookingsExcel';
import {
  collectSectors, buildFlightSheetModel, downloadFlightBookingsExcel, type SectorOption,
} from '@/lib/export/FlightBookingsExcel';
import {
  BedDouble, Plane, Ticket, Layers, FileText, ArrowLeft, Loader2, Search, Check, FileSpreadsheet,
} from 'lucide-react';

// ─────────────────────────────────────────────────────────────────────────────
// Export to Excel — a small wizard opened from the Bookings page header.
//
//   Step 1  What to export?      Hotel · Flight · Activities
//   Step 2  From where?          All bookings · One booking
//   Step 3  Pick what to export  Hotel  → ONE hotel
//                                Flight → one or more sectors (e.g. KTM - LUA, LUA - KTM)
//                                then the sheet downloads.
//
// Built so far: Hotel → All bookings → single hotel, and Flight → All bookings → sectors.
// The other choices are shown but disabled ("Coming soon") so the flow reads the way it will
// once they are added.
//
// "All bookings" means the bookings of the view the person is on (All / Confirm / Block, and
// the chosen itinerary inside Block) — every page of it, not just the 15 rows on screen.
// Cancelled bookings are left out. This dialog only reads data; it never changes a booking.
// ─────────────────────────────────────────────────────────────────────────────

type Step = 'type' | 'scope' | 'pick';
type Kind = 'hotel' | 'flight';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Same filters the bookings list is showing, so "all bookings" = what the person is looking at. */
  bookingType?: 'standard' | 'block';
  itineraryId?: string;
  /** Plain-words description of that view, e.g. "Block bookings". */
  scopeLabel: string;
}

const PAGE_SIZE = 100;

async function fetchAllBookings(bookingType?: 'standard' | 'block', itineraryId?: string): Promise<Booking[]> {
  const out: Booking[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await bookingApi.list({ bookingType, itineraryId, page, limit: PAGE_SIZE, sortBy: 'arrival' });
    out.push(...res.data);
    totalPages = res.meta.totalPages;
    page += 1;
  } while (page <= totalPages && page <= 200);
  return out;
}

function ChoiceCard({
  icon: Icon, title, blurb, onClick, disabled,
}: {
  icon: typeof BedDouble; title: string; blurb: string; onClick?: () => void; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`text-left rounded-xl border p-4 transition-all ${
        disabled
          ? 'border-slate-100 bg-slate-50 cursor-not-allowed opacity-60'
          : 'border-slate-200 bg-white hover:border-slate-400 hover:shadow-sm group'
      }`}
    >
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
        disabled ? 'bg-slate-100 text-slate-400' : 'bg-slate-100 text-slate-600 group-hover:bg-slate-900 group-hover:text-white'
      }`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-sm font-bold text-slate-900">{title}</span>
        {disabled && (
          <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 rounded-full px-2 py-0.5">Coming soon</span>
        )}
      </div>
      <p className="text-xs text-slate-500 mt-1">{blurb}</p>
    </button>
  );
}

export function ExportBookingsExcelDialog({ open, onOpenChange, bookingType, itineraryId, scopeLabel }: Props) {
  const { toast } = useToast();
  const [step, setStep] = useState<Step>('type');
  const [kind, setKind] = useState<Kind>('hotel');
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [hotelKey, setHotelKey] = useState<string | null>(null);
  const [sectorKeys, setSectorKeys] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  // Guards against a slow load finishing after the dialog was closed / reopened.
  const loadToken = useRef(0);

  // Start fresh every time the dialog is opened.
  useEffect(() => {
    if (open) {
      setStep('type');
      setKind('hotel');
      setBookings(null);
      setLoading(false);
      setLoadError(false);
      setHotelKey(null);
      setSectorKeys([]);
      setSearch('');
      setExporting(false);
    } else {
      loadToken.current += 1;
    }
  }, [open]);

  const loadBookings = async () => {
    const token = ++loadToken.current;
    setLoading(true);
    setLoadError(false);
    try {
      const all = await fetchAllBookings(bookingType, itineraryId);
      if (token !== loadToken.current) return;
      setBookings(all);
    } catch {
      if (token !== loadToken.current) return;
      setLoadError(true);
    } finally {
      if (token === loadToken.current) setLoading(false);
    }
  };

  const pickKind = (k: Kind) => {
    setKind(k);
    setSearch('');
    setStep('scope');
  };

  const goPickStep = () => {
    setStep('pick');
    if (!bookings) void loadBookings();
  };

  const toggleSector = (key: string) =>
    setSectorKeys((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const hotels: HotelOption[] = useMemo(() => (bookings && kind === 'hotel' ? collectHotels(bookings) : []), [bookings, kind]);
  const sectors: SectorOption[] = useMemo(() => (bookings && kind === 'flight' ? collectSectors(bookings) : []), [bookings, kind]);
  const visibleHotels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? hotels.filter((h) => h.name.toLowerCase().includes(q)) : hotels;
  }, [hotels, search]);

  const handleExport = async () => {
    if (!bookings) return;
    setExporting(true);
    try {
      if (kind === 'flight') {
        const model = sectorKeys.length ? buildFlightSheetModel(bookings, sectorKeys) : null;
        if (!model) {
          toast({ title: 'Nothing to export', description: 'No booking flies the selected sectors.', variant: 'destructive' });
          return;
        }
        await downloadFlightBookingsExcel(model);
        toast({ title: 'Excel exported', description: `${model.rows.length} booking${model.rows.length === 1 ? '' : 's'}, ${model.sectors.length} sector${model.sectors.length === 1 ? '' : 's'}.` });
      } else {
        if (!hotelKey) return;
        const model = buildHotelSheetModel(bookings, hotelKey);
        if (!model) {
          toast({ title: 'Nothing to export', description: 'No booking stays at this hotel.', variant: 'destructive' });
          return;
        }
        await downloadHotelBookingsExcel(model);
        toast({ title: 'Excel exported', description: `${model.rows.length} booking${model.rows.length === 1 ? '' : 's'} at ${model.hotelName}.` });
      }
      onOpenChange(false);
    } catch {
      toast({ title: 'Could not export to Excel', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  const noun = kind === 'flight' ? 'flight' : 'hotel';
  const titles: Record<Step, { title: string; blurb: string }> = {
    type: { title: 'Export to Excel', blurb: 'What do you want to export?' },
    scope: { title: `Export ${noun} bookings`, blurb: `Where should the ${noun} data come from?` },
    pick: {
      title: `Export ${noun} bookings`,
      blurb: kind === 'flight'
        ? `Pick the sectors — ${scopeLabel.toLowerCase()}, one row per booking.`
        : `Pick the hotel — ${scopeLabel.toLowerCase()}, one row per booking.`,
    },
  };

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => { if (!exporting) onOpenChange(o); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            {titles[step].title}
          </DialogTitle>
          <DialogDescription>{titles[step].blurb}</DialogDescription>
        </DialogHeader>

        {step === 'type' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <ChoiceCard icon={BedDouble} title="Hotel" blurb="Hotel stays, pre / post nights and rooms" onClick={() => pickKind('hotel')} />
            <ChoiceCard icon={Plane} title="Flight" blurb="Flight dates by sector" onClick={() => pickKind('flight')} />
            <ChoiceCard icon={Ticket} title="Activities" blurb="Activities across bookings" disabled />
          </div>
        )}

        {step === 'scope' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ChoiceCard icon={Layers} title="All bookings" blurb={`${scopeLabel} — one row per booking`} onClick={goPickStep} />
            <ChoiceCard icon={FileText} title="One booking" blurb={`${kind === 'flight' ? 'Flights' : 'Hotels'} from a single booking's itinerary`} disabled />
          </div>
        )}

        {step === 'pick' && (
          <div className="space-y-3">
            {loading ? (
              <div className="py-10 flex flex-col items-center gap-2 text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin" />
                <p className="text-xs">Reading bookings…</p>
              </div>
            ) : loadError ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-rose-500">Could not load the bookings.</p>
                <Button variant="outline" size="sm" onClick={() => void loadBookings()}>Try again</Button>
              </div>
            ) : kind === 'flight' ? (
              sectors.length === 0 ? (
                <div className="py-10 text-center">
                  <Plane className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-500">No flights found in these bookings</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{sectorKeys.length} of {sectors.length} selected</span>
                    <div className="flex items-center gap-3">
                      <button type="button" className="font-semibold text-slate-600 hover:text-slate-900" onClick={() => setSectorKeys(sectors.map((s) => s.key))}>
                        Select all
                      </button>
                      <button type="button" className="font-semibold text-slate-400 hover:text-slate-700" onClick={() => setSectorKeys([])}>
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                    {sectors.map((s) => {
                      const checked = sectorKeys.includes(s.key);
                      return (
                        <button
                          key={s.key}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleSector(s.key)}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${checked ? 'bg-slate-50' : 'hover:bg-slate-50'}`}
                        >
                          <span className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center ${
                            checked ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-300 bg-white'
                          }`}>
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{s.name}</p>
                            <p className="text-[11px] text-slate-400">
                              {s.bookingCount} booking{s.bookingCount === 1 ? '' : 's'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )
            ) : hotels.length === 0 ? (
              <div className="py-10 text-center">
                <BedDouble className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-500">No hotels found in these bookings</p>
              </div>
            ) : (
              <>
                {hotels.length > 8 && (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search hotels…"
                      className="pl-9 h-9 text-sm"
                    />
                  </div>
                )}
                <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {visibleHotels.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">No hotel matches “{search}”</p>
                  ) : (
                    visibleHotels.map((h) => {
                      const picked = hotelKey === h.key;
                      return (
                        <button
                          key={h.key}
                          type="button"
                          onClick={() => setHotelKey(h.key)}
                          className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                            picked ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{h.name}</p>
                            <p className={`text-[11px] ${picked ? 'text-slate-300' : 'text-slate-400'}`}>
                              {h.bookingCount} booking{h.bookingCount === 1 ? '' : 's'} · {h.nightCount} night{h.nightCount === 1 ? '' : 's'}
                            </p>
                          </div>
                          {picked && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          {step === 'type' ? (
            <span />
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={exporting}
              onClick={() => setStep(step === 'pick' ? 'scope' : 'type')}
              className="gap-1 text-slate-500"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </Button>
          )}
          {step === 'pick' && (
            <Button
              disabled={(kind === 'flight' ? sectorKeys.length === 0 : !hotelKey) || loading || exporting}
              onClick={() => void handleExport()}
              className="bg-slate-900 hover:bg-slate-700 text-white gap-1.5"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Export to Excel
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}