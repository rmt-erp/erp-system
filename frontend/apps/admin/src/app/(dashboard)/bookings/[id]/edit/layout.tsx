'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { bookingApi } from '@/lib/api/bookingApi';
import { useCanEditBooking } from '@/hooks/use-can-edit-booking';
import { useAuthStore } from '@/store/auth.store';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import Link from 'next/link';
import { Lock, ArrowLeft } from 'lucide-react';

/**
 * Only the user who created the booking, Super Admin, Admin or Sales Admin
 * may open the booking edit page — hiding the Edit button alone isn't
 * enough, since the URL can still be typed directly. (The API enforces the
 * same rule in BookingsService#assertCanEdit.)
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
  const canEdit = useCanEditBooking(booking);

  // Wait for the auth store and the booking so an allowed user never sees a
  // flash of "access denied".
  if (!hasHydrated || isLoading) return null;

  // Frozen bookings can't be edited by anyone (even via a typed URL) until
  // an admin unfreezes them. The API enforces the same rule.
  if (booking?.isFrozen) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
        <div className="max-w-md text-center bg-white border border-slate-200 rounded-2xl shadow-sm p-8">
          <div className="w-12 h-12 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5 text-sky-600" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 mb-1">This booking is frozen</h2>
          <p className="text-sm text-slate-500 mb-5">
            {booking.bookingNumber} can&apos;t be edited while it&apos;s frozen. A Super Admin, Admin or Sales Admin
            needs to unfreeze it first.
          </p>
          <Link
            href={`/bookings/${booking.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to booking
          </Link>
        </div>
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
        <AccessDeniedFallback mode="inline" action="edit bookings" />
      </div>
    );
  }

  return <>{children}</>;
}