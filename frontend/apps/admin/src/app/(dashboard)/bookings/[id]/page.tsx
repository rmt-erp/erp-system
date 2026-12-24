'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi, BookingStatus } from '@/lib/api/bookingApi';
import { inventoryApi } from '@/lib/api/vendorApi';
import { SendBookingEmailDialog } from '../components/SendBookingEmailDialog';
import { DeleteBookingDialog } from '../components/DeleteBookingDialog';
import { EditBookingNumberDialog } from '../components/EditBookingNumberDialog';
// Office Sheet / Client Sheet tabs are temporarily disabled — imports kept commented out so they can be restored.
// import { ClientItinerary } from '@/app/(dashboard)/itinerary/components/ClientItinerary';
// import { OfficeItinerary } from '@/app/(dashboard)/itinerary/components/OfficeItinerary';
import { PricingSheet } from '@/app/(dashboard)/itinerary/components/PricingSheet';
import { GuestListDownloadMenu } from '../components/GuestListDownloadMenu';
import { ConfirmBookingButton, UnlockBookingButton } from '../components/BookingFulFillmentPanels';
import { BookingTasksPanel } from '../components/BookingTasksPanel';
import { bookingTasksApi, isUnopenedTask } from '@/lib/api/bookingTasksApi';
import { BookingMemoPanel } from '../components/BookingMemoPanel';
import { EditableTravellersStat, EditableRoomsStat } from '../components/EditableStatCards';
import { BlockBookingNextSteps } from '../components/BlockBookingNextSteps';
import { BookingItineraryPanel } from '../components/BookingItineraryPanel';
import { BookingInvoicePanel } from '../components/BookingInvoicePanel';
import { useBookingLatestPricing } from '../components/useBookingLatestPricing';
import { BookingVendorInvoicesPanel } from '../components/BookingVendorInvoicePanel';
import { BookingFinancePanel } from '../components/BookingFinancePanel';
import { vendorInvoiceApi } from '@/lib/api/VendorInvoiceApi';
import { BookingLockedBanner } from '../components/BookingLockedBanner';
import { ExtraSaleBanner } from '../components/ExtraSalesBanner';
import { AmendBookingButton } from '../components/AmendBookingButton';
import { AdditionalBookingButton } from '../components/AdditionalBookingButton';
import { BookingVersionSwitcher } from '../components/BookingVersionSwitcher';
import { GenerateBudgetButton, ViewBudgetButton } from '../components/GenerateBudgetBooking';
import { BookingRevisionHistory } from '../components/BookingRevisionHistory';
import { BookingLogsPanel } from '../components/BookingEditLogs';
import { formatWhen, latestAmendment } from '@/lib/booking-revision-view';
import { isBookingLocked } from '@/lib/booking-lock';
import { hasBookingRef } from '@/lib/booking-ref';
import { getBookingReturn } from '@/lib/booking-return';
import { roomTypeCounts, unassignedPaxIds, paxArrivalFlight, paxDepartureFlight } from '@/lib/booking-pax';
import { bookingItineraryFlights } from '@/lib/booking-flight-days';
import { describeFlight, flightsOfPax, type ItineraryFlight } from '@/lib/booking-pax-flights';
import {
  ArrowLeft, ChevronRight, MapPin, Calendar, Users,
  DollarSign, FileText, Send, CreditCard, Receipt,
  CheckCircle2, Clock, Ban, Plane, Pencil,
  Globe2, Cake, BookKey, CalendarClock, Utensils, BedDouble, Mail, Lock, User, Moon, PlaneLanding, PlaneTakeoff,
} from 'lucide-react';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useCanEditBooking } from '@/hooks/use-can-edit-booking';
import { useCanWorkTicketing } from '@/hooks/use-is-ticketing';
import { useIsSales } from '@/hooks/use-is-sales';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useIsOperation, useOperationBookingAccess } from '@/hooks/use-operation-access';
import { useItineraryAccess } from '@/hooks/use-itinerary-access';
import { BookingTicketingPanel } from '../components/BookingTicketingPanel';
import { useAuthStore } from '@/store/auth.store';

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

