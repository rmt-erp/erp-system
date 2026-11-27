'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bus,
  CalendarCheck,
  Loader2,
  Moon,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { bookingApi, type Booking } from '@/lib/api/bookingApi';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/hooks/use-toast';
import { MAX_EXTRA_NIGHTS, clampNights } from '@/lib/booking-nights';
import {
  KIND_LABEL,
  buildAirportItem,
  buildNightItems,
  fetchAirportServices,
  listExistingAdditions,
  nightHotelNames,
  type AdditionalItem,
  type AdditionalKind,
  type AirportService,
} from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// "Additional booking" on a LOCKED booking.
//
//   Pre booked ─┬─ Pre night   → what the itinerary already has + "add pre night"
//               ├─ Post night  → what the itinerary already has + "add post night"
//               └─ Transport ─┬─ Airport arrival   → every transport service named "…airport arrival…"
//                             └─ Airport departure → every transport service named "…airport departure…"
//   Ground sales (not available yet)
//
// Nothing is saved while you click around: every "Add" only puts the new day on the "To be added" list at the
// bottom. "Save" sends the whole list in ONE request, which becomes ONE new version of the booking
// (POST /bookings/:id/revisions/additional). The server puts each new day in its place and renumbers the rest.
// ─────────────────────────────────────────────────────────────────────────────

type Step = 'type' | 'prebooked' | 'pre_night' | 'post_night' | 'transport' | 'airport_arrival' | 'airport_departure';

const MAX_PENDING = 30;

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

const STEP_TITLE: Record<Step, string> = {
  type: 'Additional booking',
  prebooked: 'Pre booked',
  pre_night: 'Pre night',
  post_night: 'Post night',
  transport: 'Transport',
  airport_arrival: 'Airport arrival',
  airport_departure: 'Airport departure',
};

const PARENT: Record<Step, Step | null> = {
  type: null,
  prebooked: 'type',
  pre_night: 'prebooked',
  post_night: 'prebooked',
  transport: 'prebooked',
  airport_arrival: 'transport',
  airport_departure: 'transport',
};

const KIND_ICON: Record<AdditionalKind, React.ReactNode> = {
  pre_night: <Moon className="w-3.5 h-3.5" />,
  post_night: <Moon className="w-3.5 h-3.5" />,
  airport_arrival: <PlaneLanding className="w-3.5 h-3.5" />,
  airport_departure: <PlaneTakeoff className="w-3.5 h-3.5" />,
};

function OptionCard({
  icon,
  title,
  description,
  onClick,
  disabled,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick?: () => void;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        disabled
          ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-70'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          {title}
          {badge && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{badge}</span>
          )}
        </span>
        <span className="block text-xs text-slate-500 mt-0.5">{description}</span>
      </span>
    </button>
  );
}

