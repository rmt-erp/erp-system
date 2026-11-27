'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Check, Loader2, Pencil, Users, X } from 'lucide-react';
import { bookingApi, type Booking } from '@/lib/api/bookingApi';
import { roomTypeLines } from '@/lib/booking-pax';
import { useToast } from '@/hooks/use-toast';

/**
 * The Travellers and Rooms stat cards on the booking page, with an inline editor.
 *
 * Who sees the pencil is decided by the API (GET bookings/:id/counts-access): the booking's creator, a sales
 * member of its agent, anyone assigned to the booking (named on an open task, or in a department an open task is
 * routed to), and Super Admin / Admin / Sales Admin. A confirmed (locked) booking is read-only for everyone — it
 * is changed through an amendment — so the pencil is hidden there too.
 *
 * Saving calls PATCH bookings/:id/counts, which updates the booking's pax size (and, on a block booking, the
 * number of rooms held) and keeps the traveller list and room assignments in step.
 */

/** Adults / children as the API works them out: paxSize is the total head count (adults + children). */
export function travellerSplit(b: Pick<Booking, 'paxSize' | 'adultsCount' | 'childrenCount'>): { adults: number; children: number } {
  const children = Math.max(0, Number(b.childrenCount) || 0);
  const total = Math.max(Number(b.paxSize) || 0, (Number(b.adultsCount) || 0) + children);
  return { adults: Math.max(0, total - children), children };
}

function useCanUpdateCounts(bookingId: string, locked: boolean): boolean {
  const { data } = useQuery({
    queryKey: ['booking-counts-access', bookingId],
    queryFn: () => bookingApi.getCountsAccess(bookingId),
    enabled: !!bookingId && !locked,
    staleTime: 60_000,
    retry: false,
  });
  return !locked && !!data?.canUpdate;
}

function useSaveCounts(booking: Booking, onDone: () => void) {
  const { toast } = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof bookingApi.updateCounts>[1]) => bookingApi.updateCounts(booking.id, payload),
    onSuccess: (res) => {
      // Show the new numbers straight away, then let the page re-read the booking (pax list, rooms, pricing).
      qc.setQueryData<Booking>(['booking', booking.id], (prev) => (prev ? { ...prev, ...res } : prev));
      qc.invalidateQueries({ queryKey: ['booking', booking.id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      // A different number of travellers sends confirmed services back to Pending (server side), so the
      // itinerary's status columns have to be re-read too.
      qc.invalidateQueries({ queryKey: ['booking-suppliers', booking.id] });
      qc.invalidateQueries({ queryKey: ['department-dashboard'] });
      toast({ title: 'Booking updated' });
      onDone();
    },
    onError: (e: any) =>
      toast({
        title: 'Could not update the booking',
        description: e?.response?.data?.message ?? e?.message,
        variant: 'destructive',
      }),
  });
}

const inputCls =
  'h-7 w-14 rounded-md border border-slate-200 bg-white px-1.5 text-center text-xs font-semibold text-slate-800 outline-none focus:border-slate-400';

const toInt = (v: string): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : NaN;
};

function CountField({ label, value, onChange, min }: { label: string; value: string; onChange: (v: string) => void; min: number }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] font-medium uppercase tracking-wide text-slate-400">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
      />
    </label>
  );
}

function SaveCancel({ saving, onSave, onCancel, disabled }: { saving: boolean; onSave: () => void; onCancel: () => void; disabled?: boolean }) {
  return (
    <div className="flex items-end gap-1 pb-0.5">
      <button
        type="button"
        onClick={onSave}
        disabled={saving || disabled}
        title="Save"
        className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-40"
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={saving}
        title="Cancel"
        className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function PencilButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600"
    >
      <Pencil className="h-3 w-3" />
    </button>
  );
}

// ── Travellers ────────────────────────────────────────────────────────────────

