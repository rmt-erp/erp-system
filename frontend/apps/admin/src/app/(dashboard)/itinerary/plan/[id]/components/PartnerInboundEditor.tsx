"use client";

import React, { useEffect, useState } from "react";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import {
  getEffectiveMarginPct,
  getBasePriceForPax,
  getPriceWithMargin,
  getSingleSupplement,
  normalizePaxBasePrices,
  countMissingPaxPrices,
} from "./PartnerInbound";

// ─────────────────────────────────────────────────────────────────────────────
// PartnerInboundEditor
//
// Dropdown body of a Partner Inbound day item. Everything edited here belongs
// to THIS day item only — nothing is written back to the vendor.
//
//   • Margin %   — pulled from the vendor; only Super Admin can change it.
//   • Price/pax  — one field per pax size (a 5-pax itinerary gets 5 fields).
//   • Single supplement — one amount, added as entered on the pricing sheet.
// ─────────────────────────────────────────────────────────────────────────────

interface PartnerInboundEditorProps {
  /** The day-item selection (already carries the _partnerInbound fields). */
  sel: any;
  /** Itinerary group size — decides how many price fields are shown. */
  groupSize: number;
  /** Fired on blur / Enter with the fields that changed. */
  onUpdate: (patch: {
    _marginPct?: number;
    _paxBasePrices?: Array<number | null>;
    _singleSupplement?: number;
  }) => void;
}

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "#94A3B8",
  textTransform: "uppercase",
  letterSpacing: "0.07em",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "6px 8px",
  borderRadius: 7,
  border: "1.5px solid #E2E8F0",
  fontSize: 13,
  color: "#0F172A",
  outline: "none",
  background: "#fff",
  boxSizing: "border-box",
};

function parseDraft(raw: string): number | null {
  const parsed = parseFloat(raw);
  if (!raw.trim() || Number.isNaN(parsed) || parsed < 0) return null;
  return parsed;
}

const fmt = (n: number) => `$${n.toFixed(2)}`;

