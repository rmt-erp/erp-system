'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BedDouble, CalendarDays, CheckCircle2, Loader2, Send, Ticket } from 'lucide-react';
import { bookingApi, type Booking, type BookingPaxDetail, type BookingRoomAssignment } from '@/lib/api/bookingApi';
import { inventoryApi, type InventoryRoomTypeItem } from '@/lib/api/vendorApi';
import { blockWorkflowApi, type BlockFinalTarget, type BlockQtResult } from '@/lib/api/blockWorkflowApi';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/hooks/use-toast';
import { removePaxByIds, relabelPax, paxHasDetails } from '@/lib/booking-pax';
import { PaxDetailsForm, buildEmptyPaxList, resizePaxList } from '../new/[itineraryId]/components/PaxDetailsForm';
import { PaxSizeField, PaxRemovalDialog } from '../new/[itineraryId]/components/PaxRemoval';
import {
  RoomAssignmentSection,
  buildRoomLabelLookup,
  pruneRoomAssignments,
} from '../new/[itineraryId]/components/RoomAssignmentSection';

// ─────────────────────────────────────────────────────────────────────────────
// QT Generate — the step after "Confirm departure" on a BLOCK booking.
//
// It is the New Booking page's pax + room section, for a block booking:
//   • pax size (adults / children / infants),
//   • one details form per traveller,
//   • room types (pick a type, tick the pax sharing it),
// and then ONE button: it generates the QT ref number, locks the booking and sends each department
// its task + e-mail ("Hotels confirmed" → Reservation, "Flights confirmed" → Ticketing …).
//
// The dates are not editable here — the departure has just been confirmed. A later date change goes
// through Amend → Trip details like any other locked booking.
// ─────────────────────────────────────────────────────────────────────────────

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