// 'Office Sheet' and 'Client Sheet' are temporarily hidden — to restore, use the commented-out line below
// (and un-comment the matching imports, query condition and tab content in this file).
// const TABS = ['Pax Detail', 'Itinerary', 'Cost Breakdown', 'Office Sheet', 'Client Sheet', 'Invoice', 'Communication'] as const;
//
// Renamed from the original 'Overview'/'Comments' tabs: 'Pax Detail' is a
// more accurate name for what this tab has always shown (traveller/pax
// info, not a general booking overview), and 'Communication' better covers
// what's really a running discussion/notes thread with the customer and
// team, not just internal "comments". 'Itinerary' (the day-by-day plan this
// booking was made from) and 'Invoice' (costing + payment history) are new.
// 'Memo' sits right after Communication: titled, dated notes kept against the booking.
const TABS = ['Pax Detail', 'Itinerary', 'Cost Breakdown', 'Invoice', 'Communication', 'Memo'] as const;
// Version history of the booking. Visible to everyone who can open the booking, on every booking
// (it shows an empty state until the booking is first amended).
const AMENDMENTS_TAB = 'Amendments' as const;
// Amendment Logs: what every amendment changed, before → after. Visible to everyone, on every booking.
const AMENDMENT_LOGS_TAB = 'Amendment Logs' as const;
// Reservation's invoice verification — only shown to people who may record or approve vendor invoices.
const VENDOR_INVOICES_TAB = 'Vendor Invoices' as const;
// Ticketing (Airline / Flight) department — PNR, actual fare, time limit and the airline email.
const TICKETING_TAB = 'Ticketing' as const;
// What the accounting ledger holds for this booking — only for people with finance.journal.view.
const FINANCE_TAB = 'Finance' as const;
type Tab = typeof TABS[number] | typeof AMENDMENTS_TAB | typeof AMENDMENT_LOGS_TAB | typeof VENDOR_INVOICES_TAB | typeof TICKETING_TAB | typeof FINANCE_TAB;
// URL slug for every tab (used as ?tab=<slug>). Each tab header is a real link, so right-click → "Open in new tab"
// (or Ctrl/Cmd/middle-click) opens the booking straight on that tab; the same slugs are read back below.
const TAB_SLUGS: Record<Tab, string> = {
  'Pax Detail': 'pax-detail',
  'Itinerary': 'itinerary',
  'Cost Breakdown': 'cost-breakdown',
  'Invoice': 'invoice',
  'Communication': 'communication',
  'Memo': 'memo',
  [TICKETING_TAB]: 'ticketing',
  [VENDOR_INVOICES_TAB]: 'vendor-invoices',
  [FINANCE_TAB]: 'finance',
  [AMENDMENTS_TAB]: 'amendments',
  [AMENDMENT_LOGS_TAB]: 'amendment-logs',
};
// A Block booking (a room block held for an agent) has no traveller details, costing, invoices or ledger
// while it is only a block, so none of these tabs exist for it.
const BLOCK_HIDDEN_TABS: ReadonlySet<Tab> = new Set<Tab>(['Pax Detail', 'Cost Breakdown', 'Invoice', VENDOR_INVOICES_TAB, FINANCE_TAB]);
/** Heading of a booking: "Sharma Family (QT-1234)" — file name first, the QT / booking number in brackets. Falls back to whichever one exists. */
function bookingDisplayTitle(b: { bookingNumber?: string | null; bookingFileName?: string | null }): string {
  const file = (b.bookingFileName ?? '').trim();
  const number = (b.bookingNumber ?? '').trim();
  if (file && number) return `${file} (${number})`;
  return file || number || 'Block booking';
}

// Once QT Generate has run (ref number + pax details + room types saved) the Pax Detail tab AND the Cost Breakdown
// tab come back, like on a normal booking (the Cost Breakdown is priced live from the booking's days and final pax,
// so it needs no stored costing). Only the vendor-invoice / ledger tabs stay hidden.
const BLOCK_HIDDEN_TABS_AFTER_QT: ReadonlySet<Tab> = new Set<Tab>([VENDOR_INVOICES_TAB, FINANCE_TAB]);
// As soon as Sales confirms the departure date (before QT Generate) the Invoice tab appears; Pax Detail still
// waits for QT Generate.
const BLOCK_HIDDEN_TABS_AFTER_DEPARTURE: ReadonlySet<Tab> = new Set<Tab>(['Pax Detail', 'Cost Breakdown', VENDOR_INVOICES_TAB, FINANCE_TAB]);

