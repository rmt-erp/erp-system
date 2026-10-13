'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { useIsReservation } from '@/hooks/use-is-reservation';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { Plus } from 'lucide-react';
import { BookingsListSection } from './components/BookingsListSection';

// The list itself (filters, table, pagination, quick view) lives in
// ./components/BookingsListSection so the Department Dashboard shows the very same table.
export default function BookingsPage() {
  const [total, setTotal] = useState<number | null>(null);
  // Creating bookings is exclusively a Sales task — Reservation works the tasks Sales sends it.
  const isReservation = useIsReservation();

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
              {total !== null && (
                <p className="text-xs text-slate-400 mt-0.5">{total} total bookings</p>
              )}
            </div>
            {!isReservation && (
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

        <div className="max-w-7xl mx-auto px-6 py-6">
          <BookingsListSection onTotalChange={setTotal} />
        </div>
      </div>
    </Can>
  );
}