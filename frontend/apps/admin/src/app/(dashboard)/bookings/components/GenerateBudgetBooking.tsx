'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, CheckCircle2, ClipboardList, FileSpreadsheet } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BUDGET_KINDS, type BudgetKind } from '@/lib/booking-budget';

/**
 * "Generate budget" button — sits right next to the Version dropdown in the booking's hero strip. It opens a small
 * window where the user picks the budget to generate: Preliminary budget or Final budget.
 *
 * Phase 2: Generate opens the full-page budget builder (/bookings/[id]/budget?kind=…). Nothing is written on the booking.
 */
export function GenerateBudgetButton({ booking }: { booking: Booking }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<BudgetKind>('preliminary');

  function handleGenerate() {
    // Phase 2: opens the full-page budget builder for the chosen kind.
    setOpen(false);
    router.push(`/bookings/${booking.id}/budget?kind=${kind}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Generate a preliminary or final budget for this booking"
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <Calculator className="w-3.5 h-3.5 text-slate-400" />
        Generate budget
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              Generate budget
            </DialogTitle>
            <DialogDescription>
              Choose the budget to generate for {booking.bookingNumber || booking.bookingFileName || 'this booking'}.
            </DialogDescription>
          </DialogHeader>

          <div role="radiogroup" aria-label="Budget type" className="space-y-2.5">
            {BUDGET_KINDS.map((k) => {
              const selected = kind === k.kind;
              return (
                <button
                  key={k.kind}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setKind(k.kind)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    selected ? 'border-sky-400 bg-sky-50/60' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      selected ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {k.kind === 'preliminary' ? <ClipboardList className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">{k.label}</span>
                    <span className="block text-xs text-slate-500">{k.description}</span>
                  </span>
                  <span
                    className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      selected ? 'border-sky-500 bg-sky-500' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleGenerate}>
              Generate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}