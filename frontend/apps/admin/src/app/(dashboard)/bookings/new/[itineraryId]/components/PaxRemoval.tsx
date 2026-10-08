"use client";

import React, { useEffect, useState } from "react";
import { Minus, Plus, Trash2, Users } from "lucide-react";
import type { BookingPaxDetail } from "@/lib/api/bookingApi";
import { Modal } from "@/components/ui/modal";
import { Checkbox } from "@/components/ui/checkbox";
import { paxHasDetails, paxSummary } from "@/lib/booking-pax";

// ─────────────────────────────────────────────────────────────────────────────
// Pax Size field + "choose who to remove" dialog.
//
// Lowering the pax size never removes anyone on its own: the field only reports
// the size the user asked for, the page opens <PaxRemovalDialog>, and nobody is
// removed until the user has ticked exactly as many travellers as must go.
// Shared by the booking Edit page and the Amend editor.
// ─────────────────────────────────────────────────────────────────────────────

interface PaxSizeFieldProps {
  value: number;
  /** Called with the size the user asked for (always an integer >= min, never equal to `value`). */
  onCommit: (next: number) => void;
  /** Same style object the page uses for its other inputs (should leave room on the left for the icon). */
  inputStyle: React.CSSProperties;
  min?: number;
  max?: number;
  disabled?: boolean;
}

/**
 * Number field that applies a change on Enter / blur / the − + buttons, NOT on
 * every keystroke — so clearing the box to type a new number can't momentarily
 * mean "1 pax" and wipe travellers.
 */
export function PaxSizeField({ value, onCommit, inputStyle, min = 1, max = 500, disabled }: PaxSizeFieldProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const n = Math.round(Number(draft));
    if (!draft.trim() || !Number.isFinite(n) || n < min || n > max || n === value) {
      setDraft(String(value));
      return;
    }
    onCommit(n);
    // If the change needs a confirmation the real value stays put — show it again.
    setDraft(String(value));
  };

  const stepBtn: React.CSSProperties = {
    width: 24, height: 24, borderRadius: 6, border: "1px solid #E2E8F0", background: "#fff",
    display: "flex", alignItems: "center", justifyContent: "center", color: "#475569", padding: 0,
  };

  return (
    <div style={{ position: "relative" }}>
      <Users size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
      <input
        type="text"
        inputMode="numeric"
        aria-label="Pax size"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); (e.target as HTMLInputElement).blur(); }
          if (e.key === "Escape") { setDraft(String(value)); (e.target as HTMLInputElement).blur(); }
        }}
        style={{ ...inputStyle, fontWeight: 700, paddingRight: 64 }}
      />
      <div style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", display: "flex", gap: 4 }}>
        <button
          type="button"
          aria-label="One fewer traveller"
          disabled={disabled || value <= min}
          // onMouseDown keeps the input from blurring (and committing a half-typed number) first.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommit(value - 1)}
          style={{ ...stepBtn, cursor: disabled || value <= min ? "not-allowed" : "pointer", opacity: disabled || value <= min ? 0.4 : 1 }}
        >
          <Minus size={12} />
        </button>
        <button
          type="button"
          aria-label="One more traveller"
          disabled={disabled || value >= max}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommit(value + 1)}
          style={{ ...stepBtn, cursor: disabled || value >= max ? "not-allowed" : "pointer", opacity: disabled || value >= max ? 0.4 : 1 }}
        >
          <Plus size={12} />
        </button>
      </div>
    </div>
  );
}

interface PaxRemovalDialogProps {
  /** Everyone currently on the booking. */
  paxList: BookingPaxDetail[];
  /** The pax size the user asked for; (paxList.length - targetSize) travellers must be removed. */
  targetSize: number;
  /** Optional room label per pax, e.g. "Twin · shared with Pax 2", shown so the user sees what removal affects. */
  roomLabelForPax?: (paxId: string) => string | null | undefined;
  /** Ids of the travellers the user chose to remove — exactly (paxList.length - targetSize) of them. */
  onConfirm: (paxIds: string[]) => void;
  /** Keep everyone; the pax size stays as it was. */
  onCancel: () => void;
  /** Disables the buttons while a parent is busy. */
  busy?: boolean;
}

/**
 * Mount it only while a removal is pending (it starts with nothing ticked each
 * time). The confirm button stays disabled until exactly the right number of
 * travellers is ticked.
 */
export function PaxRemovalDialog({ paxList, targetSize, roomLabelForPax, onConfirm, onCancel, busy }: PaxRemovalDialogProps) {
  const removeCount = Math.max(0, paxList.length - targetSize);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const full = selected.size >= removeCount;
  const withDetails = paxList.filter((p) => selected.has(p.id) && paxHasDetails(p)).length;
  const remaining = removeCount - selected.size;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) { if (next.size < removeCount) next.add(id); } else next.delete(id);
      return next;
    });

  return (
    <Modal
      isOpen
      onClose={(open) => { if (!open && !busy) onCancel(); }}
      size="lg"
      title={removeCount === 1 ? "Choose who to remove" : `Choose ${removeCount} travellers to remove`}
      description={`Pax size is going from ${paxList.length} to ${targetSize}. Tick the traveller${removeCount === 1 ? "" : "s"} to remove — everyone else keeps their details.`}
    >
      <div className="space-y-4">
        <div className="max-h-[46vh] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
          {paxList.map((p) => {
            const checked = selected.has(p.id);
            const blocked = !checked && full;
            const room = roomLabelForPax?.(p.id);
            const id = `pax-remove-${p.id}`;
            return (
              <label
                key={p.id}
                htmlFor={id}
                className={`flex items-start gap-3 px-4 py-2.5 transition-colors ${
                  blocked ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
                } ${checked ? "bg-rose-50/70" : blocked ? "" : "hover:bg-slate-50"}`}
              >
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={checked}
                  disabled={blocked || busy}
                  onCheckedChange={(v) => toggle(p.id, v === true)}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-slate-800 shrink-0">Pax {p.label}</span>
                    <span className={`text-sm truncate ${p.paxName?.trim() ? "text-slate-700" : "text-slate-400 italic"}`}>
                      {p.paxName?.trim() || "Unnamed traveller"}
                    </span>
                  </span>
                  <span className="block text-[11px] text-slate-400 truncate">{paxSummary(p)}</span>
                  {room && <span className="block text-[11px] text-amber-700 truncate">Room: {room}</span>}
                </span>
              </label>
            );
          })}
        </div>

        <div className="text-xs">
          {remaining > 0 ? (
            <p className="text-slate-500">
              Select {remaining} more traveller{remaining === 1 ? "" : "s"} ({selected.size} of {removeCount} selected).
            </p>
          ) : (
            <p className="text-slate-600">{selected.size} of {removeCount} selected.</p>
          )}
          {withDetails > 0 && (
            <p className="mt-1 text-rose-700">
              {withDetails} selected traveller{withDetails === 1 ? " has" : "s have"} details entered that will be deleted. Removed travellers are also taken out of their rooms.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg px-3.5 py-2 transition-colors"
          >
            Keep everyone
          </button>
          <button
            type="button"
            disabled={busy || selected.size !== removeCount}
            onClick={() => onConfirm(paxList.filter((p) => selected.has(p.id)).map((p) => p.id))}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {removeCount === 1 ? "Remove traveller" : `Remove ${removeCount} travellers`}
          </button>
        </div>
      </div>
    </Modal>
  );
}