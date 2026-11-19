'use client';

import { Moon } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import { NIGHTS, summariseNight, anyNightStay } from '@/lib/booking-night-stay';

/**
 * Pre-night / post-night at a glance: how many pax stay, how many rooms of which type, and who sleeps in
 * which room. Read-only — worked out from the pax list, so it is the same in the QT Generate dialog (live,
 * while the form is filled in) and on a booking whose QT is already generated.
 */
export function NightStaySummary({
  pax,
  showWhenEmpty = false,
  className = '',
}: {
  pax: BookingPaxDetail[];
  /** Show a "nobody stays" hint instead of hiding the card when no pax has a pre/post night. */
  showWhenEmpty?: boolean;
  className?: string;
}) {
  const any = anyNightStay(pax);
  if (!any && !showWhenEmpty) return null;

  const nameOf = (p: BookingPaxDetail, i: number) => (p.paxName ?? '').trim() || `Pax ${(p.label ?? '').trim() || i + 1}`;
  const byId = new Map(pax.map((p, i) => [p.id, nameOf(p, i)] as const));

  return (
    <div className={`rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 ${className}`}>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
        <Moon className="w-3.5 h-3.5 text-indigo-500" /> Pre-night &amp; post-night
      </h3>
      {!any ? (
        <p className="text-[11px] text-slate-500">Nobody has been marked as staying a pre-night or post-night.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {NIGHTS.map(({ key }) => {
            const n = summariseNight(pax, key);
            return (
              <div key={key} className="rounded-lg border border-indigo-100 bg-white px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{n.label}</p>
                {n.paxCount === 0 ? (
                  <p className="text-[11px] text-slate-400 mt-1">Nobody stays.</p>
                ) : (
                  <>
                    <p className="text-xs text-slate-800 mt-0.5">
                      <span className="font-bold">{n.paxCount}</span> pax · <span className="font-bold">{n.roomCount}</span> room{n.roomCount === 1 ? '' : 's'}
                      {n.roomMix ? <span className="text-slate-500"> ({n.roomMix})</span> : null}
                    </p>
                    <ul className="mt-1.5 space-y-0.5">
                      {n.rooms.map((r) => (
                        <li key={r.roomNo} className="text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-700">Room {r.roomNo}</span>
                          {' · '}
                          {r.roomTypeName || <span className="text-amber-700">room type not set</span>}
                          {': '}
                          {r.paxIds.map((id) => byId.get(id) ?? 'Unknown pax').join(', ')}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}