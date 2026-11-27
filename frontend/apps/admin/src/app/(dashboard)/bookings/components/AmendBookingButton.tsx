'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CalendarPlus, FilePenLine, ListChecks, Receipt, Layers, Users } from 'lucide-react';
import type { Booking, RevisionScope } from '@/lib/api/bookingApi';
import { Modal } from '@/components/ui/modal';
import { Checkbox } from '@/components/ui/checkbox';
import { buildAmendQuery } from '@/lib/booking-amend';
import { AmendTripDetailsModal } from './AmendTripDetailsModal';
import { AdditionalBookingModal } from './AdditionalBookingModal';

const SCOPE_OPTIONS: {
  value: RevisionScope | 'trip' | 'additional';
  title: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'itinerary',
    title: 'Itinerary',
    description: 'Change what happens on the days you pick. The price stays as it is.',
    icon: <ListChecks className="w-4 h-4" />,
  },
  {
    value: 'invoice',
    title: 'Invoice',
    description: 'Change the costing for the days you pick. Itinerary text stays as it is.',
    icon: <Receipt className="w-4 h-4" />,
  },
  {
    value: 'both',
    title: 'Itinerary and invoice',
    description: 'Change both the plan and the costing for the days you pick.',
    icon: <Layers className="w-4 h-4" />,
  },
  {
    value: 'trip',
    title: 'Trip details',
    description: 'Change the travel dates, pax size or traveller details (names, passports, who stays). The price stays as it is.',
    icon: <Users className="w-4 h-4" />,
  },
  {
    value: 'additional',
    title: 'Additional booking',
    description: 'Add a pre night, post night, airport arrival or airport departure as new days. The price stays as it is.',
    icon: <CalendarPlus className="w-4 h-4" />,
  },
];

interface DayRow {
  dayNumber: number;
  title: string;
  dateLabel: string | null;
  tags: string[];
}

/** "3 hotels" style label, only for non-empty lists. */
function count(list: unknown, singular: string, plural = `${singular}s`): string | null {
  const n = Array.isArray(list) ? list.length : 0;
  if (n === 0) return null;
  return `${n} ${n === 1 ? singular : plural}`;
}