export function PartnerInboundEditor({ sel, groupSize, onUpdate }: PartnerInboundEditorProps) {
  const isSuperAdmin = useIsSuperAdmin();
  const size = Math.max(1, Math.floor(groupSize || 1));

  const effectiveMargin = getEffectiveMarginPct(sel);
  const vendorMargin = Number(sel?._vendorMarginPct ?? 0) || 0;
  const storedPrices = normalizePaxBasePrices(sel?._paxBasePrices, size);

  const [marginDraft, setMarginDraft] = useState<string>(String(effectiveMargin));
  const [priceDrafts, setPriceDrafts] = useState<string[]>(
    storedPrices.map((p) => (p == null ? "" : String(p))),
  );
  const [ssDraft, setSsDraft] = useState<string>(
    getSingleSupplement(sel) ? String(getSingleSupplement(sel)) : "",
  );

  // Keep drafts in step with the stored values (e.g. group size changed, or
  // the selection was updated from elsewhere).
  const storedPricesKey = JSON.stringify(storedPrices);
  useEffect(() => {
    setPriceDrafts(storedPrices.map((p) => (p == null ? "" : String(p))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedPricesKey]);
  useEffect(() => {
    setMarginDraft(String(effectiveMargin));
  }, [effectiveMargin]);
  const storedSs = getSingleSupplement(sel);
  useEffect(() => {
    setSsDraft(storedSs ? String(storedSs) : "");
  }, [storedSs]);

  const commitPrices = (next: string[]) => {
    onUpdate({ _paxBasePrices: next.map((d) => parseDraft(d)) });
  };

  const commitMargin = () => {
    if (!isSuperAdmin) return;
    const v = parseDraft(marginDraft);
    // Empty / invalid → fall back to the vendor's margin for this item.
    const next = v == null ? vendorMargin : v;
    setMarginDraft(String(next));
    if (next !== effectiveMargin) onUpdate({ _marginPct: next });
  };

  const commitSs = () => {
    const v = parseDraft(ssDraft);
    onUpdate({ _singleSupplement: v ?? 0 });
  };

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
  };

  const missing = countMissingPaxPrices(sel, size);
  const marginChangedFromVendor = Math.abs(effectiveMargin - vendorMargin) > 0.00001;

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Margin */}
      <div style={{ ...labelStyle, marginBottom: 6 }}>Margin</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <input
          type="number"
          min={0}
          step="0.01"
          value={marginDraft}
          disabled={!isSuperAdmin}
          onChange={(e) => setMarginDraft(e.target.value)}
          onBlur={commitMargin}
          onKeyDown={onEnter}
          title={isSuperAdmin ? "Margin % for this day item only" : "Only Super Admin can change the margin"}
          style={{
            ...inputStyle,
            width: 90,
            background: isSuperAdmin ? "#fff" : "#F1F5F9",
            cursor: isSuperAdmin ? "text" : "not-allowed",
          }}
        />
        <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>%</span>
        <span style={{ fontSize: 11, color: "#64748B" }}>
          {isSuperAdmin
            ? "Vendor margin: " + vendorMargin + "%. Editing it here changes this item only, not the vendor."
            : "Pulled from the vendor (only Super Admin can edit)."}
        </span>
        {isSuperAdmin && marginChangedFromVendor && (
          <button
            type="button"
            onClick={() => {
              setMarginDraft(String(vendorMargin));
              onUpdate({ _marginPct: vendorMargin });
            }}
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: "#0E7490",
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 0,
              textDecoration: "underline",
            }}
          >
            Reset to vendor margin
          </button>
        )}
      </div>

      {/* Price per pax size */}
      <div style={{ ...labelStyle, marginTop: 12, marginBottom: 6 }}>
        Price per person by pax size (before margin)
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
          gap: 8,
        }}
      >
        {priceDrafts.map((draft, i) => {
          const pax = i + 1;
          const base = parseDraft(draft) ?? 0;
          const withMargin = base * (1 + effectiveMargin / 100);
          return (
            <div key={pax}>
              <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600, marginBottom: 3 }}>
                {pax} pax
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={draft}
                  placeholder="0.00"
                  onChange={(e) =>
                    setPriceDrafts((prev) => prev.map((d, idx) => (idx === i ? e.target.value : d)))
                  }
                  onBlur={() => commitPrices(priceDrafts)}
                  onKeyDown={onEnter}
                  style={inputStyle}
                />
              </div>
              <div style={{ fontSize: 10.5, color: base > 0 ? "#0E7490" : "#CBD5E1", marginTop: 2 }}>
                {base > 0 ? `→ ${fmt(withMargin)} with margin` : "—"}
              </div>
            </div>
          );
        })}
      </div>

      {missing > 0 && (
        <div style={{ marginTop: 8, fontSize: 11, fontWeight: 600, color: "#F97316" }}>
          ⚠ {missing} of {size} pax {missing === 1 ? "size has" : "sizes have"} no price yet — they will show as $0 on
          the pricing sheet.
        </div>
      )}

      {/* Single supplement */}
      <div style={{ ...labelStyle, marginTop: 12, marginBottom: 6 }}>Single supplement</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, maxWidth: 200 }}>
        <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>$</span>
        <input
          type="number"
          min={0}
          step="0.01"
          value={ssDraft}
          placeholder="0.00"
          onChange={(e) => setSsDraft(e.target.value)}
          onBlur={commitSs}
          onKeyDown={onEnter}
          style={inputStyle}
        />
      </div>
      <div style={{ marginTop: 3, fontSize: 10.5, color: "#94A3B8" }}>
        Added as entered to the pricing sheet's single supplement.
      </div>

      <div style={{ marginTop: 10, fontSize: 11, color: "#64748B" }}>
        Example: {size} pax → {fmt(getBasePriceForPax(sel, size))} + {effectiveMargin}% margin ={" "}
        <span style={{ fontWeight: 700, color: "#0F172A" }}>{fmt(getPriceWithMargin(sel, size))}</span> per person.
      </div>
    </div>
  );
}