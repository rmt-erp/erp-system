"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import {
  itineraryMarginRequestApi,
  MARGIN_REQUESTS_KEY,
  type ItineraryMarginRequest,
} from "@/lib/api/itineraryMarginRequestApi";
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
//                  Everyone else can REQUEST a change: the Super Admin is notified
//                  (bell + My Tasks), the notification opens this item, and
//                  setting the margin here closes the request.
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
  /**
   * Itinerary plan page only. Lets this item send / show margin-change requests.
   * Omitted on every other screen that reuses the day accordion → no request UI,
   * behaviour is exactly as before.
   */
  marginRequestContext?: { itineraryId: string; dayNumber: number } | null;
  /** True when the item was opened from a margin-request notification — outlines the editor. */
  highlight?: boolean;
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
const fmtPct = (n: number) => `${Number(Number(n).toFixed(2))}%`;

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function apiErrorMessage(e: any, fallback: string): string {
  const m = e?.response?.data?.message;
  if (Array.isArray(m)) return m.join(", ");
  return (typeof m === "string" && m) || e?.message || fallback;
}

const smallBtn = (bg: string, color: string, border: string): React.CSSProperties => ({
  fontSize: 11.5,
  fontWeight: 700,
  padding: "5px 11px",
  borderRadius: 7,
  border: `1px solid ${border}`,
  background: bg,
  color,
  cursor: "pointer",
});

