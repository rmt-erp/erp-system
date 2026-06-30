'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { bookingApi } from '@/lib/api/bookingApi';
import { computePricingBreakdown } from '@/app/(dashboard)/itinerary/components/PricingUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import {
  ArrowLeft, MapPin, Calendar, Users, DollarSign,
  Loader2, CheckCircle2, ChevronRight, User, Mail, Phone,
  Hotel, Bus, Plane, FileText, Activity,
} from 'lucide-react';

// ── Category display ──────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string> = {
  hotel:     'bg-violet-50 text-violet-600',
  transport: 'bg-sky-50 text-sky-600',
  airline:   'bg-blue-50 text-blue-600',
  guide:     'bg-amber-50 text-amber-600',
  permit:    'bg-rose-50 text-rose-500',
  activity:  'bg-emerald-50 text-emerald-600',
  custom:    'bg-slate-100 text-slate-500',
};

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  hotel:     <Hotel className="w-3 h-3" />,
  transport: <Bus className="w-3 h-3" />,
  airline:   <Plane className="w-3 h-3" />,
  guide:     <User className="w-3 h-3" />,
  permit:    <FileText className="w-3 h-3" />,
  activity:  <Activity className="w-3 h-3" />,
  custom:    <FileText className="w-3 h-3" />,
};

// ── Build costing lines from computePricingBreakdown output ──────────────────

function buildCostingLines(
  breakdown: ReturnType<typeof computePricingBreakdown>,
  groupSize: number,
): Array<{ category: string; dayNumber: number | null; label: string; currency: string; total: number }> {
  const lines: Array<{ category: string; dayNumber: number | null; label: string; currency: string; total: number }> = [];

  for (const h of breakdown.hotels) {
    lines.push({
      category: 'hotel',
      dayNumber: h.dayNumber,
      label: `${h.vendorName} — ${h.roomTypeName}`,
      currency: h.currency ?? 'USD',
      total: h.perPersonPrice * groupSize,
    });
  }
  for (const t of breakdown.transports) {
    lines.push({
      category: 'transport',
      dayNumber: t.dayNumber,
      label: `${t.vendorName} — ${t.vehicleType}`,
      currency: t.currency ?? 'USD',
      total: t.totalPrice,
    });
  }
  for (const a of breakdown.airlines) {
    lines.push({
      category: 'airline',
      dayNumber: a.dayNumber,
      label: `${a.vendorName} — ${a.sectorName}`,
      currency: a.currency ?? 'NPR',
      total: a.sellingPrice * groupSize,
    });
  }
  for (const g of breakdown.guides) {
    lines.push({
      category: 'guide',
      dayNumber: g.dayNumber,
      label: `${g.serviceName}${g.roleName ? ` (${g.roleName})` : ''}`,
      currency: g.currency ?? 'USD',
      total: g.totalPrice,
    });
  }
  for (const p of breakdown.permits) {
    lines.push({
      category: 'permit',
      dayNumber: p.dayNumber,
      label: `${p.serviceName}${p.permitName ? ` — ${p.permitName}` : ''}`,
      currency: 'USD',
      total: p.totalUsd * groupSize,
    });
  }
  for (const ac of breakdown.activities) {
    lines.push({
      category: 'activity',
      dayNumber: ac.dayNumber,
      label: ac.activityName,
      currency: ac.currency ?? 'NPR',
      total: (ac.sellingPrice ?? 0) * groupSize,
    });
  }
  for (const s of breakdown.activitySuppliers) {
    lines.push({
      category: 'activity',
      dayNumber: s.dayNumber,
      label: s.vendorName + (s.activityName ? ` — ${s.activityName}` : ''),
      currency: 'USD',
      total: s.totalUsd * groupSize,
    });
  }

  return lines;
}

