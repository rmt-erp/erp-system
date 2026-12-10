"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import {
  extraSalesApi,
  type ExtraSaleBookingDetail,
  type ExtraSaleBookingHit,
} from "@/lib/api/extraSalesApi";
import { fmtDate } from "./form-types";

/**
 * QT number box: the user types part of a QT number (or file name / customer), picks the booking from the
 * dropdown, and the form pulls the booking's details. Optional — leaving it empty means "no booking".
 */
export function QtBookingPicker({
  query,
  booking,
  onQueryChange,
  onSelect,
  onClear,
  inputClassName,
}: {
  query: string;
  booking: ExtraSaleBookingDetail | null;
  onQueryChange: (q: string) => void;
  onSelect: (detail: ExtraSaleBookingDetail) => void;
  onClear: () => void;
  inputClassName: string;
}) {
  const [hits, setHits] = useState<ExtraSaleBookingHit[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Only the newest search may write results (a slow old response must not overwrite a newer one).
  const seqRef = useRef(0);

  // Debounced search while typing — and not at all once a booking is selected.
  useEffect(() => {
    if (booking) return;
    const q = query.trim();
    const seq = ++seqRef.current;
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await extraSalesApi.searchBookings(q);
        if (seq !== seqRef.current) return;
        setHits(res);
        setError(null);
      } catch {
        if (seq !== seqRef.current) return;
        setHits([]);
        setError("Could not search bookings. Try again.");
      } finally {
        if (seq === seqRef.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, booking]);

  // Close the dropdown on an outside click.
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pick = async (hit: ExtraSaleBookingHit) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const detail = await extraSalesApi.bookingDetail(hit.id);
      setOpen(false);
      onSelect(detail);
    } catch {
      setError("Could not load that booking. Try again.");
    } finally {
      setLoadingDetail(false);
    }
  };

  if (booking) {
    return (
      <div className="flex h-9 items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 text-sm">
        <span className="truncate font-semibold text-emerald-800">
          {booking.bookingNumber}
          {booking.customerName ? (
            <span className="ml-2 font-normal text-emerald-700">{booking.customerName}</span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={onClear}
          className="ml-2 inline-flex items-center gap-1 rounded text-xs text-emerald-700 hover:text-emerald-900"
          aria-label="Remove the selected booking"
        >
          <X className="h-3.5 w-3.5" /> Remove
        </button>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Type a QT number, e.g. 026QT0001"
          className={`${inputClassName} pl-8`}
          autoComplete="off"
        />
        {(searching || loadingDetail) && (
          <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {hits.length === 0 && !searching ? (
            <p className="px-3 py-2.5 text-xs text-slate-500">
              {error ?? "No booking found. Leave it empty to continue without a booking."}
            </p>
          ) : (
            hits.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => pick(h)}
                disabled={loadingDetail}
                className="block w-full border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-orange-50 disabled:opacity-60"
              >
                <span className="text-sm font-semibold text-slate-900">{h.bookingNumber}</span>
                <span className="ml-2 text-xs text-slate-500">
                  {[h.customerName, h.fileName, h.agentName].filter(Boolean).join(" · ") || "—"}
                </span>
                <span className="block text-[11px] text-slate-400">
                  {fmtDate(h.departureDate)} to {fmtDate(h.returnDate)}
                </span>
              </button>
            ))
          )}
        </div>
      )}
      {error && hits.length > 0 && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}