export function PartnerInboundEditor({
  sel,
  groupSize,
  onUpdate,
  marginRequestContext = null,
  highlight = false,
}: PartnerInboundEditorProps) {
  const isSuperAdmin = useIsSuperAdmin();
  const qc = useQueryClient();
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

  // ── Margin change requests (plan page only) ───────────────────────────────
  const itemKey: string | null = sel?._instanceKey ?? null;
  const ctx = marginRequestContext && itemKey ? marginRequestContext : null;

  const { data: itineraryRequests = [] } = useQuery({
    queryKey: [...MARGIN_REQUESTS_KEY, "itinerary", ctx?.itineraryId ?? null],
    queryFn: () => itineraryMarginRequestApi.listForItinerary(ctx!.itineraryId),
    enabled: !!ctx,
    staleTime: 10_000,
  });
  // Newest first (the API sorts that way). Only this day item's requests.
  const itemRequests: ItineraryMarginRequest[] = ctx
    ? itineraryRequests.filter((r) => r.itemKey === itemKey && r.dayNumber === ctx.dayNumber)
    : [];
  const pendingRequest = itemRequests.find((r) => r.status === "pending") ?? null;
  const lastDecision = pendingRequest
    ? null
    : itemRequests.find((r) => r.status === "approved" || r.status === "declined") ?? null;

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestDraft, setRequestDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [requestError, setRequestError] = useState<string | null>(null);

  const refreshRequests = () => qc.invalidateQueries({ queryKey: MARGIN_REQUESTS_KEY });

  const createRequest = useMutation({
    mutationFn: (payload: { requestedMarginPct: number; note?: string }) =>
      itineraryMarginRequestApi.create(ctx!.itineraryId, {
        dayNumber: ctx!.dayNumber,
        itemKey: itemKey!,
        vendorId: sel?.vendorId ?? undefined,
        vendorName: sel?.vendorName ?? undefined,
        currentMarginPct: effectiveMargin,
        requestedMarginPct: payload.requestedMarginPct,
        note: payload.note,
      }),
    onSuccess: () => {
      setShowRequestForm(false);
      setRequestDraft("");
      setNoteDraft("");
      setRequestError(null);
      refreshRequests();
    },
    onError: (e: any) => setRequestError(apiErrorMessage(e, "Couldn't send the request. Please try again.")),
  });

  const resolveRequest = useMutation({
    mutationFn: (payload: { id: string; decision: "approved" | "declined"; appliedMarginPct?: number }) =>
      itineraryMarginRequestApi.resolve(payload.id, {
        decision: payload.decision,
        appliedMarginPct: payload.appliedMarginPct,
      }),
    onSuccess: refreshRequests,
    onError: (e: any) => setRequestError(apiErrorMessage(e, "Couldn't update the request.")),
  });

  const submitRequest = () => {
    const v = parseDraft(requestDraft);
    if (v == null) {
      setRequestError("Enter the margin % you need (0 or more).");
      return;
    }
    if (Math.abs(v - effectiveMargin) < 0.005) {
      setRequestError("That is the same as the current margin.");
      return;
    }
    setRequestError(null);
    createRequest.mutate({ requestedMarginPct: v, note: noteDraft.trim() || undefined });
  };

  /** Super Admin sets the margin on this item; a pending request for it is closed as approved. */
  const applyMargin = (next: number) => {
    onUpdate({ _marginPct: next });
    if (pendingRequest) {
      resolveRequest.mutate({ id: pendingRequest.id, decision: "approved", appliedMarginPct: next });
    }
  };

  const commitPrices = (next: string[]) => {
    onUpdate({ _paxBasePrices: next.map((d) => parseDraft(d)) });
  };

  const commitMargin = () => {
    if (!isSuperAdmin) return;
    const v = parseDraft(marginDraft);
    // Empty / invalid → fall back to the vendor's margin for this item.
    const next = v == null ? vendorMargin : v;
    setMarginDraft(String(next));
    if (next !== effectiveMargin) applyMargin(next);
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
        border: highlight ? "1.5px solid #F59E0B" : "1px solid #E2E8F0",
        boxShadow: highlight ? "0 0 0 3px rgba(245,158,11,0.18)" : undefined,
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
              applyMargin(vendorMargin);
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

      {/* Margin change request — Super Admin: decide it. Everyone else: send / track it. */}
      {ctx && isSuperAdmin && pendingRequest && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 10px",
            borderRadius: 8,
            background: "#FFFBEB",
            border: "1px solid #FDE68A",
            fontSize: 12,
            color: "#78350F",
          }}
        >
          <div style={{ fontWeight: 700 }}>
            {pendingRequest.requestedByName ?? "A team member"} requested a margin of{" "}
            {fmtPct(pendingRequest.requestedMarginPct)}{" "}
            <span style={{ fontWeight: 500 }}>
              (currently {fmtPct(effectiveMargin)}) · {timeAgo(pendingRequest.createdAt)}
            </span>
          </div>
          {pendingRequest.note && <div style={{ marginTop: 3, fontStyle: "italic" }}>“{pendingRequest.note}”</div>}
          <div style={{ marginTop: 3, fontSize: 11, color: "#92400E" }}>
            Type a margin in the field above, or use the buttons. Setting the margin closes this request.
          </div>
          <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={resolveRequest.isPending}
              onClick={() => {
                setMarginDraft(String(pendingRequest.requestedMarginPct));
                applyMargin(pendingRequest.requestedMarginPct);
              }}
              style={smallBtn("#F59E0B", "#fff", "#D97706")}
            >
              Set margin to {fmtPct(pendingRequest.requestedMarginPct)}
            </button>
            <button
              type="button"
              disabled={resolveRequest.isPending}
              onClick={() => resolveRequest.mutate({ id: pendingRequest.id, decision: "declined" })}
              style={smallBtn("#fff", "#B91C1C", "#FECACA")}
            >
              Decline
            </button>
          </div>
          {requestError && <div style={{ marginTop: 5, fontSize: 11, color: "#B91C1C" }}>{requestError}</div>}
        </div>
      )}

      {ctx && !isSuperAdmin && (
        <div style={{ marginTop: 8 }}>
          {pendingRequest && (
            <div
              style={{
                padding: "7px 10px",
                borderRadius: 8,
                background: "#FFFBEB",
                border: "1px solid #FDE68A",
                fontSize: 12,
                color: "#78350F",
              }}
            >
              <strong>Margin change requested: {fmtPct(pendingRequest.requestedMarginPct)}</strong> — waiting for Super
              Admin ({timeAgo(pendingRequest.createdAt)}).
            </div>
          )}
          {!pendingRequest && lastDecision && (
            <div
              style={{
                padding: "7px 10px",
                borderRadius: 8,
                background: lastDecision.status === "approved" ? "#ECFDF5" : "#FEF2F2",
                border: `1px solid ${lastDecision.status === "approved" ? "#A7F3D0" : "#FECACA"}`,
                fontSize: 12,
                color: lastDecision.status === "approved" ? "#065F46" : "#991B1B",
              }}
            >
              {lastDecision.status === "approved"
                ? `Super Admin set the margin to ${fmtPct(lastDecision.appliedMarginPct ?? lastDecision.requestedMarginPct)} (you asked for ${fmtPct(lastDecision.requestedMarginPct)}).`
                : `Super Admin declined your request for ${fmtPct(lastDecision.requestedMarginPct)}.`}
            </div>
          )}

          {!showRequestForm ? (
            <button
              type="button"
              onClick={() => {
                setRequestError(null);
                setRequestDraft(pendingRequest ? String(pendingRequest.requestedMarginPct) : "");
                setShowRequestForm(true);
              }}
              style={{ ...smallBtn("#fff", "#0E7490", "#A5F3FC"), marginTop: pendingRequest || lastDecision ? 6 : 0 }}
            >
              {pendingRequest ? "Send a different margin" : "Request margin change"}
            </button>
          ) : (
            <div
              style={{
                marginTop: pendingRequest || lastDecision ? 6 : 0,
                padding: "8px 10px",
                borderRadius: 8,
                background: "#fff",
                border: "1px solid #E2E8F0",
              }}
            >
              <div style={{ ...labelStyle, marginBottom: 5 }}>New margin you need</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={requestDraft}
                  autoFocus
                  placeholder={String(effectiveMargin)}
                  onChange={(e) => setRequestDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitRequest();
                  }}
                  style={{ ...inputStyle, width: 90 }}
                />
                <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>%</span>
                <span style={{ fontSize: 11, color: "#64748B" }}>(now {fmtPct(effectiveMargin)})</span>
              </div>
              <input
                type="text"
                value={noteDraft}
                maxLength={1000}
                placeholder="Reason (optional)"
                onChange={(e) => setNoteDraft(e.target.value)}
                style={{ ...inputStyle, marginTop: 6 }}
              />
              {requestError && <div style={{ marginTop: 5, fontSize: 11, color: "#B91C1C" }}>{requestError}</div>}
              <div style={{ marginTop: 7, display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={createRequest.isPending}
                  onClick={submitRequest}
                  style={smallBtn("#0E7490", "#fff", "#0E7490")}
                >
                  {createRequest.isPending ? "Sending…" : "Send to Super Admin"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRequestForm(false);
                    setRequestError(null);
                  }}
                  style={smallBtn("#fff", "#475569", "#E2E8F0")}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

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