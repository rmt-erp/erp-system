'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useIsReservation } from '@/hooks/use-is-reservation';
import { useIsSales } from '@/hooks/use-is-sales';
import { useIsOperation } from '@/hooks/use-operation-access';
import { usePermission } from '@/hooks/use-permission';
import { useAuthStore } from '@/store/auth.store';
import { sectionForDepartment } from '@/lib/task-sections';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { bookingApi, BlockItinerarySummary } from '@/lib/api/bookingApi';
import {
  Plus, LayoutList, CheckCircle2, BedDouble, ChevronRight, ArrowLeft, MapPin, Calendar, Loader2, FileSpreadsheet, Trash2,
} from 'lucide-react';
import { BookingsListSection } from './components/BookingsListSection';
import { ExportBookingsExcelDialog } from './components/ExportBookingsExceDialog';
import { AssignBlockItineraryTaskMenu } from './components/AssignBlockItineraryTaskMenu';

// The list itself (filters, table, pagination, quick view) lives in
// ./components/BookingsListSection so the Department Dashboard shows the very same table.
//
// Opening All Bookings first asks which bookings to look at:
//   All              → the full table, exactly as before
//   Confirm Booking  → normal (standard) bookings only
//   Block Booking    → first the itineraries the block bookings use; clicking one lists
//                      the block bookings that belong to it. Each itinerary card also has "Assign Task":
//                      the department's task goes to that itinerary's block bookings (the booking detail
//                      page of a block booking has no assign step — it starts with confirm / cancel).
// The choice lives in the URL (?view=…&itinerary=…) so Back from a booking returns to it.

type View = 'all' | 'confirm' | 'block';

const VIEW_META: Record<View, { label: string; blurb: string; icon: typeof LayoutList }> = {
  all: { label: 'All Bookings', blurb: 'Every confirm and block booking in one table', icon: LayoutList },
  confirm: { label: 'Confirm Booking', blurb: 'Regular bookings with pax details, costing and invoices', icon: CheckCircle2 },
  block: { label: 'Block Booking', blurb: 'Room blocks held for agents, grouped by itinerary', icon: BedDouble },
};
const VIEW_ORDER: View[] = ['all', 'confirm', 'block'];

const parseView = (v: string | null): View | null => (v === 'all' || v === 'confirm' || v === 'block' ? v : null);

const fmtDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Number of bookings in each view, for the chooser cards. */
function useViewCounts() {
  return useQuery({
    queryKey: ['bookings', 'view-counts'],
    queryFn: async () => {
      const [all, confirm, block] = await Promise.all([
        bookingApi.list({ limit: 1 }),
        bookingApi.list({ limit: 1, bookingType: 'standard' }),
        bookingApi.list({ limit: 1, bookingType: 'block' }),
      ]);
      return { all: all.meta.total, confirm: confirm.meta.total, block: block.meta.total } as Record<View, number>;
    },
    staleTime: 30_000,
  });
}