export default function BookingDetailPage() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const router = useRouter();
  // Notifications deep-link here with ?tab=communication&task=<id> — or, for an "Assign Task" from the
  // Itinerary table, ?tab=itinerary&section=<band>&task=<id> — open that tab straight away.
  const searchParams = useSearchParams();
  const linkedTab = searchParams?.get('tab')?.toLowerCase();
  const linkedTabName: Tab | null =
    linkedTab === 'edit-logs'
      ? AMENDMENT_LOGS_TAB
      : ((Object.keys(TAB_SLUGS) as Tab[]).find((t) => TAB_SLUGS[t] === linkedTab) ?? null);
  const [activeTab, setActiveTab] = useState<Tab>(linkedTabName ?? 'Pax Detail');
  useEffect(() => {
    if (linkedTabName) setActiveTab(linkedTabName);
  }, [linkedTabName]);
  // Until the auth store has hydrated we can't tell who the user is, so the Itinerary content is held
  // back rather than flashed.
  const authHydrated = useAuthStore((s) => s._hasHydrated);
  // Subscribing to `user` re-renders once permissions load (hasPermission alone never changes identity).
  const authUser = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewFinance = !!authUser && hasPermission('finance.journal.view');
  // What this user may WORK on in the Itinerary (see useItineraryAccess): everything (admin tier), nothing
  // (Sales, view-only), only the assigned columns while a task is open (work departments). Every user may VIEW the
  // whole Itinerary — this only decides what is editable inside it, and is read here to wait until it is known.
  const itineraryAccess = useItineraryAccess(bookingId);
  const itineraryMode = itineraryAccess.mode;
  // Sales: edit their own booking until it is confirmed, then amend it. The itinerary table stays view-only for
  // them, and they get no Ticketing / Vendor Invoices sections.
  const isSales = useIsSales();
  // Super Admin / Admin may move a booking to the Trash from here (the same action as the list's trash icon).
  const isAdmin = useIsAdmin();
  // Operation Team = Sales' assistants: same restricted view as Sales (no Ticketing / Vendor Invoices sections).
  const isOperation = useIsOperation();
  const operationAccess = useOperationBookingAccess(bookingId);
  const salesLike = isSales || isOperation;
  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
    // Cost Breakdown follows the booking's pax size: coming back to this browser tab re-reads the booking, so a pax
    // change made in another tab (or by someone else) shows without a manual reload.
    refetchOnWindowFocus: activeTab === 'Cost Breakdown' ? 'always' : false,
  });

  // Unopened communications, shown as a number on the Communication tab. Same cache entry the tab itself uses.
  const { data: communicationTasks = [] } = useQuery({
    queryKey: ['booking-tasks', bookingId],
    queryFn: () => bookingTasksApi.list(bookingId),
    enabled: !!booking,
    refetchInterval: 20_000,
  });
  const unopenedCount = communicationTasks.filter(isUnopenedTask).length;
  // Pending = not yet resolved or cancelled (opened or not).
  const pendingCount = communicationTasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled').length;

  // Who may open the Edit page: the user who created the booking, Super Admin,
  // Admin or Sales Admin. Once the booking is confirmed it is locked — they can
  // still open Edit, but every field there is read-only.
  const canEditBooking = useCanEditBooking(booking);
  // Additional booking is open to the user who created the booking, anyone assigned to it (named on an open task, or in a
  // department an open task is routed to) and Super Admin / Admin / Sales Admin — whatever the booking's status or type.
  // The API answers it (GET …/revisions/additional-access), the same rule the additional booking endpoint enforces.
  const { data: additionalAccess } = useQuery({
    queryKey: ['booking-additional-access', bookingId],
    queryFn: () => bookingApi.getAdditionalAccess(bookingId),
    enabled: !!booking,
    staleTime: 60_000,
    retry: false,
  });
  const canAddAdditional = canEditBooking || !!additionalAccess?.canAdd;
  // Block bookings (room blocks) hide Pax Detail, Cost Breakdown, Invoice, Vendor Invoices and Finance until the
  // departure is confirmed (Invoice then appears).
  const isBlock = booking?.bookingType === 'block';
  // QT Generate done: the block booking has its ref number (and the pax details + room types saved with it).
  // (Its step also reads "QT generated" — the same thing even when the ref number has not come back yet.)
  const blockQtDone = isBlock && (hasBookingRef(booking) || ['qt_generated', 'handed_over'].includes(booking?.blockStage ?? ''));
  // Departure date confirmed (Confirm departure pressed, or QT already generated).
  const blockDepartureConfirmed =
    isBlock && (['departure_confirmed', 'qt_generated', 'handed_over'].includes(booking?.blockStage ?? '') || blockQtDone);
  const blockHiddenTabs = blockQtDone
    ? BLOCK_HIDDEN_TABS_AFTER_QT
    : blockDepartureConfirmed
      ? BLOCK_HIDDEN_TABS_AFTER_DEPARTURE
      : BLOCK_HIDDEN_TABS;
  // Reservation works the tasks Sales sends it — sending the itinerary PDF to the customer is a Sales job.
  // Ticketing staff (and Admins) get a Ticketing tab on every booking — never Sales.
  const canWorkTicketing = useCanWorkTicketing() && !salesLike;
  const locked = isBookingLocked(booking);
  // Deep links (?tab=itinerary&section=…&task=…) from notifications / dashboards open the Itinerary for everyone —
  // every user can view the whole table; only the columns they were assigned (or their own department's) are editable.
  // A ?tab=ticketing link opened by someone outside Ticketing / Admin (or by Sales) falls back to the first tab.
  const baseTab: Tab =
    activeTab === TICKETING_TAB && authHydrated && !canWorkTicketing
      ? 'Pax Detail'
      // Same for ?tab=vendor-invoices for Sales.
      : activeTab === VENDOR_INVOICES_TAB && salesLike
        ? 'Pax Detail'
        // ?tab=finance without finance.journal.view.
        : activeTab === FINANCE_TAB && authHydrated && !canViewFinance
          ? 'Pax Detail'
          : activeTab;
  // A block booking has no Pax Detail tab (the default landing tab, and the fallback above), so it lands on
  // the Itinerary instead.
  const currentTab: Tab = isBlock && blockHiddenTabs.has(baseTab)
    ? 'Itinerary'
    : baseTab;

  // Version history of a locked booking that has been amended (empty otherwise).
  // The booking itself always holds the LATEST version, so every tab below keeps
  // showing the latest data; older versions open on their own page.
  // The Vendor Invoices tab exists only for people with invoices.record / invoices.approve (and Admins):
  // the endpoint answers 403 for everyone else, so the tab simply doesn't appear for them.
  const { data: vendorInvoices } = useQuery({
    queryKey: ['booking-vendor-invoices', bookingId],
    queryFn: () => vendorInvoiceApi.list(bookingId),
    // Sales never sees Vendor Invoices, so there is no point asking.
    // Block bookings have no vendor invoices either.
    enabled: !!booking && !salesLike && !isBlock,
    retry: false,
  });
  const showVendorInvoices = !salesLike && !isBlock && !!vendorInvoices?.access.canView;

  const { data: revisions = [] } = useQuery({
    queryKey: ['booking-revisions', bookingId],
    queryFn: () => bookingApi.listRevisions(bookingId),
    enabled: !!booking,
  });

  // Cost Breakdown shows the booking's LATEST pricing sheet — built exactly like the
  // "Updated Pricing Sheet" on the Edit page (the booking's own saved days + its
  // current itineraries' pricing flags, priced for this booking's pax). The Invoice
  // tab reads the same hook, so the sheet, Package Invoice and Breakdown always agree.
  // (The commented-out Office Sheet / Client Sheet tabs below used a `liveItinerary`
  // query on booking.itineraryId — restore that query if those tabs are brought back.)
  const latestPricing = useBookingLatestPricing(booking, activeTab === 'Cost Breakdown');

  // The USD conversion rate is also needed outside the Cost Breakdown tab, to convert
  // the Balance Due stat card into USD for bookings costed in NPR — so this
  // one is fetched unconditionally rather than gated to that tab.
  const { data: nprPerUsd = 135 } = useQuery({
    queryKey: ['usd-rate-for-booking-pricing'],
    queryFn: () => inventoryApi.getUSDRate().then((r) => r ?? 135).catch(() => 135),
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

  const lastAmendment = latestAmendment(revisions);
  const visibleTabs: Tab[] = [
    // The Itinerary tab is visible to every user (view-only outside the columns they work on).
    ...TABS.filter((t) => !(isBlock && blockHiddenTabs.has(t))),
    ...(canWorkTicketing ? [TICKETING_TAB] : []),
    ...(showVendorInvoices ? [VENDOR_INVOICES_TAB] : []),
    ...(canViewFinance && !isBlock ? [FINANCE_TAB] : []),
    AMENDMENTS_TAB,
    AMENDMENT_LOGS_TAB,
  ];

  const sc = STATUS_CONFIG[booking.status];
  const paidPct = booking.totalAmount > 0
    ? Math.min(100, Math.round((booking.paidAmount / booking.totalAmount) * 100))
    : 0;

  return (
    <Can
      permission="bookings.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="view this booking" />
        </div>
      }
    >
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            {/* Back goes to the page the user came from (All Bookings with its view / itinerary, a dashboard …); /bookings is the fallback. */}
            <Link
              href="/bookings"
              onClick={(e) => {
                const back = getBookingReturn();
                if (back) {
                  e.preventDefault();
                  router.push(back);
                }
              }}
            >
              <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Bookings</span>
              </button>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            <span className="text-sm font-bold text-slate-800 truncate">{bookingDisplayTitle(booking)}</span>
            <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ml-1 ${sc.className}`}>
              {sc.icon}{sc.label}
            </span>
            {isBlock && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                <BedDouble className="w-3 h-3" />
                Block Booking
              </span>
            )}
            {locked && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Additional booking: no status / type conditions — shown on every booking (draft, tentative, confirmed, cancelled,
                block or not). Only WHO matters: the creator, Super Admin and users assigned to the booking (canAddAdditional;
                the API applies the same rule). */}
            {canAddAdditional && <AdditionalBookingButton booking={booking} />}
            {canEditBooking && locked && <AmendBookingButton booking={booking} />}
            {/* A locked booking is changed through an amendment, so the Edit button is hidden for it.
                Until the booking is confirmed, whoever created it (Sales included) can edit it. */}
            {canEditBooking && !locked && (
              <Link href={`/bookings/${booking.id}/edit`}>
                <button
                  className="flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
              </Link>
            )}
            {/* A block booking is first confirmed through its own steps (Block booking — next steps). Once its QT exists,
                it is only draft / tentative again after an unlock, so this button confirms it again. */}
            {(!isBlock || blockQtDone) && <ConfirmBookingButton booking={booking} />}
            {/* Super Admin only, on a confirmed booking. */}
            <UnlockBookingButton booking={booking} />
            {/* Move to Trash (soft delete, restorable) — Super Admin / Admin only; the dialog also checks bookings.delete. */}
            {isAdmin && (
              <DeleteBookingDialog
                bookingId={booking.id}
                bookingNumber={booking.bookingNumber}
                variant="button"
                locked={locked}
                onDeleted={() => router.push('/bookings')}
              />
            )}
            {/* Rooming List / Guest Activity List Excel files, built from the pax details (hidden until pax exist). */}
            <GuestListDownloadMenu booking={booking} />
            {/* PDF page (same editor as the itinerary's PDF page, fed from this booking). Everyone who can open the booking
                sees this button: the page itself is view / download only unless the user holds bookings.edit (and, for an
                Operation member, an open Operation task), and a confirmed booking is always view / download only. */}
            {(
              <Link href={`/bookings/${booking.id}/pdf`}>
                <button
                  className="flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF
                </button>
              </Link>
            )}
          </div>
        </div>
      </div>

      <BookingLockedBanner booking={booking} />

      {/* Only on the page of an extra sale (its number is the EX number): company, date, price, review, link to its QT booking. */}
      <ExtraSaleBanner bookingId={booking.id} />

      {/* Operation Team: say whether this booking is theirs to work right now. */}
      {operationAccess.isOperation && !operationAccess.loading && (
        <div className={`px-6 py-2.5 border-b text-sm ${operationAccess.canWork ? 'bg-indigo-50 border-indigo-200 text-indigo-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
          <div className="max-w-7xl mx-auto">
            {operationAccess.canWork
              ? 'Sales handed you this booking. Add the trip start date and pax details, prepare the itinerary PDF, use Amend once it is confirmed, and send the requests to Reservation, Transport, Ticketing and Permit with Assign Task on the Itinerary tab.'
              : 'You have no open Operation Team task on this booking, so it is view-only until Sales assigns it to you.'}
          </div>
        </div>
      )}

      {/* Hero strip */}
      <div className="bg-white border-b border-slate-100 px-6 py-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>{booking.itineraryTitle}{booking.destination ? ` · ${booking.destination}` : ''}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900">{bookingDisplayTitle(booking)}</h1>
                {/* Super Admin only — renders nothing for anyone else (or while the booking has no number yet). */}
                <EditBookingNumberDialog bookingId={booking.id} bookingNumber={booking.bookingNumber} />
                <BookingVersionSwitcher bookingId={booking.id} revisions={revisions} />
                {/* Preliminary / Final budget — a block booking has no costing to budget from until its QT is generated;
                    after QT Generate it has its Cost Breakdown and gets the button like any other booking. */}
                {(!isBlock || blockQtDone) && <GenerateBudgetButton booking={booking} />}
                {(!isBlock || blockQtDone) && <ViewBudgetButton booking={booking} />}
              </div>
              <p className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                <User className="w-3.5 h-3.5 text-slate-400" />
                Created by <span className="font-medium text-slate-700">{booking.createdByName || '—'}</span>
              </p>
              {lastAmendment && (
                <p className="text-xs text-slate-500 mt-1">
                  Last amended <span className="font-medium text-slate-700">{formatWhen(lastAmendment.createdAt)}</span>
                  {lastAmendment.createdByName ? ` by ${lastAmendment.createdByName}` : ''}
                </p>
              )}
            </div>
            {/* Payment bar — a block booking has no costing, so nothing to pay */}
            {!isBlock && (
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
            )}
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="bg-white border-b border-slate-100 px-6 py-4">
        <div className={`max-w-7xl mx-auto grid grid-cols-2 gap-3 ${!isBlock && (booking.paxDetails ?? []).length > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
          {/* Travellers: the creator, assigned people / departments and admins can change it from here. */}
          <EditableTravellersStat booking={booking} locked={locked} />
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
          {isBlock ? (
            <EditableRoomsStat booking={booking} locked={locked} />
          ) : (
          <StatCard
            icon={<DollarSign className="w-4 h-4 text-slate-400" />}
            label="Balance Due"
            // Always shown in USD regardless of the booking's own currency —
            // NPR-costed bookings are converted using the live USD rate so
            // this card never displays a raw NPR figure.
            value={`USD ${(booking.currency === 'USD'
              ? Number(booking.balanceAmount)
              : Number(booking.balanceAmount) / nprPerUsd
            ).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
            valueClass={booking.balanceAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}
          />
          )}
          {/* Rooms the travellers were put in (Edit / Amend → Room sharing). Block bookings show it under Rooms Blocked. */}
          {!isBlock && (booking.paxDetails ?? []).length > 0 && (
            <RoomsAssignedStat booking={booking} />
          )}
        </div>
      </div>

      {/* Block booking — assign tasks → Excel sheets → confirm / cancel the departure */}
      {isBlock && (
        <div className="max-w-7xl mx-auto px-6 pt-5">
          <BlockBookingNextSteps booking={booking} />
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white border-b border-slate-200 px-6">
        <div className="max-w-7xl mx-auto flex gap-0">
          {visibleTabs.map((t) => (
            <Link
              key={t}
              href={`/bookings/${bookingId}?tab=${TAB_SLUGS[t]}`}
              scroll={false}
              onClick={(e) => {
                // Ctrl/Cmd/Shift/Alt/middle-click: let the browser open it in a new tab / window.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                // Plain left click: keep the instant in-page tab switch (no navigation / reload).
                e.preventDefault();
                setActiveTab(t);
              }}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                currentTab === t
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              {t}
              {t === 'Communication' && unopenedCount > 0 && (
                <span
                  title={`${unopenedCount} unopened`}
                  className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white"
                >
                  {unopenedCount > 99 ? '99+' : unopenedCount}
                </span>
              )}
              {/* Nothing unopened, but tasks are still pending. */}
              {t === 'Communication' && unopenedCount === 0 && pendingCount > 0 && (
                <span
                  title={`${pendingCount} pending`}
                  className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white"
                >
                  {pendingCount > 99 ? '99+' : pendingCount}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        {currentTab === 'Pax Detail' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Travellers — every pax captured at booking creation (for a block booking: at QT Generate) */}
            <div className="md:col-span-2">
              <PaxDetailsPanel booking={booking} />
            </div>

            {/* Rooms and who is in them — block bookings get their room types at QT Generate; every other
                booking with travellers shows its room sharing here too, so it follows Edit / Amend. */}
            {(isBlock || (booking.paxDetails ?? []).length > 0) && (
              <div className="md:col-span-2">
                <RoomsPanel booking={booking} />
              </div>
            )}

            {/* PDF Status — shown to everyone who can open the booking (hidden only for a block booking, which is held for an agent) */}
            {!isBlock && (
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
            )}

            {/* Notes */}
            {booking.notes && (
              <Panel title="Notes" icon={<FileText className="w-4 h-4" />}>
                <p className="text-sm text-slate-600 whitespace-pre-wrap">{booking.notes}</p>
              </Panel>
            )}
          </div>
        )}

        {currentTab === 'Itinerary' && authHydrated && itineraryMode === 'loading' && (
          <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
            <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-slate-400">Loading itinerary…</p>
          </div>
        )}

        {currentTab === 'Itinerary' && authHydrated && itineraryMode !== 'loading' && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Itinerary</h1>
            <p className="text-slate-500 text-sm mb-6">
              {booking.packages?.length > 1
                ? `The ${booking.packages.length} itinerary packages this booking was made from, day by day.`
                : 'The day-by-day plan this booking was made from.'}
            </p>
            <BookingItineraryPanel booking={booking} />
          </div>
        )}

        {currentTab === 'Cost Breakdown' && (
          latestPricing.isLoading || !latestPricing.ready ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center">
              <div className="w-6 h-6 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate-400">Loading pricing sheet…</p>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Pricing Sheet</h1>
              <p className="text-slate-500 text-sm mb-6">Latest pricing sheet for this booking's {latestPricing.paxSize} pax — the same sheet as the Updated Pricing Sheet on the Edit page.</p>
              {latestPricing.hasDays && latestPricing.itinerary ? (
                <PricingSheet
                  itinerary={latestPricing.itinerary}
                  nprPerUsd={latestPricing.nprPerUsd}
                  agentNames={latestPricing.agentNames}
                  readOnly
                  forcePax={latestPricing.paxSize}
                  onlyForcePaxColumn
                />
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 py-12 text-center text-sm text-slate-400">
                  There are no days on this booking, so there is nothing to price yet.
                </div>
              )}
            </div>
          )
        )}

        {/* Office Sheet & Client Sheet tabs — temporarily disabled (kept for easy restore).
            To bring them back: add 'Office Sheet' / 'Client Sheet' to TABS, un-comment the
            OfficeItinerary / ClientItinerary imports and the query `enabled` condition above,
            and un-comment this block.

        {currentTab === 'Office Sheet' && (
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

        {currentTab === 'Client Sheet' && (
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
        */}

        {currentTab === 'Invoice' && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Invoice</h1>
            <p className="text-slate-500 text-sm mb-6">The booking's latest pricing sheet as a package invoice or item breakdown, and its payment history.</p>
            <BookingInvoicePanel booking={booking} />
          </div>
        )}

        {currentTab === TICKETING_TAB && canWorkTicketing && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Ticketing</h1>
            <p className="text-slate-500 text-sm mb-6">
              Record the PNR, the actual ticketing fare and the ticketing time limit for each flight, then email the airline for STOL and International sectors. A reminder goes out 5 days before each time limit.
            </p>
            <BookingTicketingPanel bookingId={booking.id} bookingNumber={booking.bookingNumber} />
          </div>
        )}

        {currentTab === FINANCE_TAB && canViewFinance && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Finance</h1>
            <p className="text-slate-500 text-sm mb-6">
              What the accounting ledger holds for this booking — payments received, vendor costs and what is still owed.
            </p>
            <BookingFinancePanel bookingId={booking.id} />
          </div>
        )}

        {currentTab === VENDOR_INVOICES_TAB && showVendorInvoices && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Vendor Invoices</h1>
            <p className="text-slate-500 text-sm mb-6">
              The Reservation Officer records each vendor&apos;s invoice; the Reservation Manager approves it. Once approved, that vendor&apos;s services on this booking are blocked and any change goes to the Admin.
            </p>
            <BookingVendorInvoicesPanel bookingId={booking.id} bookingCurrency={booking.currency} />
          </div>
        )}

        {currentTab === AMENDMENTS_TAB && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Amendments</h1>
            <p className="text-slate-500 text-sm mb-6">Every version of this booking: who changed what, and when. This page always shows the latest version.</p>
            <BookingRevisionHistory bookingId={booking.id} revisions={revisions} />
          </div>
        )}

        {currentTab === AMENDMENT_LOGS_TAB && (
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Amendment Logs</h1>
            <p className="text-slate-500 text-sm mb-6">Every amendment and every edit of this booking, latest first: what was changed — itinerary, pax details, travel dates, pricing or booking details — what it was before and what it is now.</p>
            <BookingLogsPanel bookingId={booking.id} initialView={linkedTab === 'edit-logs' ? 'edits' : 'amendments'} />
          </div>
        )}

        {currentTab === 'Communication' && (
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold text-slate-900 mb-1.5">
              Communication
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {pendingCount} pending
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${unopenedCount > 0 ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}
              >
                {unopenedCount} unopened
              </span>
            </h1>
            <p className="text-slate-500 text-sm mb-6">Route tasks to departments and assign teammates — everyone on a task can reply in its thread until it's marked resolved.</p>
            <BookingTasksPanel bookingId={booking.id} />
          </div>
        )}

        {currentTab === 'Memo' && <BookingMemoPanel bookingId={booking.id} />}
      </div>
    </div>
    </Can>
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
  // The itinerary's airline items — each traveller card shows the ones that traveller was assigned to.
  const itineraryFlights = useMemo(() => bookingItineraryFlights(booking), [booking]);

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
            <PaxCard key={p.id ?? i} pax={p} itineraryFlights={itineraryFlights} />
          ))}
        </div>
      )}
    </div>
  );
}

