'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BedDouble, Plane, Bus, FileText, Send, CheckCircle2, XCircle, Download, Loader2, Info, AlertTriangle, ClipboardCheck,
} from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { blockWorkflowApi, type BlockStage, type BlockWorkflowTarget } from '@/lib/api/blockWorkflowApi';
import { sectionForDepartment } from '@/lib/task-sections';
import { BlockQtGenerateDialog } from './BlockQtGenerateDialog';
import { buildCustomHotelWorkbookModel, downloadCustomHotelBookingsExcel } from '@/lib/export/HotelBookingsExcel';
import { collectSectors, buildFlightSheetModel, downloadFlightBookingsExcel } from '@/lib/export/FlightBookingsExcel';
import { useAuthStore } from '@/store/auth.store';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';

// ─────────────────────────────────────────────────────────────────────────────
// "Next steps" card of a BLOCK booking (shown on the booking detail page).
//
//   1  Assign tasks      Sales sends the block to Reservation + Ticketing (tasks) and
//                        Transport + Permit (information only).
//   2  Excel sheets      Reservation downloads the hotels to be booked; Ticketing downloads the
//                        flight sectors to be booked. Transport / Permit have nothing to do.
//   3  Decide            Sales confirms or cancels the departure date.
//        Cancel  → departments are told to cancel their bookings.
//        Confirm → QT Generate (pax details + room types): generates the QT ref number, locks the
//                  booking and sends each department its task + e-mail ("Hotels confirmed" → Reservation,
//                  "Flights confirmed" → Ticketing …). If the e-mails fail the QT is kept and "Send to
//                  departments" tries again.
//
// The Excel sheets reuse the existing Hotel / Flight exporters on this one booking — nothing new is
// written anywhere by downloading them.
// ─────────────────────────────────────────────────────────────────────────────

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

const TARGET_ICON: Record<BlockWorkflowTarget['section'], React.ComponentType<{ className?: string }>> = {
  stay: BedDouble,
  flight: Plane,
  transport: Bus,
  permit: FileText,
};

const STEPS: { key: BlockStage[]; label: string }[] = [
  { key: ['created'], label: 'Assign tasks' },
  { key: ['tasks_assigned'], label: 'Confirm or cancel' },
  { key: ['departure_confirmed', 'qt_generated'], label: 'QT Generate' },
  { key: ['handed_over'], label: 'Handed over' },
];

