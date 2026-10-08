'use client';

import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, Loader2 } from 'lucide-react';
import { bookingApi, type Booking, type BookingPaxDetail, type CreateTripRevisionPayload } from '@/lib/api/bookingApi';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/hooks/use-toast';
import { removePaxByIds, relabelPax } from '@/lib/booking-pax';
import { PaxDetailsForm, resizePaxList } from '../new/[itineraryId]/components/PaxDetailsForm';
import { PaxSizeField, PaxRemovalDialog } from '../new/[itineraryId]/components/PaxRemoval';
import { buildRoomLabelLookup } from '../new/[itineraryId]/components/RoomAssignmentSection';

// ─────────────────────────────────────────────────────────────────────────────
// Amend → "Trip details": travel dates, pax size and the travellers themselves
// on a LOCKED booking. Saved as a new version through
// POST /bookings/:id/revisions/trip-details.
//
// Lowering the number of travellers never removes anyone on its own: the same
// "choose who to remove" dialog used on the Edit page opens first, and the list
// sent to the server is exactly the travellers who stay.
// ─────────────────────────────────────────────────────────────────────────────

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

const day = (v: string | null | undefined) => (v ?? '').slice(0, 10);

function daysBetween(a: string, b: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86400000);
}

const inputStyle: React.CSSProperties = {
  width: '100%', height: 36, borderRadius: 8, border: '1px solid #E2E8F0',
  padding: '0 10px 0 34px', fontSize: 12.5, color: '#0F172A', outline: 'none',
  boxSizing: 'border-box', background: '#fff',
};

const labelCls = 'block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5';

type PendingRemoval = { field: 'adults' | 'children'; value: number; targetSize: number };

