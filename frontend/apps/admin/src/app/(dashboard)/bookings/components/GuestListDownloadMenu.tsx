'use client';

import { useEffect, useRef, useState } from 'react';
import { BedDouble, ChevronDown, ClipboardList, Download, Loader2 } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { downloadGuestListExcel, type GuestListKind } from '@/lib/export/RoomingListExcel';
import { bookingVendorEmailApi } from '@/lib/api/BookingVendorEmailApi';
import { useToast } from '@/hooks/use-toast';

/**
 * "Guest Lists" button for the booking detail page: downloads the Rooming List or the Guest Activity List
 * (Excel) built from the booking's pax details. Renders nothing while the booking has no pax details.
 */
export function GuestListDownloadMenu({ booking }: { booking: Booking }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<GuestListKind | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if ((booking.paxDetails ?? []).length === 0) return null;

  const run = async (kind: GuestListKind) => {
    setBusy(kind);
    try {
      // Name of the TL / TL Contact Detail — the booking's tour leader. A failed lookup only leaves those two cells blank.
      const tourLeader = await bookingVendorEmailApi.tourLeader(booking.id).catch(() => null);
      await downloadGuestListExcel(kind, booking, tourLeader);
      setOpen(false);
    } catch (err) {
      console.error(err);
      toast({ title: 'Could not create the Excel file', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        Guest Lists
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => run('rooming')}
            className="w-full flex items-center gap-2 text-left text-sm text-slate-700 hover:bg-slate-50 rounded-lg px-3 py-2 disabled:opacity-60"
          >
            {busy === 'rooming' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BedDouble className="w-4 h-4 text-slate-400" />}
            Rooming List (Excel)
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => run('activity')}
            className="w-full flex items-center gap-2 text-left text-sm text-slate-700 hover:bg-slate-50 rounded-lg px-3 py-2 disabled:opacity-60"
          >
            {busy === 'activity' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardList className="w-4 h-4 text-slate-400" />}
            Guest Activity List (Excel)
          </button>
        </div>
      )}
    </div>
  );
}