function Stepper({ stage }: { stage: BlockStage }) {
  const active = STEPS.findIndex((s) => s.key.includes(stage));
  const cancelled = stage === 'cancelled';
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold">
      {STEPS.map((s, i) => {
        const done = !cancelled && (i < active || stage === 'handed_over');
        const current = !cancelled && i === active && stage !== 'handed_over';
        return (
          <li key={s.label} className="flex items-center gap-2">
            <span
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 border ${
                done
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : current
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-400 border-slate-200'
              }`}
            >
              {done ? <CheckCircle2 className="w-3 h-3" /> : <span className="w-3 text-center">{i + 1}</span>}
              {s.label}
            </span>
            {i < STEPS.length - 1 && <span className="text-slate-300">›</span>}
          </li>
        );
      })}
      {cancelled && (
        <li className="flex items-center gap-1.5 rounded-full px-2.5 py-1 border bg-rose-50 text-rose-600 border-rose-200">
          <XCircle className="w-3 h-3" /> Departure cancelled
        </li>
      )}
    </ol>
  );
}

export function BlockBookingNextSteps({ booking }: { booking: Booking }) {
  const bookingId = booking.id;
  const { toast } = useToast();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEdit = !!user && hasPermission('bookings.edit');

  const { data: state, isLoading, isError } = useQuery({
    queryKey: ['block-workflow', bookingId],
    queryFn: () => blockWorkflowApi.state(bookingId),
  });

  // Which Excel sheet(s) this user is shown: Reservation → hotels, Ticketing → flights, Transport / Permit /
  // Guide / Activities → none. Sales, admins and anyone without a work department see both.
  const mySection = sectionForDepartment(user?.department);
  const showHotelSheet = !mySection || mySection === 'stay';
  const showFlightSheet = !mySection || mySection === 'flight';

  const [assignOpen, setAssignOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [qtOpen, setQtOpen] = useState(false);
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [reason, setReason] = useState('');
  const [downloading, setDownloading] = useState<'hotel' | 'flight' | null>(null);

  // A stage change moves the booking (status, tasks, list) — refresh everything that shows it.
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['block-workflow', bookingId] });
    qc.invalidateQueries({ queryKey: ['booking', bookingId] });
    qc.invalidateQueries({ queryKey: ['bookings'] }); // also covers ['bookings', 'block-itineraries']
    qc.invalidateQueries({ queryKey: ['booking-tasks', bookingId] });
  };

  const assign = useMutation({
    mutationFn: () => blockWorkflowApi.assignTasks(bookingId, { note: note.trim() || undefined, dueDate: dueDate || undefined }),
    onSuccess: (r) => {
      setAssignOpen(false);
      setNote('');
      setDueDate('');
      refresh();
      toast({ title: 'Tasks assigned', description: `Sent to ${r.sent.map((s) => s.label).join(', ')}.` });
    },
    onError: (e) => toast({ title: 'Could not assign tasks', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const confirm = useMutation({
    mutationFn: () => blockWorkflowApi.confirmDeparture(bookingId),
    onSuccess: () => {
      setConfirmOpen(false);
      refresh();
      toast({ title: 'Departure confirmed', description: 'Next step: QT Generate.' });
    },
    onError: (e) => toast({ title: 'Could not confirm the departure', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const cancel = useMutation({
    mutationFn: () => blockWorkflowApi.cancelDeparture(bookingId, reason),
    onSuccess: () => {
      setCancelOpen(false);
      setReason('');
      refresh();
      toast({ title: 'Departure cancelled', description: 'The departments have been told to cancel their bookings.' });
    },
    onError: (e) => toast({ title: 'Could not cancel the departure', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const handover = useMutation({
    mutationFn: () => blockWorkflowApi.handover(bookingId),
    onSuccess: (r) => {
      refresh();
      toast({
        title: 'Departments told',
        description: `Task and e-mail sent: ${r.sent.map((s) => `${s.label} (${s.headline})`).join(', ')}.`,
      });
    },
    onError: (e) => {
      refresh();
      toast({ title: 'Could not tell the departments', description: errMsg(e, 'Please try again.'), variant: 'destructive' });
    },
  });

  const downloadHotels = async () => {
    setDownloading('hotel');
    try {
      const model = buildCustomHotelWorkbookModel([booking]);
      if (!model) {
        toast({ title: 'Nothing to export', description: 'This block booking has no hotel stays in its itinerary.', variant: 'destructive' });
        return;
      }
      await downloadCustomHotelBookingsExcel(model);
    } catch {
      toast({ title: 'Could not export to Excel', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setDownloading(null);
    }
  };

  const downloadFlights = async () => {
    setDownloading('flight');
    try {
      const keys = collectSectors([booking]).map((s) => s.key);
      const model = keys.length ? buildFlightSheetModel([booking], keys) : null;
      if (!model) {
        toast({ title: 'Nothing to export', description: 'This block booking has no flights in its itinerary.', variant: 'destructive' });
        return;
      }
      await downloadFlightBookingsExcel(model);
    } catch {
      toast({ title: 'Could not export to Excel', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setDownloading(null);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading block booking steps…
      </div>
    );
  }
  // A failed load must never hide the booking itself — the card just stays out of the way.
  if (isError || !state) return null;

  const stage = state.stage;
  const tasksSent = stage !== 'created';
  const missingAction = state.targets.filter((t) => t.action && !t.ready);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-orange-600" />
          <h2 className="text-sm font-bold text-slate-900">Block booking — next steps</h2>
        </div>
        <Stepper stage={stage} />
      </div>

      <div className="px-5 py-4 space-y-4">
        {/* Who gets what */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {state.targets.map((t) => {
            const Icon = TARGET_ICON[t.section];
            return (
              <div key={t.section} className="rounded-lg border border-slate-200 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4 text-slate-500" />
                  <span className="text-sm font-semibold text-slate-800">{t.label}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {t.action
                    ? t.section === 'stay'
                      ? 'Task — book the hotels'
                      : 'Task — book the flight sectors'
                    : 'Notification only — nothing to do'}
                </p>
                {!t.ready && (
                  <p className="text-[11px] text-amber-600 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> No active department set up
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Step 1 */}
        {stage === 'created' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-orange-50 border border-orange-200 px-4 py-3">
            <p className="text-xs text-orange-800">
              Tell the departments about this block booking. Reservation and Ticketing get a task; Transport and Permit are only notified.
            </p>
            {canEdit && state.can.assignTasks ? (
              <Button size="sm" onClick={() => setAssignOpen(true)} disabled={missingAction.length > 0}>
                <Send className="w-3.5 h-3.5" /> Assign tasks
              </Button>
            ) : (
              <span className="text-[11px] text-orange-700">Waiting for Sales to assign the tasks.</span>
            )}
          </div>
        )}
        {stage === 'created' && missingAction.length > 0 && (
          <p className="text-xs text-amber-700 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Add an active {missingAction.map((t) => t.label).join(' and ')} department under Settings → Departments first.
          </p>
        )}

        {/* Step 2 — the Excel sheets */}
        {tasksSent && stage !== 'cancelled' && (showHotelSheet || showFlightSheet) && (
          <div className="flex flex-wrap items-center gap-2">
            {showHotelSheet && (
              <Button variant="outline" size="sm" onClick={downloadHotels} disabled={downloading !== null}>
                {downloading === 'hotel' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Hotels to be booked (Excel)
              </Button>
            )}
            {showFlightSheet && (
              <Button variant="outline" size="sm" onClick={downloadFlights} disabled={downloading !== null}>
                {downloading === 'flight' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Flight sectors to be booked (Excel)
              </Button>
            )}
          </div>
        )}

        {/* Step 3 — decide */}
        {stage === 'tasks_assigned' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 border border-slate-200 px-4 py-3">
            <p className="text-xs text-slate-600">Is this departure going ahead?</p>
            {state.can.confirmDeparture ? (
              <div className="flex items-center gap-2">
                <Button variant="destructive" size="sm" onClick={() => setCancelOpen(true)}>
                  <XCircle className="w-3.5 h-3.5" /> Cancel departure
                </Button>
                <Button size="sm" onClick={() => setConfirmOpen(true)}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Confirm departure
                </Button>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">Only the booking&apos;s creator or a sales admin can confirm or cancel the departure.</span>
            )}
          </div>
        )}

        {stage === 'departure_confirmed' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3">
            <p className="text-xs text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Departure confirmed. Next: QT Generate — add the pax details and room types.
            </p>
            {canEdit && state.can.qtGenerate ? (
              <Button size="sm" onClick={() => setQtOpen(true)}>
                <FileText className="w-3.5 h-3.5" /> QT Generate
              </Button>
            ) : (
              <span className="text-[11px] text-emerald-700">Waiting for Sales to generate the QT.</span>
            )}
          </div>
        )}

        {/* QT exists, but the departments could not be told */}
        {stage === 'qt_generated' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
            <p className="text-xs text-amber-800 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                QT <span className="font-semibold">{state.bookingNumber}</span> is generated and the booking is locked, but the departments have not been told yet.
              </span>
            </p>
            {canEdit && state.can.handover ? (
              <Button size="sm" onClick={() => handover.mutate()} disabled={handover.isPending}>
                {handover.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Send to departments
              </Button>
            ) : (
              <span className="text-[11px] text-amber-700">Waiting for Sales to send the final tasks.</span>
            )}
          </div>
        )}

        {stage === 'handed_over' && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 flex items-start gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              {state.bookingNumber ? <>QT <span className="font-semibold">{state.bookingNumber}</span> generated. </> : null}
              The booking is locked and every department has its task and e-mail for further process.
            </span>
          </div>
        )}

        {stage === 'cancelled' && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              This departure was cancelled; Reservation and Ticketing have been asked to cancel their bookings.
              {state.cancelReason ? <> Reason: <span className="font-semibold">{state.cancelReason}</span></> : null}
            </span>
          </div>
        )}
      </div>

      {/* QT Generate — mounted only while open, so every opening starts from the live booking */}
      {qtOpen && (
        <BlockQtGenerateDialog booking={booking} finalTargets={state.finalTargets} open={qtOpen} onClose={() => setQtOpen(false)} />
      )}

      {/* Assign tasks */}
      <Dialog open={assignOpen} onOpenChange={(o: boolean) => { if (!assign.isPending) setAssignOpen(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign tasks to the departments</DialogTitle>
            <DialogDescription>
              Reservation and Ticketing get a task. Transport and Permit are only notified about the group departure.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Note (optional)</label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="Anything the departments should know…" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Due date for Reservation / Ticketing (optional)</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)} disabled={assign.isPending}>Close</Button>
            <Button onClick={() => assign.mutate()} disabled={assign.isPending}>
              {assign.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Send to departments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm */}
      <Dialog open={confirmOpen} onOpenChange={(o: boolean) => { if (!confirm.isPending) setConfirmOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm this departure?</DialogTitle>
            <DialogDescription>
              The departure date is confirmed. Next you will generate the QT and add the pax details and room types.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={confirm.isPending}>Not yet</Button>
            <Button onClick={() => confirm.mutate()} disabled={confirm.isPending}>
              {confirm.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirm departure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel */}
      <Dialog open={cancelOpen} onOpenChange={(o: boolean) => { if (!cancel.isPending) setCancelOpen(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Cancel this departure?</DialogTitle>
            <DialogDescription>
              Reservation and Ticketing will get a task to cancel their bookings, and Transport and Permit will be told. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Reason (optional)</label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000} placeholder="Why is the departure cancelled?" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancel.isPending}>Keep departure</Button>
            <Button variant="destructive" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              {cancel.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Cancel departure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}