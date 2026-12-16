'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Percent } from 'lucide-react';
import type { InvoiceMargin } from './BookingInvoiceTableView';

/**
 * RMT margins an agent's booking can add to its invoices (Total Invoice, Product Wise Invoice, vendor PDF).
 *
 * Persistence: every change is written to this browser's localStorage straight away (per booking), and read back
 * on load. A margin therefore stays on — with its percent — across refreshes, tab switches and re-opens until the
 * user switches it off themselves. Nothing here ever clears a saved margin on its own.
 */

// `key` values are the ones already saved in users' browsers — do not rename them (only the labels are shown).
export const MARGIN_OPTIONS = [
  { key: 'nepal', label: 'RMT Margin - Nepal', hint: 'Nepal ground operations' },
  { key: 'bhuta', label: 'RMT Margin - Bhutan', hint: 'Bhutan ground operations' },
  { key: 'tibet', label: 'RMT Margin - Tibet', hint: 'Tibet ground operations' },
] as const;
export type MarginKey = (typeof MARGIN_OPTIONS)[number]['key'];
export type MarginState = Record<MarginKey, { on: boolean; percent: string }>;
const EMPTY_MARGINS: MarginState = {
  nepal: { on: false, percent: '' },
  bhuta: { on: false, percent: '' },
  tibet: { on: false, percent: '' },
};

const storageKeyFor = (bookingId: string) => `booking-invoice-margins:${bookingId}`;

function readStored(storageKey: string): MarginState {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const saved = raw ? (JSON.parse(raw) as Partial<MarginState>) : null;
    const pick = (k: MarginKey) => ({
      on: !!saved?.[k]?.on,
      percent: saved?.[k]?.percent != null ? String(saved[k]!.percent) : '',
    });
    // Margins saved before Tibet existed have no 'tibet' entry — it simply reads back as off / empty.
    return { nepal: pick('nepal'), bhuta: pick('bhuta'), tibet: pick('tibet') };
  } catch {
    return EMPTY_MARGINS;
  }
}

/** Margin state for one booking, kept in localStorage. `margins` = the ones that count (switched on, percent above 0). */
export function useInvoiceMargins(bookingId: string, hasAgent: boolean) {
  const storageKey = storageKeyFor(bookingId);
  const [state, setState] = useState<MarginState>(EMPTY_MARGINS);
  const stateRef = useRef<MarginState>(EMPTY_MARGINS);

  // Load (and follow other tabs). Nothing is written here, so a load can never overwrite what was saved.
  useEffect(() => {
    const load = () => {
      const next = readStored(storageKey);
      stateRef.current = next;
      setState(next);
    };
    load();
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) load();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  // Writes happen only here, on a user's own change.
  const update = useCallback(
    (key: MarginKey, patch: Partial<MarginState[MarginKey]>) => {
      const next: MarginState = { ...stateRef.current, [key]: { ...stateRef.current[key], ...patch } };
      stateRef.current = next;
      setState(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* storage unavailable — the margins still apply for this visit */
      }
    },
    [storageKey],
  );

  const margins = useMemo<InvoiceMargin[]>(
    () =>
      hasAgent
        ? MARGIN_OPTIONS.filter((o) => state[o.key].on && Number(state[o.key].percent) > 0).map((o) => ({
            label: o.label,
            percent: Number(state[o.key].percent),
          }))
        : [],
    [hasAgent, state],
  );

  return { state, update, margins };
}

export function InvoiceMarginsCard({
  state,
  onChange,
}: {
  state: MarginState;
  onChange: (key: MarginKey, patch: Partial<MarginState[MarginKey]>) => void;
}) {
  const activeCount = MARGIN_OPTIONS.filter((o) => state[o.key].on && Number(state[o.key].percent) > 0).length;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Percent className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">RMT margin</h3>
            <p className="text-xs text-slate-500">Added on top of the invoice total. Stays on until you switch it off.</p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            activeCount ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {activeCount ? `${activeCount} applied` : 'None applied'}
        </span>
      </header>

      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {MARGIN_OPTIONS.map((o) => {
          const { on, percent } = state[o.key];
          const valid = Number(percent) > 0;
          const inputId = `rmt-margin-${o.key}`;
          return (
            <div
              key={o.key}
              className={`rounded-xl border p-3.5 transition-colors ${
                on ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/40'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <label htmlFor={inputId} className="block text-sm font-semibold text-slate-800">
                    {o.label}
                  </label>
                  <p className="text-[11px] text-slate-500">{o.hint}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${o.label} ${on ? 'on' : 'off'}`}
                  onClick={() => {
                    onChange(o.key, { on: !on });
                    if (!on) setTimeout(() => document.getElementById(inputId)?.focus(), 0);
                  }}
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1 ${
                    on ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      on ? 'translate-x-[18px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-3">
                <div
                  className={`flex h-9 items-center overflow-hidden rounded-lg border bg-white ${
                    on ? 'border-slate-300 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-100' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <input
                    id={inputId}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    inputMode="decimal"
                    value={percent}
                    disabled={!on}
                    onChange={(e) => onChange(o.key, { percent: e.target.value })}
                    placeholder="0.00"
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-slate-900 outline-none placeholder:text-slate-300 disabled:cursor-not-allowed"
                  />
                  <span className="flex h-full items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500">
                    %
                  </span>
                </div>
                <p
                  className={`mt-1.5 text-[11px] ${
                    !on ? 'text-slate-400' : valid ? 'text-emerald-700' : 'text-amber-600'
                  }`}
                >
                  {!on ? 'Not included in the invoice' : valid ? `Applied: +${Number(percent)}% on the invoice` : 'Enter a percentage to apply it'}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}