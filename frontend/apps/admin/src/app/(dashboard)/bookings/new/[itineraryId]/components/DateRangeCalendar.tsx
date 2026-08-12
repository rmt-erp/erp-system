"use client";

// ─────────────────────────────────────────────────────────────────────────────
// DateRangeCalendar
//
// A self-contained, hover-preview + click date-range picker used to select a
// booking's departure and return dates. First click sets the departure date.
// Hovering over later days previews the range (departure → hovered day).
// Second click locks in the return date. Clicking before the departure date
// (before a return is locked) restarts the range from that day.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
} from "date-fns";

interface DateRangeCalendarProps {
  /** yyyy-MM-dd or null */
  departureDate: string | null;
  /** yyyy-MM-dd or null */
  returnDate: string | null;
  onChange: (departureDate: string | null, returnDate: string | null) => void;
  /** Disallow picking dates before this (defaults to today) */
  minDate?: Date;
}

const toApiDate = (d: Date) => format(d, "yyyy-MM-dd");

export function DateRangeCalendar({ departureDate, returnDate, onChange, minDate }: DateRangeCalendarProps) {
  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;

  const [viewMonth, setViewMonth] = useState<Date>(startOfMonth(dep ?? new Date()));
  const [hoverDate, setHoverDate] = useState<Date | null>(null);

  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);
  const floor = minDate ?? today;

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth));
    const end = endOfWeek(endOfMonth(viewMonth));
    return eachDayOfInterval({ start, end });
  }, [viewMonth]);

  // Preview end used for hover-highlighting between departure and the hovered day.
  const previewEnd = dep && !ret && hoverDate && isBefore(dep, hoverDate) ? hoverDate : null;

  function handleDayClick(day: Date) {
    if (isBefore(day, floor)) return;

    if (!dep || (dep && ret)) {
      // Nothing selected yet, or a full range already exists → start a fresh range
      onChange(toApiDate(day), null);
      return;
    }

    // Departure set, no return yet
    if (isSameDay(day, dep)) {
      // Clicking the same day again clears it
      onChange(null, null);
      return;
    }

    if (isBefore(day, dep)) {
      // Clicked before departure → restart range from here
      onChange(toApiDate(day), null);
      return;
    }

    // Locks in the return date
    onChange(toApiDate(dep), toApiDate(day));
  }

  function dayState(day: Date) {
    const isDeparture = dep && isSameDay(day, dep);
    const isReturn = ret && isSameDay(day, ret);
    const rangeEnd = ret ?? previewEnd;
    const inRange = dep && rangeEnd && isBefore(dep, day) && isBefore(day, rangeEnd);
    const isPreviewEnd = !ret && previewEnd && isSameDay(day, previewEnd);
    return { isDeparture, isReturn: isReturn || isPreviewEnd, inRange };
  }

  const nights = dep && ret ? Math.max(0, differenceInCalendarDays(ret, dep)) : null;

  return (
    <div style={{ userSelect: "none" }}>
      {/* Month nav */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <button
          type="button"
          onClick={() => setViewMonth(m => addMonths(m, -1))}
          style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <ChevronLeft size={14} color="#475569" />
        </button>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{format(viewMonth, "MMMM yyyy")}</div>
        <button
          type="button"
          onClick={() => setViewMonth(m => addMonths(m, 1))}
          style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <ChevronRight size={14} color="#475569" />
        </button>
      </div>

      {/* Weekday header */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", marginBottom: 4 }}>
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(d => (
          <div key={d} style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textAlign: "center", padding: "4px 0" }}>{d}</div>
        ))}
      </div>

      {/* Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}
        onMouseLeave={() => setHoverDate(null)}
      >
        {days.map((day, i) => {
          const outOfMonth = !isSameMonth(day, viewMonth);
          const disabled = isBefore(day, floor);
          const { isDeparture, isReturn, inRange } = dayState(day);
          const isEndpoint = isDeparture || isReturn;

          return (
            <button
              type="button"
              key={i}
              disabled={disabled}
              onMouseEnter={() => !disabled && setHoverDate(day)}
              onClick={() => handleDayClick(day)}
              style={{
                position: "relative",
                height: 32,
                borderRadius: isEndpoint ? 8 : 6,
                border: "none",
                cursor: disabled ? "not-allowed" : "pointer",
                background: isEndpoint ? "#16A34A" : inRange ? "#DCFCE7" : "transparent",
                color: disabled ? "#CBD5E1" : isEndpoint ? "#fff" : outOfMonth ? "#CBD5E1" : "#0F172A",
                fontSize: 12,
                fontWeight: isEndpoint ? 700 : 500,
                opacity: outOfMonth && !isEndpoint ? 0.45 : 1,
                transition: "background 0.1s, color 0.1s",
              }}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>

      {/* Footer summary */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10, paddingTop: 10, borderTop: "1px solid #F1F5F9" }}>
        <div style={{ fontSize: 11, color: "#64748B" }}>
          {dep ? (
            <>
              <strong style={{ color: "#0F172A" }}>{format(dep, "dd MMM yyyy")}</strong>
              {ret ? <> → <strong style={{ color: "#0F172A" }}>{format(ret, "dd MMM yyyy")}</strong></> : <span style={{ color: "#94A3B8" }}> → select return date…</span>}
            </>
          ) : (
            <span style={{ color: "#94A3B8" }}>Click a day to set departure date</span>
          )}
        </div>
        {nights !== null && (
          <div style={{ fontSize: 10, fontWeight: 700, background: "#EFF6FF", color: "#1D4ED8", padding: "2px 8px", borderRadius: 20 }}>
            {nights} night{nights !== 1 ? "s" : ""}
          </div>
        )}
      </div>
    </div>
  );
}