function sumByCurrency(
  lines: Array<{ currency: string; total: number }>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const l of lines) {
    result[l.currency] = (result[l.currency] ?? 0) + l.total;
  }
  return result;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function NewBookingPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [itineraryId, setItineraryId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [adultsCount, setAdultsCount] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);

  const groupSize = adultsCount + childrenCount;

  // ── Fetch confirmed itineraries list ──────────────────────────────────────
  const { data: itineraries, isLoading: itinListLoading } = useQuery({
    queryKey: ['itineraries-for-booking'],
    queryFn: () => itineraryApi.list({ status: 'confirmed' }),
  });

  // ── Fetch selected itinerary FULL data for costing ───────────────────────
  const { data: selectedItinerary, isLoading: selectedLoading } = useQuery({
    queryKey: ['itinerary-full', itineraryId],
    queryFn: () => itineraryApi.get(itineraryId),
    enabled: !!itineraryId,
  });

  // ── Compute costing client-side using PricingUtils ───────────────────────
  const costingLines = useMemo(() => {
    if (!selectedItinerary?.days?.length) return [];
    try {
      const breakdown = computePricingBreakdown(
        selectedItinerary.days,
        groupSize,
        selectedItinerary.hasGitFitPricing,
        selectedItinerary.hasAgentPricing,
        selectedItinerary.selectedAgentIds ?? null,
      );
      return buildCostingLines(breakdown, groupSize);
    } catch {
      return [];
    }
  }, [selectedItinerary, groupSize]);

  const totalsByCurrency = useMemo(() => sumByCurrency(costingLines), [costingLines]);

  const previewLoading = !!itineraryId && selectedLoading;

  // ── Create booking ────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: () =>
      bookingApi.createFromItinerary({
        itineraryId,
        customerName,
        customerEmail,
        customerPhone: customerPhone || undefined,
        departureDate,
        returnDate,
        adultsCount,
        childrenCount,
      }),
    onSuccess: (booking) => {
      toast({ title: 'Booking created', description: `${booking.bookingNumber} is ready.` });
      router.push(`/bookings/${booking.id}`);
    },
    onError: (err: any) => {
      toast({
        title: 'Could not create booking',
        description: err?.response?.data?.message ?? 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const canSubmit = itineraryId && customerName && customerEmail && departureDate && returnDate;

  const step1Done = !!itineraryId;
  const step2Done = step1Done && !!(customerName && customerEmail);
  const step3Done = step2Done && !!(departureDate && returnDate);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/bookings">
              <button className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors">
                <ArrowLeft className="w-4 h-4" />
                Bookings
              </button>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-sm font-semibold text-slate-800">New Booking</span>
          </div>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={!canSubmit || createMutation.isPending}
            className="bg-slate-900 hover:bg-slate-700 text-white px-6"
          >
            {createMutation.isPending ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating…</>
            ) : 'Create Booking'}
          </Button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Form ─────────────────────────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-5">

          {/* Step 1: Itinerary */}
          <FormSection number="1" title="Select Itinerary" done={step1Done}>
            {itinListLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin" />Loading itineraries…
              </div>
            ) : !itineraries?.length ? (
              <p className="text-sm text-slate-400 py-2">
                No confirmed itineraries found.{' '}
                <Link href="/itinerary" className="text-slate-700 underline underline-offset-2">Create one →</Link>
              </p>
            ) : (
              <Select value={itineraryId} onValueChange={setItineraryId}>
                <SelectTrigger className="w-full h-11 border-slate-200 bg-white text-slate-800">
                  <SelectValue placeholder="Choose a confirmed itinerary…" />
                </SelectTrigger>
                {/* position="popper" prevents item-aligned portal measurement hang */}
                <SelectContent position="popper" className="max-h-72">
                  {itineraries.map((it: any) => (
                    <SelectItem key={it.id} value={it.id}>
                      <span className="font-medium">{it.title}</span>
                      <span className="text-slate-400 ml-2">— {it.destination} · {it.numberOfDays}d</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {selectedItinerary && (
              <div className="mt-3 flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">{selectedItinerary.title}</p>
                  <p className="text-xs text-slate-500">
                    {selectedItinerary.destination} · {selectedItinerary.numberOfDays} days · default group {selectedItinerary.groupSize} pax
                  </p>
                </div>
              </div>
            )}
          </FormSection>

          {/* Step 2: Customer */}
          <FormSection number="2" title="Customer Details" done={!!step2Done} disabled={!step1Done}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Full Name" icon={<User className="w-3.5 h-3.5" />}>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Jane Doe"
                  className="h-10 border-slate-200"
                  disabled={!step1Done}
                />
              </Field>
              <Field label="Email Address" icon={<Mail className="w-3.5 h-3.5" />}>
                <Input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="h-10 border-slate-200"
                  disabled={!step1Done}
                />
              </Field>
              <Field label="Phone" icon={<Phone className="w-3.5 h-3.5" />} optional>
                <Input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+1 555 000 0000"
                  className="h-10 border-slate-200"
                  disabled={!step1Done}
                />
              </Field>
            </div>
          </FormSection>

          {/* Step 3: Dates & Group */}
          <FormSection number="3" title="Trip Dates & Group Size" done={!!step3Done} disabled={!step2Done}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Departure Date" icon={<Calendar className="w-3.5 h-3.5" />}>
                <Input
                  type="date"
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                  className="h-10 border-slate-200"
                  disabled={!step2Done}
                />
              </Field>
              <Field label="Return Date" icon={<Calendar className="w-3.5 h-3.5" />}>
                <Input
                  type="date"
                  value={returnDate}
                  min={departureDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="h-10 border-slate-200"
                  disabled={!step2Done}
                />
              </Field>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium text-slate-500 mb-3 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />GROUP SIZE
              </p>
              <div className="flex items-center gap-6">
                <Counter label="Adults" value={adultsCount} min={1} onChange={setAdultsCount} disabled={!step2Done} />
                <Counter label="Children" value={childrenCount} min={0} onChange={setChildrenCount} disabled={!step2Done} />
              </div>
            </div>
          </FormSection>
        </div>

        {/* ── Cost summary ──────────────────────────────────────────────── */}
        <div>
          <div className="sticky top-24 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">Cost Summary</span>
                {previewLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
              </div>

              {!itineraryId && (
                <div className="px-5 py-10 text-center">
                  <DollarSign className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                  <p className="text-xs text-slate-400">Select an itinerary to see the estimated cost</p>
                </div>
              )}

              {itineraryId && previewLoading && (
                <div className="px-5 py-10 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              )}

              {itineraryId && !previewLoading && costingLines.length === 0 && (
                <div className="px-5 py-8 text-center">
                  <p className="text-xs text-slate-400">No costing data found for this itinerary.</p>
                  <p className="text-[10px] text-slate-300 mt-1">Make sure the itinerary has hotels, transport, or other items added.</p>
                </div>
              )}

              {costingLines.length > 0 && (
                <>
                  {/* Line items */}
                  <div className="px-5 py-3 space-y-1.5 max-h-72 overflow-y-auto">
                    {costingLines.map((l, i) => (
                      <div key={i} className="flex items-center justify-between text-xs py-0.5 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {l.dayNumber != null && (
                            <span className="text-[10px] text-slate-400 shrink-0 w-5">D{l.dayNumber}</span>
                          )}
                          <span className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${CATEGORY_COLORS[l.category] ?? CATEGORY_COLORS.custom}`}>
                            {CATEGORY_ICONS[l.category]}
                            {l.category}
                          </span>
                          <span className="text-slate-600 truncate">{l.label}</span>
                        </div>
                        <span className="text-slate-800 font-medium shrink-0 text-[11px]">
                          {l.currency} {Number(l.total).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Totals */}
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 space-y-2">
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide">Estimated Total · {groupSize} pax</p>
                    {Object.entries(totalsByCurrency).map(([cur, total]) => (
                      <div key={cur} className="flex items-baseline justify-between">
                        <span className="text-xs text-slate-500">{cur}</span>
                        <span className="text-lg font-bold text-slate-900">
                          {Number(total).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    ))}
                    <p className="text-[10px] text-slate-400">{costingLines.length} line items</p>
                  </div>
                </>
              )}
            </div>

            {canSubmit && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <p className="text-xs text-emerald-700">All required fields filled. Ready to create.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function FormSection({
  number, title, done, disabled, children,
}: {
  number: string; title: string; done?: boolean; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl border bg-white shadow-sm overflow-hidden transition-opacity ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
          {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : number}
        </div>
        <span className="text-sm font-semibold text-slate-800">{title}</span>
      </div>
      <div className="px-5 py-5">{children}</div>
    </div>
  );
}

function Field({ label, icon, optional, children }: {
  label: string; icon?: React.ReactNode; optional?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
        {icon}{label}
        {optional && <span className="text-slate-300 font-normal">(optional)</span>}
      </Label>
      {children}
    </div>
  );
}

function Counter({ label, value, min, onChange, disabled }: {
  label: string; value: number; min: number; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-slate-500 w-12">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={disabled || value <= min}
          className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-base leading-none"
        >−</button>
        <span className="w-5 text-center text-sm font-semibold text-slate-800">{value}</span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={disabled}
          className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-base leading-none"
        >+</button>
      </div>
    </div>
  );
}