export function AmendTripDetailsModal({
  booking,
  open,
  onClose,
}: {
  booking: Booking;
  open: boolean;
  onClose: () => void;
}) {
  // Mounted only while open (see AmendBookingButton) so every opening starts from the live booking.
  const queryClient = useQueryClient();

  const originalPax: BookingPaxDetail[] = useMemo(
    () => (Array.isArray(booking.paxDetails) ? booking.paxDetails : []),
    [booking.paxDetails],
  );
  const hasTravellers = originalPax.length > 0;

  const [departure, setDeparture] = useState(day(booking.departureDate));
  const [ret, setRet] = useState(day(booking.returnDate));
  const [adults, setAdults] = useState(booking.adultsCount ?? 0);
  const [children, setChildren] = useState(booking.childrenCount ?? 0);
  const [infants, setInfants] = useState(booking.infantsCount ?? 0);
  const [pax, setPax] = useState<BookingPaxDetail[]>(originalPax);
  const [pending, setPending] = useState<PendingRemoval | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paxSize = adults + children;
  const roomLabelForPax = useMemo(
    () => buildRoomLabelLookup(pax, booking.roomAssignments ?? []),
    [pax, booking.roomAssignments],
  );

  // A count changed. Growing is applied straight away; lowering waits for the user to choose who goes.
  const changeCount = (field: 'adults' | 'children' | 'infants', value: number) => {
    setError(null);
    if (field === 'infants') {
      setInfants(value);
      return;
    }
    const nextSize = (field === 'adults' ? value : adults) + (field === 'children' ? value : children);
    if (hasTravellers && nextSize < pax.length) {
      setPending({ field, value, targetSize: nextSize });
      return;
    }
    if (field === 'adults') setAdults(value);
    else setChildren(value);
    if (hasTravellers && nextSize > pax.length) setPax((cur) => resizePaxList(cur, nextSize));
  };

  const confirmRemoval = (ids: string[]) => {
    if (!pending) return;
    setPax((cur) => removePaxByIds(cur, ids));
    if (pending.field === 'adults') setAdults(pending.value);
    else setChildren(pending.value);
    setPending(null);
  };

  // ── What changed, for enabling Save and building the request ────────────────
  const datesChanged = departure !== day(booking.departureDate) || ret !== day(booking.returnDate);
  const countsChanged =
    adults !== booking.adultsCount || children !== booking.childrenCount || infants !== booking.infantsCount;
  const paxChanged = hasTravellers && JSON.stringify(pax) !== JSON.stringify(originalPax);
  const anyChange = datesChanged || countsChanged || paxChanged;

  const shift =
    departure && day(booking.departureDate) && departure !== day(booking.departureDate)
      ? daysBetween(day(booking.departureDate), departure)
      : 0;

  const validation =
    !departure || !ret
      ? 'Choose both a departure and a return date.'
      : daysBetween(departure, ret) < 0
        ? 'The return date cannot be before the departure date.'
        : paxSize < 1
          ? 'A booking needs at least one adult or child.'
          : null;

  const save = async () => {
    if (!anyChange || validation || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload: CreateTripRevisionPayload = {};
      if (departure !== day(booking.departureDate)) payload.departureDate = departure;
      if (ret !== day(booking.returnDate)) payload.returnDate = ret;
      if (adults !== booking.adultsCount) payload.adultsCount = adults;
      if (children !== booking.childrenCount) payload.childrenCount = children;
      if (infants !== booking.infantsCount) payload.infantsCount = infants;
      if (paxChanged) payload.paxDetails = relabelPax(pax);
      if (reason.trim()) payload.reason = reason.trim();

      const result = await bookingApi.createTripRevision(booking.id, payload);
      void queryClient.invalidateQueries({
        predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
      });
      const notes: string[] = ['The price was not changed — amend the invoice separately if it should change.'];
      if (result.supplierDatesShifted > 0 || shift !== 0) {
        notes.unshift('Hotel dates moved with the new departure. Ask suppliers to reconfirm.');
      }
      toast({
        title: `Trip details saved as version ${result.revision.revisionNumber}`,
        description: notes.join(' '),
      });
      onClose();
    } catch (e: any) {
      setError(errMsg(e, 'Failed to save the amendment'));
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
        title="Amend trip details"
        description={`${booking.bookingNumber} is confirmed and locked. Change travel dates, pax size or traveller details. This is saved as a new version; earlier versions stay available.`}
      >
        <div className="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
          {/* Dates */}
          <section>
            <h3 className="text-xs font-semibold text-slate-800 mb-2">Travel dates</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="amend-departure">Departure</label>
                <div style={{ position: 'relative' }}>
                  <CalendarDays size={14} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                  <input id="amend-departure" type="date" value={departure} onChange={(e) => setDeparture(e.target.value)} style={inputStyle} />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="amend-return">Return</label>
                <div style={{ position: 'relative' }}>
                  <CalendarDays size={14} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                  <input id="amend-return" type="date" value={ret} min={departure || undefined} onChange={(e) => setRet(e.target.value)} style={inputStyle} />
                </div>
              </div>
            </div>
            {shift !== 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                Departure moves {Math.abs(shift)} day{Math.abs(shift) === 1 ? '' : 's'} {shift > 0 ? 'later' : 'earlier'}. Hotel check-in and
                check-out dates move by the same amount, and suppliers will need to reconfirm. If the return date stays put, the trip
                length changes but no itinerary days are added or removed.
              </p>
            )}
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
              Total pax: <span className="font-semibold text-slate-700">{paxSize}</span> (adults + children; infants are not counted).
              {hasTravellers
                ? ' Lowering it asks you which travellers to remove — nobody is removed automatically.'
                : ' No traveller details are saved on this booking yet.'}
            </p>
          </section>

          {/* Travellers */}
          {hasTravellers && (
            <section>
              <h3 className="text-xs font-semibold text-slate-800 mb-2">Traveller details</h3>
              <PaxDetailsForm paxList={pax} onChange={setPax} roomLabelForPax={roomLabelForPax} />
            </section>
          )}

          {/* Reason */}
          <section>
            <label className={labelCls} htmlFor="amend-trip-reason">Reason (shown in the version history)</label>
            <textarea
              id="amend-trip-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={2000}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400"
              placeholder="e.g. Two travellers dropped out; trip starts two days later"
            />
          </section>

          <p className="text-[11px] text-slate-500">
            Changing dates or pax size does not change the price. If the invoice should change, amend the invoice as well.
          </p>

          {(validation && anyChange) && <p className="text-xs text-rose-600">{validation}</p>}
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
            disabled={!anyChange || !!validation || saving}
            onClick={save}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {anyChange ? 'Save as new version' : 'No changes yet'}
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