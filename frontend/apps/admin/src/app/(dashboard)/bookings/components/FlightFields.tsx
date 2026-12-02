'use client';

import React from 'react';
import { CalendarDays } from 'lucide-react';
import type { FlightInfo } from '@/lib/booking-additional';

// Flight number · flight date · flight time (24 hour) inputs, shared by the pax cards and the no-pax fallback.

export const selectClass =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400';

/** Any date — no minimum, no maximum. */
export function DateField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="block space-y-1">
      <span className="text-[11px] font-medium text-slate-600">{label}</span>
      <span className="relative block">
        <CalendarDays className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          id={id}
          type="date"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
        />
      </span>
    </label>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/** "HH:mm" → { hh, mm } ("" / "" when empty or not a valid 24 hour time). */
function splitTime(t: string): { hh: string; mm: string } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  return m ? { hh: m[1], mm: m[2] } : { hh: '', mm: '' };
}

/** Flight number, flight date and 24 hour flight time of a transport day. */
export function FlightFields({
  idPrefix,
  flight,
  disabled,
  onChange,
  hideDate = false,
}: {
  idPrefix: string;
  flight: FlightInfo;
  disabled: boolean;
  onChange: (next: FlightInfo) => void;
  /** Hide the flight date (the transfer's own date is used instead), so a transfer has ONE date. */
  hideDate?: boolean;
}) {
  const { hh, mm } = splitTime(flight.time);
  // Picking one of hour / minute while the other is empty fills the other with 00, so a complete time is always kept.
  const setHour = (v: string) => onChange({ ...flight, time: v ? `${v}:${mm || '00'}` : '' });
  const setMinute = (v: string) => onChange({ ...flight, time: v ? `${hh || '00'}:${v}` : '' });

  return (
    <div className={`grid gap-3 items-end ${hideDate ? 'sm:grid-cols-[minmax(0,1fr)_auto]' : 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]'}`}>
      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-slate-600">Flight number</span>
        <input
          value={flight.number}
          disabled={disabled}
          maxLength={20}
          placeholder="e.g. QR 647"
          onChange={(e) => onChange({ ...flight, number: e.target.value.toUpperCase() })}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
        />
      </label>
      {!hideDate && (
        <DateField
          id={`${idPrefix}-flight-date`}
          label="Flight date"
          value={flight.date}
          disabled={disabled}
          onChange={(date) => onChange({ ...flight, date })}
        />
      )}
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-slate-600">Flight time (24 hour)</span>
        <div className="flex items-center gap-1">
          <select aria-label="Flight time hour" value={hh} disabled={disabled} onChange={(e) => setHour(e.target.value)} className={`${selectClass} w-[4.5rem]`}>
            <option value="">HH</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <span className="font-bold text-slate-500">:</span>
          <select aria-label="Flight time minute" value={mm} disabled={disabled} onChange={(e) => setMinute(e.target.value)} className={`${selectClass} w-[4.5rem]`}>
            <option value="">MM</option>
            {MINUTES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}