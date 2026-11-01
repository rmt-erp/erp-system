"use client";

// ─────────────────────────────────────────────────────────────────────────────
// ExtendStayControl
//
// Small "+ Pre night" / "+ Post night" control used on the New Booking review
// step and on the booking Edit page. Click it, type how many nights, press Add.
// It only collects the number — the page decides what to do with it (add the
// days and move the travel dates; see lib/booking-nights.ts).
//
// Disabled (with a tooltip) when the day it belongs to has no hotel, because
// there is no stay to extend.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from "react";
import { Moon, Check, X } from "lucide-react";
import { MAX_EXTRA_NIGHTS, clampNights, type NightKind } from "@/lib/booking-nights";

interface ExtendStayControlProps {
  kind: NightKind;
  /** Hotel name(s) on the day being extended (first day for "pre", last day for "post"). */
  hotelNames: string[];
  /** Called with the number of nights (1..MAX_EXTRA_NIGHTS). */
  onConfirm: (nights: number) => void;
}

export function ExtendStayControl({ kind, hotelNames, onConfirm }: ExtendStayControlProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("1");

  const label = kind === "pre" ? "Pre night" : "Post night";
  const disabled = hotelNames.length === 0;
  const tip = disabled
    ? kind === "pre"
      ? `Add a hotel to the first day first — ${label.toLowerCase()} extends that hotel's stay`
      : `Add a hotel to the booking first — ${label.toLowerCase()} extends the last hotel's stay`
    : `${label}: extend the stay at ${hotelNames.join(", ")} ${kind === "pre" ? "before the trip" : "after the trip"}`;

  function close() {
    setOpen(false);
    setValue("1");
  }

  function submit() {
    const n = clampNights(Number(value));
    close();
    onConfirm(n);
  }

  if (!open) {
    return (
      <button
        type="button"
        title={tip}
        disabled={disabled}
        onClick={() => setOpen(true)}
        style={{
          display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700,
          color: disabled ? "#94A3B8" : "#6D28D9", background: disabled ? "#F1F5F9" : "#F5F3FF",
          border: `1px solid ${disabled ? "#E2E8F0" : "#EDE9FE"}`, borderRadius: 8, padding: "4px 9px",
          cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.7 : 1, whiteSpace: "nowrap",
        }}
      >
        <Moon size={11} /> + {label}
      </button>
    );
  }

  return (
    <span
      title={tip}
      style={{
        display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#6D28D9",
        background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 8, padding: "3px 6px 3px 9px",
      }}
    >
      <Moon size={11} /> {label}
      <input
        type="number"
        min={1}
        max={MAX_EXTRA_NIGHTS}
        autoFocus
        value={value}
        aria-label={`Number of ${label.toLowerCase()}s`}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
        }}
        style={{
          width: 50, height: 24, borderRadius: 6, border: "1px solid #DDD6FE", background: "#fff",
          padding: "0 6px", fontSize: 12, fontWeight: 700, color: "#0F172A", outline: "none",
        }}
      />
      <span style={{ fontWeight: 600, color: "#7C3AED" }}>night(s)</span>
      <button
        type="button"
        onClick={submit}
        aria-label="Add nights"
        style={{ display: "inline-flex", alignItems: "center", gap: 3, border: "none", background: "#6D28D9", color: "#fff", borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
      >
        <Check size={11} /> Add
      </button>
      <button
        type="button"
        onClick={close}
        aria-label="Cancel"
        style={{ display: "inline-flex", border: "none", background: "transparent", color: "#7C3AED", cursor: "pointer", padding: 2 }}
      >
        <X size={13} />
      </button>
    </span>
  );
}