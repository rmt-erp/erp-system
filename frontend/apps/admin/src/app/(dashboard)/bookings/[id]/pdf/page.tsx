'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileText, Loader2, Lock } from 'lucide-react';
import { bookingApi } from '@/lib/api/bookingApi';
import { ItineraryPdfEditor } from '@/app/(dashboard)/itinerary/plan/[id]/components/ItineraryPdfEditor';
import { bookingPdfEditorApi } from '@/lib/api/bookingPdfEditorApi';
import { isBookingLocked } from '@/lib/booking-lock';
import { useAuthStore } from '@/store/auth.store';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

/**
 * Full-page "PDF" experience for a booking — the same editor as the itinerary's Edit PDF page
 * (ItineraryPdfEditor), fed from the booking: its current itinerary days, pax, dates and its own saved
 * cover / body / images. Reached from the "PDF" button in the booking header.
 *
 * Anyone who can view the booking can open it and download the PDF. Saving, regenerating, AI and image changes
 * need bookings.edit, and a confirmed booking is locked (the API enforces both), so the page is view / download
 * only in those cases.
 */
export default function BookingPdfPage() {
  const { id } = useParams<{ id: string }>();

  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', id],
    queryFn: () => bookingApi.getOne(id),
  });

  // Subscribing to `user` re-renders once permissions load (hasPermission alone never changes identity).
  const authUser = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEditPdf = !!authUser && hasPermission('bookings.edit');
  const locked = isBookingLocked(booking);
  const readOnly = locked || !canEditPdf;

  return (
    <Can
      permission="bookings.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-8">
          <AccessDeniedFallback mode="inline" action="view this booking's PDF" />
        </div>
      }
    >
      <div className="min-h-screen bg-slate-50">
        {/* Top bar */}
        <div className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3">
          <div className="max-w-[1600px] mx-auto flex items-center gap-3">
            <Link href={`/bookings/${id}`}>
              <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back to Booking</span>
              </button>
            </Link>
            <div className="h-4 w-px bg-slate-200 shrink-0" />
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-sm font-bold text-slate-800 truncate">
              PDF{booking ? ` — ${booking.bookingNumber || booking.itineraryTitle}` : ''}
            </span>
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-300" />}
          </div>
        </div>

        {booking && locked && (
          <div className="bg-sky-50 border-b border-sky-200 px-6 py-2.5">
            <div className="max-w-[1600px] mx-auto flex items-center gap-2 text-sm text-sky-800">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                <span className="font-semibold">This booking is confirmed and locked</span>, so its PDF is view and
                download only.
              </span>
            </div>
          </div>
        )}

        {/* Editor — mounted only once the booking is known, so read-only is decided before the first paint. */}
        <div className="max-w-[1600px] mx-auto px-6 py-6">
          {booking ? (
            <ItineraryPdfEditor itineraryId={id} api={bookingPdfEditorApi} readOnly={readOnly} />
          ) : (
            !isLoading && <p className="text-sm text-slate-500">Booking not found.</p>
          )}
        </div>
      </div>
    </Can>
  );
}