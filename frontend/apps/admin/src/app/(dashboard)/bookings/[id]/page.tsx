'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi, BookingStatus } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { BookingPdfEditor } from '../components/BookingPdfEditor';
import { SendBookingEmailDialog } from '../components/SendBookingEmailDialog';
import { DeleteBookingDialog } from '../components/DeleteBookingDailog';
import { ClientItinerary } from '@/app/(dashboard)/itinerary/components/ClientItinerary';
import { OfficeItinerary } from '@/app/(dashboard)/itinerary/components/OfficeItinerary';
import {
  ArrowLeft, ChevronRight, MapPin, Calendar, Users,
  DollarSign, FileText, Send, CreditCard, Receipt,
  CheckCircle2, Clock, Ban, Plane, Pencil,
  Globe2, Cake, BookKey, CalendarClock, Utensils, BedDouble,
} from 'lucide-react';

const STATUS_CONFIG: Record<BookingStatus, { label: string; icon: React.ReactNode; className: string }> = {
  draft:          { label: 'Draft',          icon: <FileText className="w-3 h-3" />,     className: 'bg-slate-100 text-slate-600' },
  tentative:      { label: 'Tentative',      icon: <Clock className="w-3 h-3" />,        className: 'bg-amber-50 text-amber-600 border border-amber-200' },
  confirmed:      { label: 'Confirmed',      icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-sky-50 text-sky-600 border border-sky-200' },
  partially_paid: { label: 'Partial Pay',    icon: <CreditCard className="w-3 h-3" />,   className: 'bg-violet-50 text-violet-600 border border-violet-200' },
  fully_paid:     { label: 'Fully Paid',     icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-emerald-50 text-emerald-600 border border-emerald-200' },
  in_progress:    { label: 'In Progress',    icon: <Plane className="w-3 h-3" />,        className: 'bg-blue-50 text-blue-600 border border-blue-200' },
  completed:      { label: 'Completed',      icon: <CheckCircle2 className="w-3 h-3" />, className: 'bg-slate-100 text-slate-600' },
  cancelled:      { label: 'Cancelled',      icon: <Ban className="w-3 h-3" />,          className: 'bg-rose-50 text-rose-500 border border-rose-200' },
};

const CATEGORY_COLORS: Record<string, string> = {
  hotel:     'bg-violet-50 text-violet-600',
  transport: 'bg-sky-50 text-sky-600',
  airline:   'bg-blue-50 text-blue-600',
  guide:     'bg-amber-50 text-amber-600',
  permit:    'bg-rose-50 text-rose-500',
  activity:  'bg-emerald-50 text-emerald-600',
  custom:    'bg-slate-100 text-slate-500',
};

const TABS = ['Overview', 'Cost Breakdown', 'Itinerary PDF', 'Office Sheet', 'Client Sheet'] as const;
type Tab = typeof TABS[number];

export default function BookingDetailPage() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('Overview');

  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
  });

  // Office Sheet / Client Sheet render the live itinerary (not the frozen
  // itinerarySnapshot) so they always reflect the current vendor selections —
  // same data source these tabs used on the itinerary plan page before moving
  // here. Only fetched once we know which itinerary this booking came from,
  // and only while one of those two tabs is actually active.
  const { data: liveItinerary, isLoading: itineraryLoading } = useQuery({
    queryKey: ['itinerary-for-booking-sheets', booking?.itineraryId],
    queryFn: () => itineraryApi.get(booking!.itineraryId),
    enabled: !!booking?.itineraryId && (activeTab === 'Office Sheet' || activeTab === 'Client Sheet'),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading booking…</p>
        </div>
      </div>
    );
  }

  if (!booking) return null;

  const sc = STATUS_CONFIG[booking.status];
  const paidPct = booking.totalAmount > 0
    ? Math.min(100, Math.round((booking.paidAmount / booking.totalAmount) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/bookings">
              <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Bookings</span>
              </button>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            <span className="text-sm font-bold text-slate-800 truncate">{booking.bookingNumber}</span>
            <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ml-1 ${sc.className}`}>
              {sc.icon}{sc.label}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link href={`/bookings/new/${booking.id}/edit-pdf`}>
              <button className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors">
                <Pencil className="w-3.5 h-3.5" />
                Edit PDF
              </button>
            </Link>
            <SendBookingEmailDialog booking={booking} />
            <DeleteBookingDialog
              bookingId={booking.id}
              bookingNumber={booking.bookingNumber}
              variant="button"
              onDeleted={() => router.push('/bookings')}
            />
          </div>
        </div>
      </div>

      {/* Hero strip */}
      <div className="bg-white border-b border-slate-100 px-6 py-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>{booking.itineraryTitle}{booking.destination ? ` · ${booking.destination}` : ''}</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">{booking.bookingNumber}</h1>
            </div>
            {/* Payment bar */}
            <div className="sm:text-right">
              <p className="text-xs text-slate-400 mb-1">
                {booking.currency} {Number(booking.paidAmount).toLocaleString()} paid of {Number(booking.totalAmount).toLocaleString()}
              </p>
              <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all"
                  style={{ width: `${paidPct}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">{paidPct}% paid</p>
            </div>
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="bg-white border-b border-slate-100 px-6 py-4">
        <div className="max-w-7xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            icon={<Users className="w-4 h-4 text-slate-400" />}
            label="Travellers"
            value={`${booking.adultsCount} adult${booking.adultsCount !== 1 ? 's' : ''}${booking.childrenCount ? `, ${booking.childrenCount} child` : ''}`}
          />
          <StatCard
            icon={<Calendar className="w-4 h-4 text-slate-400" />}
            label="Departure"
            value={new Date(booking.departureDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
          />
          <StatCard
            icon={<Calendar className="w-4 h-4 text-slate-400" />}
            label="Return"
            value={new Date(booking.returnDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
          />
          <StatCard
            icon={<DollarSign className="w-4 h-4 text-slate-400" />}
            label="Balance Due"
            value={`${booking.currency} ${Number(booking.balanceAmount).toLocaleString()}`}
            valueClass={booking.balanceAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-slate-200 px-6">
        <div className="max-w-7xl mx-auto flex gap-0">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setActiveTab(t)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === t
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        {activeTab === 'Overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Travellers — every pax captured at booking creation */}
            <div className="md:col-span-2">
              <PaxDetailsPanel booking={booking} />
            </div>

            {/* Customer */}
            <Panel title="Customer" icon={<Users className="w-4 h-4" />}>
              <InfoRow label="Name" value={booking.customerName ?? '—'} />
              <InfoRow label="Email" value={booking.customerEmail ?? '—'} />
              {booking.customerPhone && <InfoRow label="Phone" value={booking.customerPhone} />}
            </Panel>

            {/* Payment */}
            <Panel title="Payment" icon={<Receipt className="w-4 h-4" />}>
              <InfoRow
                label="Total"
                value={`${booking.currency} ${Number(booking.totalAmount).toLocaleString()}`}
                valueClass="font-bold text-slate-900"
              />
              <InfoRow
                label="Paid"
                value={`${booking.currency} ${Number(booking.paidAmount).toLocaleString()}`}
                valueClass="text-emerald-600 font-semibold"
              />
              <InfoRow
                label="Balance"
                value={`${booking.currency} ${Number(booking.balanceAmount).toLocaleString()}`}
                valueClass={booking.balanceAmount > 0 ? 'text-rose-500 font-semibold' : 'text-slate-600'}
              />
            </Panel>

            {/* PDF Status */}
            <Panel title="PDF & Communication" icon={<Send className="w-4 h-4" />}>
              {booking.pdfSentAt ? (
                <>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-6 h-6 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                    <span className="text-sm text-emerald-700 font-medium">
                      Sent {booking.pdfSendCount > 1 ? `${booking.pdfSendCount} times` : ''}
                    </span>
                  </div>
                  <InfoRow label="Last sent" value={new Date(booking.pdfSentAt).toLocaleString()} />
                  {booking.pdfSentTo && (
                    <InfoRow label="Recipients" value={booking.pdfSentTo.join(', ')} />
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-slate-400 text-sm py-1">
                  <FileText className="w-4 h-4" />
                  PDF not yet sent to customer
                </div>
              )}
              {booking.pdfGeneratedAt && (
                <InfoRow
                  label="PDF generated"
                  value={new Date(booking.pdfGeneratedAt).toLocaleString()}
                />
              )}
            </Panel>

            {/* Notes */}
            {booking.notes && (
              <Panel title="Notes" icon={<FileText className="w-4 h-4" />}>
                <p className="text-sm text-slate-600 whitespace-pre-wrap">{booking.notes}</p>
              </Panel>
            )}
          </div>
        )}

        {activeTab === 'Cost Breakdown' && (
          booking.costing ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800">Line Items</h2>
                <span className="text-xs text-slate-400">{booking.costing.lines.length} items · group of {booking.costing.groupSize}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-50">
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-5 py-2.5">Day</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-2.5">Category</th>
                      <th className="text-left text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-2.5">Item</th>
                      <th className="text-center text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-2.5">Qty</th>
                      <th className="text-right text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-4 py-2.5">Unit</th>
                      <th className="text-right text-[10px] font-semibold text-slate-400 uppercase tracking-wide px-5 py-2.5">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {booking.costing.lines.map((l, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-3 text-xs text-slate-400">
                          {l.dayNumber != null ? `Day ${l.dayNumber}` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${CATEGORY_COLORS[l.category] ?? 'bg-slate-100 text-slate-500'}`}>
                            {l.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-700">{l.label}</td>
                        <td className="px-4 py-3 text-sm text-slate-600 text-center">{l.quantity}</td>
                        <td className="px-4 py-3 text-sm text-slate-600 text-right">
                          {l.currency} {Number(l.unitPrice).toLocaleString()}
                        </td>
                        <td className="px-5 py-3 text-sm font-semibold text-slate-900 text-right">
                          {l.currency} {Number(l.total).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-100">
                <div className="flex justify-end gap-8">
                  {Object.entries(booking.costing.totalsByCurrency).map(([cur, total]) => (
                    <div key={cur} className="text-right">
                      <p className="text-[10px] text-slate-400 uppercase tracking-wide">{cur} Total</p>
                      <p className="text-xl font-bold text-slate-900">{Number(total).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
              <Receipt className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm text-slate-400">No costing data available for this booking.</p>
            </div>
          )
        )}

        {activeTab === 'Itinerary PDF' && (
          <BookingPdfEditor booking={booking} />
        )}

        {activeTab === 'Office Sheet' && (
          itineraryLoading || !liveItinerary ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
              <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate-400">Loading office sheet…</p>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Office Booking Sheet</h1>
              <p className="text-slate-500 text-sm mb-6">Internal operational view with editable fields.</p>
              <OfficeItinerary itinerary={liveItinerary} />
            </div>
          )
        )}

        {activeTab === 'Client Sheet' && (
          itineraryLoading || !liveItinerary ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
              <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate-400">Loading client sheet…</p>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Client Itinerary</h1>
              <p className="text-slate-500 text-sm mb-6">Preview exactly what the client will receive.</p>
              <ClientItinerary itinerary={liveItinerary} />
            </div>
          )
        )}
      </div>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatCard({ icon, label, value, valueClass }: {
  icon: React.ReactNode; label: string; value: string; valueClass?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div>
        <p className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">{label}</p>
        <p className={`text-sm font-semibold text-slate-800 ${valueClass ?? ''}`}>{value}</p>
      </div>
    </div>
  );
}

function Panel({ title, icon, children }: {
  title: string; icon: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
        {icon}
        <span className="text-xs font-semibold uppercase tracking-wide">{title}</span>
      </div>
      <div className="px-5 py-4 space-y-3">{children}</div>
    </div>
  );
}

function PaxDetailsPanel({ booking }: { booking: import('@/lib/api/bookingApi').Booking }) {
  const pax = booking.paxDetails ?? [];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4" />
          <span className="text-xs font-semibold uppercase tracking-wide">Travellers</span>
        </div>
        <span className="text-[11px] text-slate-400">
          {pax.length > 0
            ? `${pax.length} pax`
            : `${booking.adultsCount} adult${booking.adultsCount !== 1 ? 's' : ''}${booking.childrenCount ? `, ${booking.childrenCount} child` : ''}${booking.infantsCount ? `, ${booking.infantsCount} infant` : ''}`}
        </span>
      </div>

      {pax.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <Users className="w-8 h-8 text-slate-200 mx-auto mb-2" />
          <p className="text-sm text-slate-400">No individual traveller details were captured for this booking.</p>
        </div>
      ) : (
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {pax.map((p, i) => (
            <PaxCard key={p.id ?? i} pax={p} />
          ))}
        </div>
      )}
    </div>
  );
}

function PaxCard({ pax }: { pax: import('@/lib/api/bookingApi').BookingPaxDetail }) {
  const detailRows: { icon: React.ReactNode; label: string; value: string }[] = [
    { icon: <Globe2 className="w-3 h-3" />, label: 'Nationality', value: pax.nationality || '—' },
    { icon: <Cake className="w-3 h-3" />, label: 'DOB', value: pax.dob ? new Date(pax.dob).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—' },
    { icon: <BookKey className="w-3 h-3" />, label: 'Passport No.', value: pax.passportNo || '—' },
    { icon: <CalendarClock className="w-3 h-3" />, label: 'Passport Exp.', value: pax.passportExpiry ? new Date(pax.passportExpiry).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—' },
    { icon: <Utensils className="w-3 h-3" />, label: 'Dietary', value: pax.dietaryRestriction || '—' },
    { icon: <BedDouble className="w-3 h-3" />, label: 'Room', value: pax.roomTypeName || 'Not assigned' },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <div className="flex items-center gap-2.5 mb-3">
        <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-[11px] font-bold shrink-0">
          {pax.label}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800 truncate">{pax.paxName || 'Unnamed traveller'}</p>
          {pax.gender && <p className="text-[10px] text-slate-400 capitalize">{pax.gender}</p>}
        </div>
      </div>
      <div className="space-y-1.5">
        {detailRows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-slate-400 shrink-0">{r.icon}{r.label}</span>
            <span className={`text-right truncate ${r.value === '—' || r.value === 'Not assigned' ? 'text-slate-300' : 'text-slate-700 font-medium'}`}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function InfoRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-xs text-slate-400 shrink-0">{label}</span>
      <span className={`text-sm text-right ${valueClass ?? 'text-slate-700'}`}>{value}</span>
    </div>
  );
}