export function EditableTravellersStat({ booking, locked }: { booking: Booking; locked: boolean }) {
  const canUpdate = useCanUpdateCounts(booking.id, locked);
  const { adults, children } = travellerSplit(booking);
  const [editing, setEditing] = useState(false);
  const [adultsIn, setAdultsIn] = useState('');
  const [childrenIn, setChildrenIn] = useState('');
  const save = useSaveCounts(booking, () => setEditing(false));

  const text = `${adults} adult${adults !== 1 ? 's' : ''}${children ? `, ${children} child${children !== 1 ? 'ren' : ''}` : ''}`;

  const nextAdults = toInt(adultsIn);
  const nextChildren = toInt(childrenIn);
  const valid = nextAdults >= 1 && nextChildren >= 0;
  const changed = valid && (nextAdults !== adults || nextChildren !== children);

  function open() {
    setAdultsIn(String(adults));
    setChildrenIn(String(children));
    setEditing(true);
  }

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <Users className="w-4 h-4 text-slate-400" />
      </div>
      <div>
        <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Travellers</p>
        {editing ? (
          <div className="flex items-end gap-1.5">
            <CountField label="Adults" value={adultsIn} onChange={setAdultsIn} min={1} />
            <CountField label="Children" value={childrenIn} onChange={setChildrenIn} min={0} />
            <SaveCancel
              saving={save.isPending}
              disabled={!changed}
              onSave={() => save.mutate({ adultsCount: nextAdults, childrenCount: nextChildren })}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <p className="text-sm font-semibold text-slate-800">
            {text}
            {canUpdate && <PencilButton onClick={open} label="Change the number of travellers" />}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Rooms (block bookings) ────────────────────────────────────────────────────

export function EditableRoomsStat({ booking, locked }: { booking: Booking; locked: boolean }) {
  const canUpdate = useCanUpdateCounts(booking.id, locked);
  const single = booking.blockSingleRooms ?? 0;
  const doubleTwin = booking.blockDoubleTwinRooms ?? 0;
  const leader = booking.blockTourLeaderRooms ?? 0;
  const [editing, setEditing] = useState(false);
  const [singleIn, setSingleIn] = useState('');
  const [doubleIn, setDoubleIn] = useState('');
  const [leaderIn, setLeaderIn] = useState('');
  const save = useSaveCounts(booking, () => setEditing(false));

  const text = `${single} single · ${doubleTwin} double/twin · ${leader} tour leader`;
  // The room types the pax were actually put in (Edit / Amend → Room types).
  const assignedLines = roomTypeLines(booking.roomAssignments);

  const s = toInt(singleIn);
  const d = toInt(doubleIn);
  const l = toInt(leaderIn);
  const valid = s >= 0 && d >= 0 && l >= 0 && s + d + l >= 1;
  const changed = valid && (s !== single || d !== doubleTwin || l !== leader);

  function open() {
    setSingleIn(String(single));
    setDoubleIn(String(doubleTwin));
    setLeaderIn(String(leader));
    setEditing(true);
  }

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <BedDouble className="w-4 h-4 text-slate-400" />
      </div>
      <div>
        <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">Rooms Blocked</p>
        {editing ? (
          <div className="flex items-end gap-1.5">
            <CountField label="Single" value={singleIn} onChange={setSingleIn} min={0} />
            <CountField label="Dbl/Twin" value={doubleIn} onChange={setDoubleIn} min={0} />
            <CountField label="Leader" value={leaderIn} onChange={setLeaderIn} min={0} />
            <SaveCancel
              saving={save.isPending}
              disabled={!changed}
              onSave={() => save.mutate({ blockSingleRooms: s, blockDoubleTwinRooms: d, blockTourLeaderRooms: l })}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-slate-800">
              {text}
              {canUpdate && <PencilButton onClick={open} label="Change the number of rooms blocked" />}
            </p>
            {assignedLines.length > 0 && (
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">Assigned: {assignedLines.join(' · ')}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}