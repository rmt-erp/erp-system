'use client';

import { useRouter } from 'next/navigation';
import { Calculator, FileText } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';

/**
 * "Generate budget" button — sits right next to the Version dropdown in the booking's hero strip. Clicking it opens
 * the full-page budget builder straight away with the Preliminary budget selected (/bookings/[id]/budget?kind=preliminary).
 * There is no picker window. Nothing is written on the booking by this click.
 */
export function GenerateBudgetButton({ booking }: { booking: Booking }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.push(`/bookings/${booking.id}/budget?kind=preliminary`)}
      title="Generate the preliminary budget for this booking"
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <Calculator className="w-3.5 h-3.5 text-slate-400" />
      Generate budget
    </button>
  );
}

/** Opens the saved preliminary budget, read-only, with "Open PDF" and "Download PDF". */
export function ViewBudgetButton({ booking }: { booking: Booking }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.push(`/bookings/${booking.id}/budget?kind=preliminary&view=saved`)}
      title="View the saved preliminary budget and download it as PDF"
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <FileText className="w-3.5 h-3.5 text-slate-400" />
      View preliminary budget
    </button>
  );
}