/** Date of a day = departure date + (dayNumber - 1), computed without timezone drift. */
function dayDateLabel(departureDate: string | null | undefined, dayNumber: number): string | null {
  const iso = (departureDate ?? '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + dayNumber - 1);
  return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * The days offered in the picker. Uses booking.itinerarySnapshot with its
 * stored day numbers: that is exactly the list the amendment endpoint
 * validates against, so every day shown here can be amended.
 */
function buildDayRows(booking: Booking): DayRow[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  return days
    .filter((d) => Number.isInteger(Number(d?.dayNumber)) && Number(d.dayNumber) >= 1)
    .map((d) => {
      const dayNumber = Number(d.dayNumber);
      const activityCount =
        (Array.isArray(d.activitySelections) ? d.activitySelections.length : 0) +
        (Array.isArray(d.activitySupplierSelections) ? d.activitySupplierSelections.length : 0);
      return {
        dayNumber,
        title: (typeof d.title === 'string' && d.title.trim()) || `Day ${dayNumber}`,
        dateLabel: dayDateLabel(booking.departureDate, dayNumber),
        tags: [
          count(d.hotelSelections, 'hotel'),
          count(d.transportSelections, 'transfer'),
          count(d.airlineSelections, 'flight'),
          count(d.guideSelections, 'guide'),
          count(d.permitSelections, 'permit'),
          activityCount ? `${activityCount} ${activityCount === 1 ? 'activity' : 'activities'}` : null,
        ].filter((t): t is string => !!t),
      };
    })
    .sort((a, b) => a.dayNumber - b.dayNumber);
}

/**
 * "Amend" button for a LOCKED booking, and the modal it opens:
 *   step 1 — what to amend (itinerary / invoice / both)
 *   step 2 — which days (pick any number, or all)
 * Continue takes the user to the booking Edit page with the choices in the URL
 * (see lib/booking-amend.ts). The caller decides who sees this button.
 */
export function AmendBookingButton({ booking }: { booking: Booking }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'scope' | 'days'>('scope');
  const [scope, setScope] = useState<RevisionScope | 'trip' | 'additional' | null>(null);
  const [tripOpen, setTripOpen] = useState(false);
  const [additionalOpen, setAdditionalOpen] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const rows = useMemo(() => buildDayRows(booking), [booking]);
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const someSelected = selected.size > 0 && !allSelected;

  const reset = () => {
    setStep('scope');
    setScope(null);
    setSelected(new Set());
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const toggleDay = (dayNumber: number, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(dayNumber);
      else next.delete(dayNumber);
      return next;
    });
  };

  const toggleAll = (on: boolean) => {
    setSelected(on ? new Set(rows.map((r) => r.dayNumber)) : new Set());
  };

  const handleContinue = () => {
    if (!scope || scope === 'trip' || scope === 'additional' || selected.size === 0) return;
    const query = buildAmendQuery({ scope, dayNumbers: Array.from(selected) });
    setOpen(false);
    router.push(`/bookings/${booking.id}/edit?${query}`);
  };

  const scopeLabel = SCOPE_OPTIONS.find((o) => o.value === scope)?.title ?? '';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Change this confirmed booking. Every change is saved as a new version."
        className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg px-3 py-2 transition-colors"
      >
        <FilePenLine className="w-3.5 h-3.5" />
        Amend
      </button>

      <Modal
        isOpen={open}
        onClose={handleOpenChange}
        size="lg"
        title={step === 'scope' ? 'Amend booking' : 'Which days do you want to change?'}
        description={
          step === 'scope'
            ? `${booking.bookingNumber} is confirmed and locked. Choose what you want to change. Each amendment is saved as a new version, and the earlier versions stay available.`
            : `Amending: ${scopeLabel}. Everything outside the days you pick stays locked.`
        }
      >
        {step === 'scope' && (
          <div className="space-y-4">
            <div role="radiogroup" aria-label="What to amend" className="grid gap-2.5">
              {SCOPE_OPTIONS.map((opt) => {
                const active = scope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setScope(opt.value)}
                    className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      active
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {opt.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900">{opt.title}</span>
                      <span className="block text-xs text-slate-500 mt-0.5">{opt.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleOpenChange(false)}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!scope}
                onClick={() => {
                  if (scope === 'trip') {
                    // Trip details are edited in their own window — no day picker.
                    handleOpenChange(false);
                    setTripOpen(true);
                  } else if (scope === 'additional') {
                    // Additional booking adds NEW days, so it has no day picker either — it uses the same window as
                    // the "Additional booking" button next to Amend.
                    handleOpenChange(false);
                    setAdditionalOpen(true);
                  } else {
                    setStep('days');
                  }
                }}
                className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {step === 'days' && (
          <div className="space-y-4">
            {rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center">
                <p className="text-sm font-medium text-slate-700">This booking has no itinerary days to amend.</p>
                <p className="text-xs text-slate-400 mt-1">Only bookings with a day-by-day itinerary can be amended here.</p>
              </div>
            ) : (
              <>
                <label
                  htmlFor="amend-all-days"
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 cursor-pointer"
                >
                  <Checkbox
                    id="amend-all-days"
                    checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                    onCheckedChange={(v) => toggleAll(v === true)}
                  />
                  <span className="text-sm font-semibold text-slate-800">Edit all days</span>
                  <span className="ml-auto text-xs text-slate-400">
                    {selected.size} of {rows.length} selected
                  </span>
                </label>

                <div className="max-h-[42vh] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {rows.map((row) => {
                    const id = `amend-day-${row.dayNumber}`;
                    const checked = selected.has(row.dayNumber);
                    return (
                      <label
                        key={row.dayNumber}
                        htmlFor={id}
                        className={`flex items-start gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                          checked ? 'bg-sky-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <Checkbox
                          id={id}
                          className="mt-0.5"
                          checked={checked}
                          onCheckedChange={(v) => toggleDay(row.dayNumber, v === true)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className="text-sm font-semibold text-slate-800 shrink-0">Day {row.dayNumber}</span>
                            {row.dateLabel && <span className="text-[11px] text-slate-400 shrink-0">{row.dateLabel}</span>}
                          </span>
                          {row.title !== `Day ${row.dayNumber}` && (
                            <span className="block text-xs text-slate-600 truncate">{row.title}</span>
                          )}
                          {row.tags.length > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {row.tags.map((t) => (
                                <span key={t} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                                  {t}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep('scope')}
                className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={handleContinue}
                className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
              >
                {selected.size > 0
                  ? `Amend ${allSelected ? 'all days' : `${selected.size} day${selected.size === 1 ? '' : 's'}`}`
                  : 'Select at least one day'}
                {selected.size > 0 && <ArrowRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {tripOpen && <AmendTripDetailsModal booking={booking} open onClose={() => setTripOpen(false)} />}
      {additionalOpen && <AdditionalBookingModal booking={booking} open onClose={() => setAdditionalOpen(false)} />}
    </>
  );
}