/** "Already in this booking" — what the itinerary has of this kind. */
function ExistingList({ kind, items }: { kind: AdditionalKind; items: ReturnType<typeof listExistingAdditions>[AdditionalKind] }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking</p>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          No {KIND_LABEL[kind].toLowerCase()} has been added to this booking yet.
        </p>
      ) : (
        <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100">
          {items.map((it) => (
            <li key={it.dayNumber} className="flex items-start gap-2.5 px-4 py-2.5">
              <span className="mt-0.5 text-slate-400">{KIND_ICON[kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">Day {it.dayNumber}</span>
                <span className="block text-xs text-slate-600 truncate">{it.title}</span>
                {it.detail && <span className="block text-[11px] text-slate-400 truncate">{it.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Add control of the pre night / post night steps. */
function AddNights({
  kind,
  hotelNames,
  disabledReason,
  onAdd,
}: {
  kind: 'pre_night' | 'post_night';
  hotelNames: string[];
  disabledReason: string | null;
  onAdd: (nights: number) => void;
}) {
  const [value, setValue] = useState('1');
  const label = KIND_LABEL[kind].toLowerCase();
  const disabled = hotelNames.length === 0 || !!disabledReason;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add {label}</p>
      <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-2.5">
        <p className="text-xs text-slate-500">
          {hotelNames.length > 0
            ? `Extends the stay at ${hotelNames.join(', ')} ${kind === 'pre_night' ? 'before the trip' : 'after the trip'}. Each night is a new day with the same hotel.`
            : kind === 'pre_night'
              ? 'The first day of the trip has no hotel, so there is no stay to extend.'
              : 'None of the trip days has a hotel, so there is no stay to extend.'}
        </p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={MAX_EXTRA_NIGHTS}
            value={value}
            disabled={disabled}
            aria-label={`Number of ${label}s`}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !disabled) {
                e.preventDefault();
                onAdd(clampNights(Number(value)));
                setValue('1');
              }
            }}
            className="h-9 w-20 rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
          />
          <span className="text-xs text-slate-500">night(s)</span>
          <button
            type="button"
            disabled={disabled}
            title={disabledReason ?? undefined}
            onClick={() => {
              onAdd(clampNights(Number(value)));
              setValue('1');
            }}
            className="ml-auto flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3 py-2 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {label}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Airport arrival / departure step: the matching transport services. */
function AirportStep({
  kind,
  existing,
  pendingByService,
  onAdd,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  existing: ReturnType<typeof listExistingAdditions>[AdditionalKind];
  pendingByService: Map<string, number>;
  onAdd: (service: AirportService) => void;
}) {
  const [search, setSearch] = useState('');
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
    <div className="space-y-4">
      <ExistingList kind={kind} items={existing} />

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">
          Transport services with “{kind === 'airport_arrival' ? 'airport arrival' : 'airport departure'}” in the name
        </p>
        <p className="text-[11px] text-slate-400">
          Adding one puts it in a new day {kind === 'airport_arrival' ? 'at the start of' : 'at the end of'} the itinerary,
          named “Transport-{KIND_LABEL[kind]}”.
        </p>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search these services"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-slate-400"
          />
        </div>

        <div className="max-h-[34vh] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
          {isLoading && (
            <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading transport services…
            </div>
          )}
          {isError && (
            <div className="px-4 py-6 text-center text-xs text-red-600">
              Could not load the transport services.{' '}
              <button type="button" onClick={() => refetch()} className="font-semibold underline">
                Try again
              </button>
            </div>
          )}
          {!isLoading && !isError && shown.length === 0 && (
            <p className="px-4 py-6 text-center text-xs text-slate-400">
              {(data ?? []).length === 0
                ? `No transport service has “${kind === 'airport_arrival' ? 'airport arrival' : 'airport departure'}” in its name.`
                : 'No service matches your search.'}
            </p>
          )}
          {shown.map((s) => {
            const count = pendingByService.get(s.id) ?? 0;
            return (
              <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-800 truncate">{s.name}</span>
                  {s.code && <span className="block text-[11px] text-slate-400">{s.code}</span>}
                </span>
                {count > 0 && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">{count} to be added</span>
                )}
                <button
                  type="button"
                  onClick={() => onAdd(s)}
                  className="flex items-center gap-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg px-2.5 py-1.5 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AdditionalBookingModal({
  booking,
  open,
  onClose,
}: {
  booking: Booking;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('type');
  const [pending, setPending] = useState<AdditionalItem[]>([]);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days: any[] = useMemo(
    () => (Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : []),
    [booking.itinerarySnapshot],
  );
  const existing = useMemo(() => listExistingAdditions(days), [days]);
  const preHotels = useMemo(() => nightHotelNames(days, 'pre_night'), [days]);
  const postHotels = useMemo(() => nightHotelNames(days, 'post_night'), [days]);

  const pendingByService = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pending) {
      const id = p.day?.transportSelections?.[0]?.serviceId;
      if (id) m.set(id, (m.get(id) ?? 0) + 1);
    }
    return m;
  }, [pending]);

  const reset = () => {
    setStep('type');
    setPending([]);
    setReason('');
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (next || saving) return;
    onClose();
    reset();
  };

  const room = MAX_PENDING - pending.length;

  const addNights = (kind: 'pre_night' | 'post_night', nights: number) => {
    const items = buildNightItems(days, kind, Math.min(nights, Math.max(room, 0)));
    if (items.length === 0) return;
    setError(null);
    setPending((p) => [...p, ...items]);
  };

  const addAirport = (kind: 'airport_arrival' | 'airport_departure', service: AirportService) => {
    if (room < 1) return;
    setError(null);
    setPending((p) => [...p, buildAirportItem(kind, service)]);
  };

  const removePending = (index: number) => setPending((p) => p.filter((_, i) => i !== index));

  const save = async () => {
    if (pending.length === 0 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await bookingApi.createAdditional(booking.id, {
        additions: pending.map(({ kind, day }) => ({ kind, day })),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      void queryClient.invalidateQueries({
        predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
      });
      const notes = ['The price was not changed — amend the invoice separately if it should change.'];
      if (result.pendingLines > 0) notes.push('The new hotel / transport lines are waiting for their department to confirm.');
      toast({
        title: `Additional booking saved as version ${result.revision.revisionNumber}`,
        description: notes.join(' '),
      });
      onClose();
      reset();
    } catch (e: any) {
      setError(errMsg(e, 'Failed to save the additional booking'));
    } finally {
      setSaving(false);
    }
  };

  const parent = PARENT[step];

  return (
    <Modal
      isOpen={open}
      onClose={handleOpenChange}
      size="lg"
      title={STEP_TITLE[step]}
      description={
        step === 'type'
          ? `${booking.bookingNumber} is confirmed and locked. An additional booking adds new days to it and is saved as a new version.`
          : 'Nothing is saved until you press Save at the bottom.'
      }
    >
      <div className="space-y-4">
        {step === 'type' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<CalendarCheck className="w-4 h-4" />}
              title="Pre booked"
              description="Pre night, post night, or airport arrival / departure transport."
              onClick={() => setStep('prebooked')}
            />
            <OptionCard
              icon={<ShoppingBag className="w-4 h-4" />}
              title="Ground sales"
              description="Not available yet."
              badge="Coming soon"
              disabled
            />
          </div>
        )}

        {step === 'prebooked' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<Moon className="w-4 h-4" />}
              title="Pre night"
              description="Extra hotel night(s) before the trip."
              onClick={() => setStep('pre_night')}
            />
            <OptionCard
              icon={<Moon className="w-4 h-4" />}
              title="Post night"
              description="Extra hotel night(s) after the trip."
              onClick={() => setStep('post_night')}
            />
            <OptionCard
              icon={<Bus className="w-4 h-4" />}
              title="Transport"
              description="Airport arrival or airport departure transport, added as its own day."
              onClick={() => setStep('transport')}
            />
          </div>
        )}

        {step === 'pre_night' && (
          <>
            <ExistingList kind="pre_night" items={existing.pre_night} />
            <AddNights
              kind="pre_night"
              hotelNames={preHotels}
              disabledReason={room < 1 ? `At most ${MAX_PENDING} days can be added at once` : null}
              onAdd={(n) => addNights('pre_night', n)}
            />
          </>
        )}

        {step === 'post_night' && (
          <>
            <ExistingList kind="post_night" items={existing.post_night} />
            <AddNights
              kind="post_night"
              hotelNames={postHotels}
              disabledReason={room < 1 ? `At most ${MAX_PENDING} days can be added at once` : null}
              onAdd={(n) => addNights('post_night', n)}
            />
          </>
        )}

        {step === 'transport' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<PlaneLanding className="w-4 h-4" />}
              title="Airport arrival"
              description="Adds a new day at the start of the itinerary."
              onClick={() => setStep('airport_arrival')}
            />
            <OptionCard
              icon={<PlaneTakeoff className="w-4 h-4" />}
              title="Airport departure"
              description="Adds a new day at the end of the itinerary."
              onClick={() => setStep('airport_departure')}
            />
          </div>
        )}

        {step === 'airport_arrival' && (
          <AirportStep
            kind="airport_arrival"
            existing={existing.airport_arrival}
            pendingByService={pendingByService}
            onAdd={(s) => addAirport('airport_arrival', s)}
          />
        )}

        {step === 'airport_departure' && (
          <AirportStep
            kind="airport_departure"
            existing={existing.airport_departure}
            pendingByService={pendingByService}
            onAdd={(s) => addAirport('airport_departure', s)}
          />
        )}

        {pending.length > 0 && (
          <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3">
            <p className="text-xs font-semibold text-slate-800">To be added ({pending.length})</p>
            <ul className="space-y-1">
              {pending.map((p, i) => (
                <li key={i} className="flex items-center gap-2 text-xs text-slate-700">
                  <span className="text-slate-400">{KIND_ICON[p.kind]}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{KIND_LABEL[p.kind]}</span>
                    <span className="text-slate-500"> · {String(p.day?.title ?? '').replace(/^.*? · /, '')}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${KIND_LABEL[p.kind]}`}
                    onClick={() => removePending(i)}
                    className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={2000}
              placeholder="Reason (optional) — shown in the version history"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-slate-400"
            />
          </div>
        )}

        {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          {parent ? (
            <button
              type="button"
              onClick={() => setStep(parent)}
              disabled={saving}
              className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors disabled:opacity-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={pending.length === 0 || saving}
            onClick={save}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {pending.length > 0 ? `Save ${pending.length} addition${pending.length === 1 ? '' : 's'}` : 'Nothing to save yet'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
