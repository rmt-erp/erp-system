'use client';

import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuthStore } from '@/store/auth.store';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

/**
 * Only Super Admin / Admin may open the booking edit page — hiding the Edit
 * button alone isn't enough, since the URL can still be typed directly.
 */
export default function BookingEditLayout({ children }: { children: React.ReactNode }) {
  const isAdmin = useIsAdmin();
  const hasHydrated = useAuthStore((s) => s._hasHydrated);

  // Wait for the auth store so an admin never sees a flash of "access denied".
  if (!hasHydrated) return null;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
        <AccessDeniedFallback mode="inline" action="edit bookings" />
      </div>
    );
  }

  return <>{children}</>;
}