/** "Rooms" stat card for a normal booking: how many rooms the travellers are in, and of which type. */
function RoomsAssignedStat({ booking }: { booking: import('@/lib/api/bookingApi').Booking }) {
  const rooms = booking.roomAssignments ?? [];
  const counts = roomTypeCounts(rooms);
  const text =
    rooms.length === 0
      ? 'None assigned'
      : counts.length > 0
        ? counts.map((c) => `${c.count} ${c.name}`).join(' · ')
        : `${rooms.length} room${rooms.length === 1 ? '' : 's'}`;
  return (
    <StatCard
      icon={<BedDouble className="w-4 h-4 text-slate-400" />}
      label={`Rooms${rooms.length > 0 ? ` (${rooms.length})` : ''}`}
      value={text}
      valueClass={rooms.length === 0 ? 'text-slate-400' : undefined}
    />
  );
}

function RoomsPanel({ booking }: { booking: import('@/lib/api/bookingApi').Booking }) {
  const rooms = booking.roomAssignments ?? [];
  const pax = booking.paxDetails ?? [];
  const notInRoom = rooms.length > 0 ? unassignedPaxIds(pax, rooms) : [];
  const nameOf = (id: string) => {
    const p = pax.find((x) => x.id === id);
    return p ? (p.paxName?.trim() || `Pax ${p.label}`) : 'Unknown pax';
  };
  // "2 × Twin, 1 × Single" — biggest group first.
  const counts = new Map<string, number>();
  for (const r of rooms) {
    const n = r.roomTypeName?.trim() || 'Room type not set';
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const summary = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, c]) => `${c} × ${n}`).join(', ');

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
        <div className="flex items-center gap-2">
          <BedDouble className="w-4 h-4" />
          <span className="text-xs font-semibold uppercase tracking-wide">Rooms</span>
        </div>
        <span className="text-[11px] text-slate-400">
          {rooms.length > 0 ? `${rooms.length} room${rooms.length === 1 ? '' : 's'}${summary ? ` · ${summary}` : ''}` : 'None assigned'}
        </span>
      </div>

      {rooms.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <BedDouble className="w-8 h-8 text-slate-200 mx-auto mb-2" />
          <p className="text-sm text-slate-400">
            {booking.bookingType !== 'block'
              ? 'No rooms have been assigned to the travellers yet. Use Edit (or Amend on a confirmed booking) → Room sharing.'
              : hasBookingRef(booking)
                ? 'No room types were saved for this booking.'
                : 'Room types are added when Sales presses QT Generate.'}
          </p>
        </div>
      ) : (
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {rooms.map((r, i) => (
            <div key={r.id ?? i} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-sm font-semibold text-slate-800">Room {i + 1}</span>
                <span className={`text-[11px] font-medium ${r.roomTypeName ? 'text-slate-600' : 'text-slate-300'}`}>
                  {r.roomTypeName || 'Room type not set'}
                </span>
              </div>
              <ul className="space-y-1">
                {(r.paxIds ?? []).map((id) => (
                  <li key={id} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <User className="w-3 h-3 text-slate-300 shrink-0" />
                    <span className="truncate">{nameOf(id)}</span>
                  </li>
                ))}
                {(r.paxIds ?? []).length === 0 && <li className="text-[11px] text-slate-300">Nobody in this room</li>}
              </ul>
            </div>
          ))}
          {notInRoom.length > 0 && (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3.5 sm:col-span-2 xl:col-span-3">
              <p className="text-[11px] font-semibold text-amber-800 mb-1">Not in a room yet ({notInRoom.length})</p>
              <p className="text-[11px] text-amber-700">{notInRoom.map((id) => nameOf(id)).join(', ')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** yyyy-MM-dd → "27 Nov 2026" without the UTC→local day shift `new Date('yyyy-MM-dd')` can cause. */
function formatPaxFlightDate(iso?: string | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "Room 2 · Twin" for a pax's pre / post night stay. */
function nightStayText(n: import('@/lib/api/bookingApi').BookingNightStay): string {
  return [n.roomNo ? `Room ${n.roomNo}` : null, n.roomTypeName || null].filter(Boolean).join(' · ') || 'Staying';
}

function PaxCard({ pax, itineraryFlights = [] }: { pax: import('@/lib/api/bookingApi').BookingPaxDetail; itineraryFlights?: ItineraryFlight[] }) {
  type DetailRow = { icon: React.ReactNode; label: string; value: string };

  // Personal details, shown first.
  const personalRows: DetailRow[] = [
    { icon: <Mail className="w-3 h-3" />, label: 'Email', value: pax.email || '—' },
    { icon: <Globe2 className="w-3 h-3" />, label: 'Nationality', value: pax.nationality || '—' },
    { icon: <Cake className="w-3 h-3" />, label: 'DOB', value: pax.dob ? new Date(pax.dob).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—' },
    { icon: <BookKey className="w-3 h-3" />, label: 'Passport No.', value: pax.passportNo || '—' },
    { icon: <CalendarClock className="w-3 h-3" />, label: 'Passport Exp.', value: pax.passportExpiry ? new Date(pax.passportExpiry).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—' },
    { icon: <Utensils className="w-3 h-3" />, label: 'Dietary', value: pax.dietaryRestriction || '—' },
  ];

  // A pax has two flights: the one they arrive on and the one they leave on, each with its own date, time and number.
  const arrival = paxArrivalFlight(pax);
  const departure = paxDepartureFlight(pax);
  const flightBlocks: { key: string; title: string; icon: React.ReactNode; rows: DetailRow[] }[] = [
    {
      key: 'arrival',
      title: 'Arrival flight',
      icon: <PlaneLanding className="w-3 h-3" />,
      rows: [
        { icon: <Plane className="w-3 h-3" />, label: 'Date', value: formatPaxFlightDate(arrival.date) },
        { icon: <Clock className="w-3 h-3" />, label: 'Time', value: arrival.time || '—' },
        { icon: <Plane className="w-3 h-3" />, label: 'Flight No.', value: arrival.number || '—' },
      ],
    },
    {
      key: 'departure',
      title: 'Departure flight',
      icon: <PlaneTakeoff className="w-3 h-3" />,
      rows: [
        { icon: <Plane className="w-3 h-3" />, label: 'Date', value: formatPaxFlightDate(departure.date) },
        { icon: <Clock className="w-3 h-3" />, label: 'Time', value: departure.time || '—' },
        { icon: <Plane className="w-3 h-3" />, label: 'Flight No.', value: departure.number || '—' },
      ],
    },
  ];

  const stayRows: DetailRow[] = [
    { icon: <BedDouble className="w-3 h-3" />, label: 'Room', value: pax.roomTypeName || 'Not assigned' },
    // Pre / post night rooms — only for pax that stay those nights (set by Additional booking or at QT Generate).
    ...(pax.preNight?.stay ? [{ icon: <Moon className="w-3 h-3" />, label: 'Pre-night', value: nightStayText(pax.preNight) }] : []),
    ...(pax.postNight?.stay ? [{ icon: <Moon className="w-3 h-3" />, label: 'Post-night', value: nightStayText(pax.postNight) }] : []),
  ];

  const renderRow = (r: DetailRow) => (
    <div key={r.label} className="flex items-center justify-between gap-2 text-[11px]">
      <span className="flex items-center gap-1.5 text-slate-400 shrink-0">{r.icon}{r.label}</span>
      <span className={`text-right truncate ${r.value === '—' || r.value === 'Not assigned' ? 'text-slate-300' : 'text-slate-700 font-medium'}`}>
        {r.value}
      </span>
    </div>
  );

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
        {personalRows.map(renderRow)}
        {flightBlocks.map((b) => (
          <div key={b.key} className="mt-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-1.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">{b.icon}{b.title}</p>
            {b.rows.map(renderRow)}
          </div>
        ))}
        {itineraryFlights.length > 0 && (() => {
          // Only shown when the itinerary has flights at all, so a booking without any looks exactly as before.
          const mine = flightsOfPax(pax, itineraryFlights);
          return (
            <div className="mt-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-1.5">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">
                <Plane className="w-3 h-3" />Itinerary flights{mine.length > 0 ? ` (${mine.length})` : ''}
              </p>
              {mine.length === 0 ? (
                <p className="text-[11px] text-slate-300">Not assigned to any flight</p>
              ) : (
                <ul className="space-y-1">
                  {mine.map((f) => (
                    <li key={f.key} className="text-[11px] text-slate-700">
                      <span className="font-semibold">Day {f.dayNumber}</span>
                      <span className="text-slate-500"> · {describeFlight(f)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })()}
        <div className="pt-1 space-y-1.5">{stayRows.map(renderRow)}</div>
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