const day = (v: string | null | undefined) => (v ?? '').slice(0, 10);
const fmt = (v: string | null | undefined) => {
  const d = day(v);
  if (!d) return '—';
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

const inputStyle: React.CSSProperties = {
  width: '100%', height: 36, borderRadius: 8, border: '1px solid #E2E8F0',
  padding: '0 10px 0 34px', fontSize: 12.5, color: '#0F172A', outline: 'none',
  boxSizing: 'border-box', background: '#fff',
};
const plainInput: React.CSSProperties = { ...inputStyle, padding: '0 10px' };
const labelCls = 'block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5';

/**
 * What must be filled in before the QT can be generated. Mirrors the server's rules
 * (utils/block-workflow.util.ts → qtCompletenessProblems) so the button can explain itself.
 */
function qtProblems(pax: BookingPaxDetail[], rooms: BookingRoomAssignment[], paxSize: number): string[] {
  if (paxSize < 1) return ['A booking needs at least one adult or child.'];
  if (!pax.length) return ['Add at least one traveller.'];
  const out: string[] = [];
  const numbered = pax.map((p, i) => ({ p, no: (p.label ?? '').trim() || String(i + 1) }));
  const unnamed = numbered.filter(({ p }) => !(p.paxName ?? '').trim()).map(({ no }) => no);
  if (unnamed.length) out.push(`Enter the name (as on the passport) for pax ${unnamed.join(', ')}.`);
  const inRoom = new Set(rooms.flatMap((r) => r.paxIds));
  const roomless = numbered.filter(({ p }) => !inRoom.has(p.id)).map(({ no }) => no);
  if (roomless.length) out.push(`Put pax ${roomless.join(', ')} in a room (Room types).`);
  const typeless = rooms.map((r, i) => (r.roomTypeId ? null : i + 1)).filter((n): n is number => n !== null);
  if (typeless.length) out.push(`Choose a room type for room ${typeless.join(', ')}.`);
  const empty = rooms.map((r, i) => (r.paxIds.length ? null : i + 1)).filter((n): n is number => n !== null);
  if (empty.length) out.push(`Room ${empty.join(', ')} has nobody in it — tick its pax or remove the room.`);
  return out;
}

type PendingRemoval = { field: 'adults' | 'children'; value: number; targetSize: number };

export function BlockQtGenerateDialog({
  booking,
  finalTargets,
  open,
  onClose,
}: {
  booking: Booking;
  /** Who will be told, from the workflow state — shown so Sales knows what the button does. */
  finalTargets: BlockFinalTarget[];
  open: boolean;
  onClose: () => void;
}) {
  // Mounted only while open (see BlockBookingNextSteps) so every opening starts from the live booking.
  const queryClient = useQueryClient();

  // The block's own pax size is what Sales entered; adults/children only default to 2/0, so start from the pax size.
  const startChildren = booking.childrenCount ?? 0;
  const startAdults =
    (booking.adultsCount ?? 0) + startChildren === booking.paxSize
      ? booking.adultsCount ?? 0
      : Math.max(0, (booking.paxSize ?? 0) - startChildren);

  const [adults, setAdults] = useState(startAdults);
  const [children, setChildren] = useState(startChildren);
  const [infants, setInfants] = useState(booking.infantsCount ?? 0);
  const [pax, setPax] = useState<BookingPaxDetail[]>(() =>
    Array.isArray(booking.paxDetails) && booking.paxDetails.length > 0
      ? booking.paxDetails
      : buildEmptyPaxList(startAdults + startChildren),
  );
  const [rooms, setRooms] = useState<BookingRoomAssignment[]>(() =>
    Array.isArray(booking.roomAssignments) ? booking.roomAssignments : [],
  );
  const [roomTypes, setRoomTypes] = useState<InventoryRoomTypeItem[]>([]);
  const [refPreview, setRefPreview] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRemoval | null>(null);
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paxSize = adults + children;

  useEffect(() => {
    let cancelled = false;
    inventoryApi
      .listRoomTypes()
      .catch(() => [] as InventoryRoomTypeItem[])
      .then((all) => {
        if (!cancelled) setRoomTypes((all ?? []).filter((rt: InventoryRoomTypeItem) => rt.isActive !== false));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Preview only — the server generates the real number when this is saved (it follows the departure's year).
  useEffect(() => {
    let cancelled = false;
    bookingApi
      .previewNextNumber(day(booking.departureDate) || undefined)
      .then((n) => {
        if (!cancelled) setRefPreview(n);
      })
      .catch(() => {
        if (!cancelled) setRefPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [booking.departureDate]);

  // Each pax's room type follows the room they sit in (same as the New Booking page).
  const stampedPax: BookingPaxDetail[] = useMemo(
    () =>
      pax.map((p) => {
        const room = rooms.find((r) => r.paxIds.includes(p.id));
        return { ...p, roomTypeId: room?.roomTypeId ?? null, roomTypeName: room?.roomTypeName ?? null };
      }),
    [pax, rooms],
  );

  const roomLabelForPax = useMemo(() => buildRoomLabelLookup(pax, rooms), [pax, rooms]);

  const applySize = (nextPax: BookingPaxDetail[]) => {
    setPax(nextPax);
    setRooms((cur) => pruneRoomAssignments(cur, nextPax));
  };

  // A count changed. Growing / shrinking empty forms is applied straight away; removing a traveller who
  // already has details waits for the user to choose who goes (nobody is dropped silently).
  const changeCount = (field: 'adults' | 'children' | 'infants', value: number) => {
    setError(null);
    if (field === 'infants') {
      setInfants(value);
      return;
    }
    const nextSize = (field === 'adults' ? value : adults) + (field === 'children' ? value : children);
    if (nextSize < pax.length && pax.some(paxHasDetails)) {
      setPending({ field, value, targetSize: nextSize });
      return;
    }
    if (field === 'adults') setAdults(value);
    else setChildren(value);
    if (nextSize !== pax.length) applySize(resizePaxList(pax, nextSize));
  };

  const confirmRemoval = (ids: string[]) => {
    if (!pending) return;
    applySize(removePaxByIds(pax, ids));
    if (pending.field === 'adults') setAdults(pending.value);
    else setChildren(pending.value);
    setPending(null);
  };

  const problems = useMemo(() => qtProblems(stampedPax, rooms, paxSize), [stampedPax, rooms, paxSize]);
  const missingDept = finalTargets.filter((t) => t.required && !t.ready);
  const canSubmit = problems.length === 0 && missingDept.length === 0 && !saving;

  const finish = (r: BlockQtResult) => {
    void queryClient.invalidateQueries({ queryKey: ['block-workflow', booking.id] });
    void queryClient.invalidateQueries({ queryKey: ['booking-tasks', booking.id] });
    void queryClient.invalidateQueries({
      predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
    });
    if (r.handoverError) {
      toast({
        title: `QT ${r.bookingNumber} generated — departments not told yet`,
        description: `${r.handoverError} Use "Send to departments" on the block booking page to try again.`,
        variant: 'destructive',
      });
    } else {
      toast({
        title: `QT ${r.bookingNumber} generated`,
        description:
          r.sent.length > 0
            ? `Task and e-mail sent: ${r.sent.map((s) => `${s.label} (${s.headline})`).join(', ')}.`
            : 'The booking is locked.',
      });
    }
    onClose();
  };

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const result = await blockWorkflowApi.qtGenerate(booking.id, {
        adultsCount: adults,
        childrenCount: children,
        infantsCount: infants,
        paxDetails: relabelPax(stampedPax),
        roomAssignments: rooms,
        note: note.trim() || undefined,
        dueDate: dueDate || undefined,
      });
      finish(result);
    } catch (e: any) {
      setError(errMsg(e, 'Could not generate the QT'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={open && !pending}
        onClose={(next) => {
          if (!next && !saving) onClose();
        }}
        size="xl"
        title="QT Generate"
        description="Add the pax details and room types. Generating the QT creates the booking ref number, locks the booking and sends each department its task and e-mail."
      >
        <div className="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
          {/* QT ref number */}
          <section className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-600 border border-emerald-100">
              <Ticket className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700/80">Booking ref number (QT)</p>
              <p className="text-sm font-bold text-emerald-900">
                {refPreview ?? <Loader2 className="w-3.5 h-3.5 animate-spin inline" />}
              </p>
              <p className="text-[11px] text-emerald-800/80">
                Generated when you press the button below. The final number is assigned by the server, so it can differ if another booking is created first.
              </p>
            </div>
          </section>

          {/* Dates — read only */}
          <section>
            <h3 className="text-xs font-semibold text-slate-800 mb-2">Confirmed departure</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-semibold">{fmt(booking.departureDate)}</span>
              <span className="text-slate-300">→</span>
              <span className="font-semibold">{fmt(booking.returnDate)}</span>
              {booking.agentName && <span className="text-slate-500">· Agent: {booking.agentName}</span>}
            </div>
          </section>

          {/* Pax size */}
          <section>
            <h3 className="text-xs font-semibold text-slate-800 mb-2">Pax size</h3>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <span className={labelCls}>Adults</span>
                <PaxSizeField value={adults} min={0} onCommit={(n) => changeCount('adults', n)} inputStyle={inputStyle} disabled={saving} />
              </div>
              <div>
                <span className={labelCls}>Children</span>
                <PaxSizeField value={children} min={0} onCommit={(n) => changeCount('children', n)} inputStyle={inputStyle} disabled={saving} />
              </div>
              <div>
                <span className={labelCls}>Infants</span>
                <PaxSizeField value={infants} min={0} onCommit={(n) => changeCount('infants', n)} inputStyle={inputStyle} disabled={saving} />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Total pax: <span className="font-semibold text-slate-700">{paxSize}</span> (adults + children; infants are not counted). One traveller form is shown for each pax below.
            </p>
          </section>

          {/* Travellers */}
          <section>
            <h3 className="text-xs font-semibold text-slate-800 mb-2">Traveller details ({pax.length} pax)</h3>
            <PaxDetailsForm paxList={pax} onChange={setPax} roomLabelForPax={roomLabelForPax} />
          </section>

          {/* Room types */}
          <section>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
              <BedDouble className="w-3.5 h-3.5 text-slate-500" />
              Room types
            </h3>
            <p className="mb-2 text-[11px] text-slate-500">
              Rooms blocked: <span className="font-semibold text-slate-700">{booking.blockSingleRooms ?? 0} single</span> ·{' '}
              <span className="font-semibold text-slate-700">{booking.blockDoubleTwinRooms ?? 0} double/twin</span> ·{' '}
              <span className="font-semibold text-slate-700">{booking.blockTourLeaderRooms ?? 0} tour leader</span>. Pick a room type,
              then tick the pax who share that room.
            </p>
            <RoomAssignmentSection paxList={pax} roomTypes={roomTypes} rooms={rooms} onChange={setRooms} />
          </section>

          {/* Who is told */}
          <section className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <h3 className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-slate-500" /> When you generate, each department gets a task and an e-mail
            </h3>
            <ul className="space-y-1">
              {finalTargets.map((t) => (
                <li key={t.section} className="flex items-center gap-2 text-xs text-slate-700">
                  {t.ready ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-slate-500">— “{t.headline}”</span>
                  {!t.ready && (
                    <span className="text-amber-700">{t.required ? 'no active department — add one in Settings → Departments' : 'no active department — will be skipped'}</span>
                  )}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label className={labelCls} htmlFor="qt-note">Note for the departments (optional)</label>
                <textarea
                  id="qt-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400"
                  placeholder="Anything they should know…"
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="qt-due">Due date (optional)</label>
                <input id="qt-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={plainInput} />
              </div>
            </div>
          </section>

          {problems.length > 0 && (
            <ul className="space-y-0.5 text-xs text-rose-600">
              {problems.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          )}
          {missingDept.length > 0 && (
            <p className="text-xs text-rose-600">
              Add an active {missingDept.map((t) => t.label).join(' and ')} department under Settings → Departments first.
            </p>
          )}
          {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg px-3.5 py-2 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={submit}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Generate QT &amp; send to departments
          </button>
        </div>
      </Modal>

      {pending && (
        <PaxRemovalDialog
          paxList={pax}
          targetSize={pending.targetSize}
          roomLabelForPax={roomLabelForPax}
          onConfirm={confirmRemoval}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  );
}