function ViewChooser({ onPick }: { onPick: (v: View) => void }) {
  const { data: counts, isLoading } = useViewCounts();
  return (
    <div className="max-w-3xl mx-auto py-8">
      <h2 className="text-lg font-bold text-slate-900">Which bookings do you want to see?</h2>
      <p className="text-sm text-slate-500 mt-1">Pick one to continue — you can switch at any time.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
        {VIEW_ORDER.map((v) => {
          const m = VIEW_META[v];
          const Icon = m.icon;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onPick(v)}
              className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-slate-400 hover:shadow transition-all group"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-900 group-hover:text-white transition-colors">
                <Icon className="w-5 h-5" />
              </div>
              <div className="mt-4 text-sm font-bold text-slate-900">{m.label}</div>
              <div className="text-xs text-slate-500 mt-1 min-h-[32px]">{m.blurb}</div>
              <div className="mt-3 text-xs font-semibold text-slate-400">
                {isLoading ? '…' : `${counts?.[v] ?? 0} booking${(counts?.[v] ?? 0) === 1 ? '' : 's'}`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Step 1 of the Block Booking view: the itineraries block bookings are built on. */
function BlockItineraryList({
  onOpen,
  canAssign = false,
}: {
  onOpen: (it: BlockItinerarySummary) => void;
  /** Show "Assign Task" on each itinerary card (Sales / admins — never the department that receives the task). */
  canAssign?: boolean;
}) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['bookings', 'block-itineraries'],
    queryFn: () => bookingApi.listBlockItineraries(),
  });

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }
  if (isError) {
    return <div className="py-16 text-center text-sm text-rose-500">Could not load block booking itineraries.</div>;
  }
  if (!data?.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 py-20 text-center">
        <BedDouble className="w-10 h-10 text-slate-200 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-500">No block bookings yet</p>
        <p className="text-xs text-slate-400 mt-1">Block bookings you create will be grouped here by itinerary.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="text-xs text-slate-400 mb-3">
        {data.length} itinerar{data.length === 1 ? 'y' : 'ies'} in use — open one to see its block bookings
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.map((it) => (
          <div
            key={it.itineraryId}
            className="flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-slate-400 hover:shadow transition-all"
          >
            <button
              type="button"
              onClick={() => onOpen(it)}
              className={`group flex-1 text-left p-5 rounded-t-2xl ${canAssign ? '' : 'rounded-b-2xl'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate" title={it.title}>{it.title}</div>
                  {it.destination && (
                    <div className="flex items-center gap-1 text-xs text-slate-500 mt-1">
                      <MapPin className="w-3 h-3 text-slate-300 shrink-0" />
                      <span className="truncate">{it.destination}</span>
                    </div>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-700 shrink-0 mt-0.5" />
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  {it.bookingCount} block booking{it.bookingCount === 1 ? '' : 's'}
                </span>
                <span className="flex items-center gap-1">
                  <BedDouble className="w-3 h-3 text-slate-300" />
                  {it.singleRooms} single · {it.doubleTwinRooms} double/twin
                </span>
              </div>
              {it.nextDeparture && (
                <div className="flex items-center gap-1 text-[11px] text-slate-400 mt-2">
                  <Calendar className="w-3 h-3" /> Next arrival {fmtDate(it.nextDeparture)}
                </div>
              )}
            </button>
            {canAssign && (
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-2.5">
                <span className="text-[11px] text-slate-400">Task for a department</span>
                <AssignBlockItineraryTaskMenu itineraryId={it.itineraryId} itineraryTitle={it.title} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function BookingsPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [total, setTotal] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  // Creating bookings is exclusively a Sales task — Reservation works the tasks Sales sends it.
  const isReservation = useIsReservation();
  // The Operation Team completes bookings Sales hands them — it never creates one (the API refuses it too).
  const isOperation = useIsOperation();
  // Sales don't export bookings — they hand work to Reservation / Transport / Permit / Ticketing with
  // "Assign Task" instead; those departments use Export to Excel to email their suppliers.
  // (Super Admin / Admin / Sales Admin are never treated as restricted Sales, so they keep Export.)
  const isSales = useIsSales();
  // Handing a block booking's work to a department: whoever may edit bookings, except the departments that
  // RECEIVE the tasks (Reservation, Ticketing, Transport, Permit …) — same rule the old block "next steps" card used.
  const canEditBookings = usePermission('bookings.edit');
  const userDepartment = useAuthStore((s) => s.user?.department);
  // The Operation Team hands work on from the booking itself (it only ever holds the bookings Sales gave it).
  const canAssignBlockTasks = canEditBookings && !sectionForDepartment(userDepartment) && !isOperation;

  const view = parseView(params.get('view'));
  const itineraryId = params.get('itinerary');
  // Title of the itinerary being viewed — read from the same (cached) list the cards come from,
  // so it is also right after a page reload.
  const { data: blockItineraries } = useQuery({
    queryKey: ['bookings', 'block-itineraries'],
    queryFn: () => bookingApi.listBlockItineraries(),
    enabled: view === 'block' && !!itineraryId,
  });
  const itineraryTitle = blockItineraries?.find((i) => i.itineraryId === itineraryId)?.title ?? null;

  const go = (next: View | null, itinerary?: string | null) => {
    setTotal(null);
    if (!next) return router.push('/bookings');
    const q = new URLSearchParams({ view: next });
    if (next === 'block' && itinerary) q.set('itinerary', itinerary);
    router.push(`/bookings?${q.toString()}`);
  };

  // Block bookings in the selected itinerary: filter by it. Confirm = standard only. All = no filter.
  const listType = view === 'confirm' ? 'standard' : view === 'block' ? 'block' : undefined;
  const showBlockItineraries = view === 'block' && !itineraryId;

  return (
    <Can
      permission="bookings.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="view bookings" />
        </div>
      }
    >
      <div className="min-h-screen bg-slate-50">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-6 py-5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Bookings</h1>
              {view && !showBlockItineraries && total !== null && (
                <p className="text-xs text-slate-400 mt-0.5">
                  {total} {view === 'all' ? 'total bookings' : view === 'confirm' ? 'confirm bookings' : 'block bookings'}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {/* Deleted bookings live in the Trash until they are restored or permanently deleted. */}
              <Can permission="bookings.delete">
                <Link href="/bookings/trash">
                  <Button variant="outline" className="gap-1.5">
                    <Trash2 className="w-4 h-4 text-slate-500" />
                    Trash
                  </Button>
                </Link>
              </Can>
              {view && !isSales && (
                <Button variant="outline" className="gap-1.5" onClick={() => setExportOpen(true)}>
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  Export to Excel
                </Button>
              )}
              {!isReservation && !isOperation && (
                <Can permission="bookings.create">
                  <Link href="/bookings/new">
                    <Button className="bg-slate-900 hover:bg-slate-700 text-white gap-1.5">
                      <Plus className="w-4 h-4" />
                      New Booking
                    </Button>
                  </Link>
                </Can>
              )}
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 py-6">
          {!view ? (
            <ViewChooser onPick={(v) => go(v)} />
          ) : (
            <div className="space-y-5">
              {/* View switcher */}
              <div className="flex flex-wrap items-center gap-1.5">
                {VIEW_ORDER.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => go(v)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      view === v
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {VIEW_META[v].label}
                  </button>
                ))}
              </div>

              {view === 'block' && (
                <div className="flex items-center gap-2 text-sm">
                  {itineraryId ? (
                    <>
                      <button
                        type="button"
                        onClick={() => go('block')}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Itineraries
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                      <span className="font-semibold text-slate-900 truncate">
                        {itineraryTitle ?? (itineraryId === 'none' ? 'No itinerary (services only)' : 'Selected itinerary')}
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold text-slate-900">Itineraries used by block bookings</span>
                  )}
                </div>
              )}

              {showBlockItineraries ? (
                <BlockItineraryList
                  onOpen={(it) => go('block', it.itineraryId)}
                  canAssign={canAssignBlockTasks}
                />
              ) : (
                <BookingsListSection
                  key={`${view}:${itineraryId ?? ''}`}
                  onTotalChange={setTotal}
                  bookingType={listType}
                  itineraryId={view === 'block' ? itineraryId ?? undefined : undefined}
                  allowAssignTask={isSales || isOperation}
                  allowConfirmCancel={isSales}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Export to Excel — reads the bookings of the view being looked at (all pages). */}
      <ExportBookingsExcelDialog
        open={exportOpen && !isSales}
        onOpenChange={setExportOpen}
        bookingType={listType}
        itineraryId={view === 'block' ? itineraryId ?? undefined : undefined}
        scopeLabel={
          view === 'block'
            ? itineraryId
              ? `Block bookings of ${itineraryTitle ?? 'this itinerary'}`
              : 'All block bookings'
            : view === 'confirm'
              ? 'All confirm bookings'
              : 'All bookings'
        }
      />
    </Can>
  );
}

export default function BookingsPage() {
  // useSearchParams needs a Suspense boundary on a statically rendered route.
  return (
    <Suspense fallback={null}>
      <BookingsPageInner />
    </Suspense>
  );
}