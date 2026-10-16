'use client';

import { useEffect, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { bookingApi } from '@/lib/api/bookingApi';
import { useCanEditBooking } from '@/hooks/use-can-edit-booking';
import { useAuthStore } from '@/store/auth.store';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { isBookingLocked } from '@/lib/booking-lock';
import { parseAmendQuery } from '@/lib/booking-amend';
import Link from 'next/link';
import { Lock, ArrowLeft } from 'lucide-react';

/**
 * Only the user who created the booking, Super Admin, Admin or Sales Admin
 * may open the booking edit page — hiding the Edit button alone isn't
 * enough, since the URL can still be typed directly. (The API enforces the
 * same rule in BookingsService#assertCanEdit.)
 *
 * Sales users can edit the bookings they created until those are confirmed; after that they can only
 * view and amend them (?amend=…&days=… on a confirmed booking).
 *
 * Once the booking is confirmed it is LOCKED: the page still opens so the
 * booking can be looked through, but a banner says so and the whole page is
 * made inert — nothing in it can be clicked, typed into or changed. (The API
 * also rejects every change to a confirmed booking.)
 */
export default function BookingEditLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const bookingId = params?.id;
  const hasHydrated = useAuthStore((s) => s._hasHydrated);

  // Same query key as the booking detail page, so this is usually already cached.
  const { data: booking, isLoading } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getOne(bookingId as string),
    enabled: !!bookingId,
  });
  const canEditBase = useCanEditBooking(booking);
  const locked = isBookingLocked(booking);
  // Opened from the Amend button (?amend=…&days=…): the amendment editor does its own
  // locking — only the chosen days can be edited — so the whole-page lock is skipped.
  const searchParams = useSearchParams();
  const amending = locked && !!parseAmendQuery(searchParams);
  const viewOnly = locked && !amending;
  // Whoever may edit this booking (its creator — Sales included — or Super Admin / Admin / Sales Admin)
  // can open the page. Once the booking is confirmed it is locked: the page is view-only, except the
  // amendment editor (?amend=…) which edits just the chosen days.
  const canEdit = canEditBase;

  // `inert` stops every click, keystroke and focus inside the page. Set via a
  // ref (not a JSX prop) so it behaves the same on every React version.
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    if (viewOnly) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }, [viewOnly, isLoading, hasHydrated, canEdit]);

  // Wait for the auth store and the booking so an allowed user never sees a
  // flash of "access denied".
  if (!hasHydrated || isLoading) return null;

  if (!canEdit) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
        <AccessDeniedFallback mode="inline" action="edit bookings" />
      </div>
    );
  }

  return (
    <>
      {viewOnly && booking && (
        <div className="bg-sky-50 border-b border-sky-200 px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-sm text-sky-800">
            <span className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                <span className="font-semibold">{booking.bookingNumber} is confirmed and locked</span> — everything
                below is view-only and can&apos;t be changed.
              </span>
            </span>
            <Link
              href={`/bookings/${booking.id}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to booking
            </Link>
          </div>
        </div>
      )}
      <div ref={contentRef} className={viewOnly ? 'opacity-70 select-none' : undefined}>
        {children}
      </div>
    </>
  );
}