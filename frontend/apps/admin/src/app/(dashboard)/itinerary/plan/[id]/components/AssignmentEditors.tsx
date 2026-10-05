"use client";

import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";
import {
  computeAutoFitVehicleTypeIds,
  getLocalManualTransport,
  localManualTransportCost,
} from "../../../components/ResolvePricing";

// ─────────────────────────────────────────────────────────────────────────────
// VehicleAssignmentEditor
// ─────────────────────────────────────────────────────────────────────────────

interface VehicleAssignmentEditorProps {
  allRates: any[];
  selectedVehicleTypeId: string | null;
  /**
   * Persisted manual override — the full set of vehicleTypeIds the user has
   * explicitly checked for this transport item. When present, this (not the
   * auto-fit algorithm) determines both what's checked here AND what the
   * pricing sheet uses for this item. `null`/empty means "no manual choice
   * yet — show and use the auto-fit selection".
   */
  selectedVehicleTypeIds?: string[] | null;
  vehicleQty: number;
  groupSize: number;
  /** Tour leaders travel with the group and need a seat too — included when
   * figuring out which vehicle(s) fit, same as the costing sheet does. */
  tourLeaderCount?: number;
  onUpdate: (
    vehicleTypeId: string,
    vehicleTypeName: string,
    qty: number,
    selectedVehicleTypeIds: string[],
  ) => void;
}

export function VehicleAssignmentEditor({
  allRates,
  selectedVehicleTypeId,
  selectedVehicleTypeIds,
  vehicleQty,
  groupSize,
  tourLeaderCount = 0,
  onUpdate,
}: VehicleAssignmentEditorProps) {
  const vehicleSelectionPax = groupSize + Math.max(0, tourLeaderCount || 0);

  const [selections, setSelections] = useState<
    Array<{
      vehicleTypeId: string;
      vehicleTypeName: string;
      cap: number | null;
      qty: number;
    }>
  >(() => {
    if (!allRates.length) return [];

    const suggestedQtyFor = (cap: number | null) =>
      cap ? Math.ceil(vehicleSelectionPax / cap) : 1;

    // 1. A manual override was already saved for this item — rebuild the
    //    checklist from exactly those vehicle types (this is what fix #2
    //    needs: the user's own choice always wins over the auto pick).
    if (selectedVehicleTypeIds && selectedVehicleTypeIds.length > 0) {
      const built = selectedVehicleTypeIds
        .map((id) => allRates.find((r) => r.vehicleTypeId === id))
        .filter(Boolean)
        .map((rate: any) => ({
          vehicleTypeId: rate.vehicleTypeId,
          vehicleTypeName: rate.vehicleTypeName,
          cap: rate._inventoryCap ?? null,
          qty: suggestedQtyFor(rate._inventoryCap ?? null),
        }));
      if (built.length) return built;
    }

    // 2. No manual override yet — check every vehicle type the auto-fit
    //    pricing algorithm would actually use across the full 1..groupSize
    //    pax range (this is fix #1: previously only a single "best fit for
    //    the whole group" vehicle was checked here).
    const withCap = allRates.filter(
      (r) => r._inventoryCap != null && r._inventoryCap > 0,
    );
    if (withCap.length) {
      const autoIds = computeAutoFitVehicleTypeIds(
        withCap,
        groupSize,
        tourLeaderCount,
      );
      const built = autoIds
        .map((id) => withCap.find((r) => r.vehicleTypeId === id))
        .filter(Boolean)
        .map((rate: any) => ({
          vehicleTypeId: rate.vehicleTypeId,
          vehicleTypeName: rate.vehicleTypeName,
          cap: rate._inventoryCap ?? null,
          qty: suggestedQtyFor(rate._inventoryCap ?? null),
        }));
      if (built.length) return built;
    }

    // 3. Fallback — no capacity data at all on any rate; behave like before.
    if (selectedVehicleTypeId) {
      const rate = allRates.find((r) => r.vehicleTypeId === selectedVehicleTypeId);
      if (rate) {
        return [
          {
            vehicleTypeId: rate.vehicleTypeId,
            vehicleTypeName: rate.vehicleTypeName,
            cap: rate._inventoryCap ?? null,
            qty: vehicleQty,
          },
        ];
      }
    }
    return allRates[0]
      ? [
          {
            vehicleTypeId: allRates[0].vehicleTypeId,
            vehicleTypeName: allRates[0].vehicleTypeName,
            cap: null,
            qty: 1,
          },
        ]
      : [];
  });

  useEffect(() => {
    if (!selections.length) return;
    const primary = [...selections].sort(
      (a, b) => (b.cap ?? 0) - (a.cap ?? 0),
    )[0];
    onUpdate(
      primary.vehicleTypeId,
      primary.vehicleTypeName,
      primary.qty,
      selections.map((s) => s.vehicleTypeId),
    );
  }, [selections]);

  const totalPaxCovered = selections.reduce(
    (s, v) => s + (v.cap ?? 1) * v.qty,
    0,
  );
  const isSelected = (id: string) => selections.some((s) => s.vehicleTypeId === id);

  const toggleVehicle = (rate: any) => {
    const id = rate.vehicleTypeId;
    if (isSelected(id)) {
      setSelections((prev) => prev.filter((s) => s.vehicleTypeId !== id));
    } else {
      const cap = rate._inventoryCap ?? null;
      const suggestedQty = cap ? Math.ceil(vehicleSelectionPax / cap) : 1;
      setSelections((prev) => [
        ...prev,
        {
          vehicleTypeId: id,
          vehicleTypeName: rate.vehicleTypeName,
          cap,
          qty: suggestedQty,
        },
      ]);
    }
  };

  const updateQty = (id: string, delta: number) => {
    setSelections((prev) =>
      prev.map((s) =>
        s.vehicleTypeId === id
          ? { ...s, qty: Math.max(1, s.qty + delta) }
          : s,
      ),
    );
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        Vehicles — {groupSize} PAX
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {allRates.map((rate, ri) => {
          const isSel = isSelected(rate.vehicleTypeId);
          const cap = rate._inventoryCap ?? null;
          const sel = selections.find((s) => s.vehicleTypeId === rate.vehicleTypeId);
          const suggestedQty = cap ? Math.ceil(vehicleSelectionPax / cap) : 1;

          return (
            <div
              key={ri}
              onClick={() => toggleVehicle(rate)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: isSel ? "1.5px solid #F97316" : "1px solid #E2E8F0",
                background: isSel ? "#FFF7ED" : "#fff",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  flexShrink: 0,
                  border: isSel ? "none" : "2px solid #CBD5E1",
                  background: isSel ? "#F97316" : "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isSel && <Check size={9} color="#fff" />}
              </div>
              <span
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontWeight: isSel ? 700 : 500,
                  color: isSel ? "#EA580C" : "#334155",
                }}
              >
                {rate.vehicleTypeName ?? "Vehicle"}
                {cap && (
                  <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 4 }}>
                    ({cap} cap)
                  </span>
                )}
              </span>
              {!isSel && cap && (
                <span style={{ fontSize: 11, color: "#CBD5E1" }}>
                  {suggestedQty} needed
                </span>
              )}
              {isSel && sel && (
                <div
                  style={{ display: "flex", alignItems: "center", gap: 5 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateQty(rate.vehicleTypeId, -1);
                    }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#EA580C",
                      minWidth: 16,
                      textAlign: "center",
                    }}
                  >
                    {sel.qty}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateQty(rate.vehicleTypeId, 1);
                    }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                    }}
                  >
                    +
                  </button>
                  {cap && (
                    <span style={{ fontSize: 11, color: "#94A3B8" }}>
                      = {sel.qty * cap} pax
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 8,
          paddingTop: 8,
          borderTop: "1px solid #E2E8F0",
          fontSize: 11,
          fontWeight: 600,
          color: totalPaxCovered >= groupSize ? "#16A34A" : "#F97316",
        }}
      >
        {selections.length > 0
          ? selections.map((s) => `${s.qty}× ${s.vehicleTypeName}`).join(" + ")
          : "None selected"}
        {" — "}
        {totalPaxCovered} pax covered
        {totalPaxCovered < groupSize && (
          <span style={{ color: "#EF4444", marginLeft: 4 }}>
            (need {groupSize - totalPaxCovered} more)
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LocalVehiclePricingEditor
//
// Local Transport group services (partnerType === "LOCAL_VEHICLE") aren't
// priced by vehicle capacity like FLAT_RATE/RATE_WITH_KM/4WD — the vendor
// sets up two flat totals for the same service: one for "per person" and
// one for "per reservation". This lets the user pick which one applies to
// this itinerary item; the costing engine (ResolvePricing.ts) uses whichever
// is chosen to compute the price.
// ─────────────────────────────────────────────────────────────────────────────

interface LocalVehiclePricingEditorProps {
  /** The selected LOCAL_VEHICLE rate row (from sel.allVehicleRates) */
  rate: {
    serviceName?: string;
    perPersonTotalUsd?: number | null;
    perPersonVehicleDetail?: string | null;
    reservationTotalUsd?: number | null;
    reservationVehicleDetail?: string | null;
  } | null | undefined;
  mode: "per_person" | "reservation";
  groupSize: number;
  onUpdate: (mode: "per_person" | "reservation") => void;
  /** Manually entered price of ONE vehicle (USD). Optional — omit to hide the manual-price section. */
  manualPrice?: number | null;
  /** How many pax that vehicle can carry. */
  manualPax?: number | null;
  /** Save (or, with nulls, clear) the manual price + pax-per-vehicle. */
  onUpdateManual?: (price: number | null, pax: number | null) => void;
}

export function LocalVehiclePricingEditor({
  rate,
  mode,
  groupSize,
  onUpdate,
  manualPrice,
  manualPax,
  onUpdateManual,
}: LocalVehiclePricingEditorProps) {
  const pax = Math.max(groupSize, 1);

  // Draft strings so typing isn't interrupted by a save/re-render on every
  // keystroke; committed on blur / Enter. Re-seeded when the saved values change.
  const [priceDraft, setPriceDraft] = useState<string>(manualPrice != null && manualPrice > 0 ? String(manualPrice) : "");
  const [paxDraft, setPaxDraft] = useState<string>(manualPax != null && manualPax > 0 ? String(manualPax) : "");
  useEffect(() => {
    setPriceDraft(manualPrice != null && manualPrice > 0 ? String(manualPrice) : "");
    setPaxDraft(manualPax != null && manualPax > 0 ? String(manualPax) : "");
  }, [manualPrice, manualPax]);

  const commitManual = () => {
    if (!onUpdateManual) return;
    const p = priceDraft.trim() === "" ? null : Number(priceDraft);
    const c = paxDraft.trim() === "" ? null : Math.floor(Number(paxDraft));
    const nextPrice = p != null && Number.isFinite(p) && p > 0 ? Math.round(p * 100) / 100 : null;
    const nextPax = c != null && Number.isFinite(c) && c >= 1 ? c : null;
    if (nextPrice === (manualPrice ?? null) && nextPax === (manualPax ?? null)) return;
    onUpdateManual(nextPrice, nextPax);
  };

  const manual = getLocalManualTransport({ _localManualPrice: manualPrice, _localManualPax: manualPax });
  const manualCost = manual ? localManualTransportCost(manual, pax) : null;
  const hasAnyManualInput = priceDraft.trim() !== "" || paxDraft.trim() !== "";

  const perPersonPrice = rate?.perPersonTotalUsd ?? 0;
  const reservationPrice = rate?.reservationTotalUsd ?? 0;

  const options: Array<{
    key: "per_person" | "reservation";
    label: string;
    detail: string | null;
    unitPrice: number;
    totalPrice: number;
    caption: string;
  }> = [
    {
      key: "per_person",
      label: "Per Person",
      detail: rate?.perPersonVehicleDetail ?? null,
      unitPrice: perPersonPrice,
      totalPrice: perPersonPrice * pax,
      caption: `× ${pax} pax`,
    },
    {
      key: "reservation",
      label: "Per Reservation",
      detail: rate?.reservationVehicleDetail ?? null,
      unitPrice: reservationPrice,
      totalPrice: reservationPrice,
      caption: pax > 0 ? `= $${(reservationPrice / pax).toFixed(2)} / person` : "",
    },
  ];

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        Local Transport pricing — {groupSize} PAX
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {options.map((opt) => {
          const isSel = mode === opt.key;
          const hasPrice = opt.unitPrice > 0;
          return (
            <div
              key={opt.key}
              onClick={() => onUpdate(opt.key)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: isSel ? "1.5px solid #F97316" : "1px solid #E2E8F0",
                background: isSel ? "#FFF7ED" : "#fff",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  flexShrink: 0,
                  border: isSel ? "none" : "2px solid #CBD5E1",
                  background: isSel ? "#F97316" : "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isSel && <Check size={9} color="#fff" />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: isSel ? 700 : 500,
                    color: isSel ? "#EA580C" : "#334155",
                  }}
                >
                  {opt.label}
                </div>
                {opt.detail && (
                  <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 1 }}>
                    {opt.detail}
                  </div>
                )}
              </div>
              <div style={{ textAlign: "right" }}>
                {hasPrice ? (
                  <>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: isSel ? "#EA580C" : "#334155",
                      }}
                    >
                      ${opt.totalPrice.toFixed(2)}
                    </div>
                    <div style={{ fontSize: 10, color: "#94A3B8" }}>
                      {opt.key === "per_person"
                        ? `$${opt.unitPrice.toFixed(2)} ${opt.caption}`
                        : opt.caption}
                    </div>
                  </>
                ) : (
                  <span style={{ fontSize: 10, color: "#CBD5E1" }}>No rate set</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Manual price — for local reserved transport whose rate couldn't be
          confirmed (left empty in the ERP). Takes priority over the rates
          above once BOTH fields are filled in; a price typed directly on the
          Pricing Sheet still overrides this. */}
      {onUpdateManual && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: "1px dashed #E2E8F0",
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: "#94A3B8",
              textTransform: "uppercase",
              letterSpacing: "0.07em",
              marginBottom: 6,
            }}
          >
            Manual price (optional)
          </div>
          <div style={{ fontSize: 10.5, color: "#64748B", marginBottom: 8, lineHeight: 1.4 }}>
            Rate not confirmed? Enter the price of one vehicle and how many pax it carries.
            Cost per person = price ÷ pax (extra vehicles are added if the group is larger).
            This replaces the rates above.
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 110px" }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: "#475569" }}>Price per vehicle (USD)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={priceDraft}
                placeholder="e.g. 120"
                onChange={(e) => setPriceDraft(e.target.value)}
                onBlur={commitManual}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                style={{ fontSize: 12, padding: "5px 8px", border: "1px solid #CBD5E1", borderRadius: 6, background: "#fff" }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: "1 1 110px" }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: "#475569" }}>Pax in vehicle</span>
              <input
                type="number"
                min={1}
                step={1}
                value={paxDraft}
                placeholder="e.g. 4"
                onChange={(e) => setPaxDraft(e.target.value)}
                onBlur={commitManual}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                style={{ fontSize: 12, padding: "5px 8px", border: "1px solid #CBD5E1", borderRadius: 6, background: "#fff" }}
              />
            </label>
            {hasAnyManualInput && (
              <button
                type="button"
                onClick={() => {
                  setPriceDraft("");
                  setPaxDraft("");
                  onUpdateManual(null, null);
                }}
                style={{ fontSize: 11, fontWeight: 600, color: "#64748B", background: "none", border: "none", cursor: "pointer", padding: "6px 4px" }}
              >
                Clear
              </button>
            )}
          </div>
          {manual && manualCost ? (
            <div style={{ marginTop: 8, fontSize: 11, color: "#EA580C", fontWeight: 600 }}>
              Using manual price: ${manual.price.toFixed(2)} ÷ {manual.cap} pax
              {manualCost.vehicles > 1
                ? ` · ${manualCost.vehicles} vehicles for ${pax} pax = $${manualCost.perPax.toFixed(2)} / person`
                : ` · $${manualCost.perPax.toFixed(2)} / person for ${pax} pax`}
            </div>
          ) : hasAnyManualInput ? (
            <div style={{ marginTop: 8, fontSize: 10.5, color: "#B45309" }}>
              Enter both the price and the pax to apply the manual price.
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AirlineFareEditor
//
// International sectors don't have a reliable fixed fare the way domestic
// ("local") sectors do — the actual ticket price is only known at booking
// time and moves fare-to-fare. This editor lets the office type in the real
// per-person fare quoted for THIS itinerary; that figure always overrides
// the service's own stored (indicative) selling price everywhere pricing is
// calculated (Pricing sheet, PDF, land-package totals).
// ─────────────────────────────────────────────────────────────────────────────

interface AirlineFareEditorProps {
  /** Current effective per-person BASE price (manual override if set, else the service's indicative price) — before margin */
  pricePerPerson: number;
  /**
   * Current per-person margin, stored (and consumed everywhere else — the
   * pricing sheet, the PDF, land-package totals) as a DOLLAR amount added on
   * top of the base price. Defaults to 0. This editor is the only place that
   * deals in percent: it converts the office's percent input to this dollar
   * figure before calling `onUpdate`, so nothing downstream needs to change.
   */
  marginPerPerson: number;
  /** True once the office has typed in a real fare for this selection */
  isManualPrice: boolean;
  sectorName?: string | null;
  /** Drives the wording only — costing works identically for both. */
  airlineType?: "international" | "charter";
  /**
   * Fired on blur of either field, always with BOTH current values — so
   * editing one never clobbers whatever's currently in the other.
   * `manualPricePerPerson: null` clears the price override (falls back to
   * the service's indicative price); `marginPerPerson: null` clears the
   * margin back to 0. This is always the DOLLAR margin (price × percent /
   * 100) — the total used everywhere in costing is always price + margin.
   */
  onUpdate: (manualPricePerPerson: number | null, marginPerPerson: number | null) => void;
}

export function AirlineFareEditor({
  pricePerPerson,
  marginPerPerson,
  isManualPrice,
  sectorName,
  airlineType = "international",
  onUpdate,
}: AirlineFareEditorProps) {
  const fareLabel = airlineType === "charter" ? "Charter" : "International";
  const [priceDraft, setPriceDraft] = useState<string>(pricePerPerson ? String(pricePerPerson) : "");
  // Margin is edited as a PERCENT of price, even though it's stored (and
  // used by every other consumer) as a dollar amount. Derive the starting
  // percent from the dollar amount we were given: percent = margin / price × 100.
  const [marginDraft, setMarginDraft] = useState<string>(
    marginPerPerson && pricePerPerson ? String((marginPerPerson / pricePerPerson) * 100) : ""
  );

  useEffect(() => {
    setPriceDraft(pricePerPerson ? String(pricePerPerson) : "");
  }, [pricePerPerson]);
  useEffect(() => {
    setMarginDraft(
      marginPerPerson && pricePerPerson ? String((marginPerPerson / pricePerPerson) * 100) : ""
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marginPerPerson]);

  // Parses a draft string to a "clean" number, or null when the office has
  // cleared the field entirely — same semantics for both drafts, the
  // difference in what null means to the CALLER (clear override vs reset to
  // zero) lives in the two onUpdate(...) calls below.
  function parseDraft(raw: string): number | null {
    const parsed = parseFloat(raw);
    if (!raw.trim() || Number.isNaN(parsed) || parsed < 0) return null;
    return parsed;
  }

  const effectivePrice = parseDraft(priceDraft) ?? pricePerPerson ?? 0;
  const marginPercent = parseDraft(marginDraft) ?? 0;
  // The dollar amount the percent represents against the CURRENT price —
  // this is what gets sent to onUpdate and what every other consumer reads.
  const effectiveMargin = (effectivePrice * marginPercent) / 100;
  const total = effectivePrice + effectiveMargin;

  // Both commits send BOTH current values, since onUpdate always rebuilds
  // the full price+margin total — only which field triggered the blur differs.
  const commit = () => {
    const price = parseDraft(priceDraft);
    const percent = parseDraft(marginDraft);
    const basePriceForMargin = price && price > 0 ? price : pricePerPerson ?? 0;
    const marginDollar = percent != null ? (basePriceForMargin * percent) / 100 : null;
    // A price of exactly 0 is treated the same as "cleared" here (matches
    // the pre-margin behaviour) — falls back to the indicative price.
    onUpdate(price && price > 0 ? price : null, marginDollar);
  };
  const commitPrice = commit;
  const commitMargin = commit;

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        {fareLabel} Fare{sectorName ? ` — ${sectorName}` : ""}
      </div>

      <div style={{ fontSize: 11, color: "#64748B", marginBottom: 8 }}>
        {fareLabel} fares aren't fixed — enter the actual per-person fare
        quoted for this booking, plus any margin (%) to add on top. E.g. a
        margin of 20% on a $100 fare adds $20, for a $120 total. This total
        replaces the service's indicative price for costing, the pricing
        sheet, and the PDF.
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 120 }}>
          <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>$</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={priceDraft}
            placeholder="0.00"
            onChange={(e) => setPriceDraft(e.target.value)}
            onBlur={commitPrice}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            style={{
              flex: 1,
              padding: "6px 10px",
              borderRadius: 7,
              border: "1.5px solid #E2E8F0",
              fontSize: 13,
              color: "#0F172A",
              outline: "none",
            }}
          />
          <span style={{ fontSize: 11, color: "#94A3B8" }}>price</span>
        </div>

        <span style={{ fontSize: 13, color: "#94A3B8", fontWeight: 700 }}>+</span>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 120 }}>
          <input
            type="number"
            min={0}
            step="0.01"
            value={marginDraft}
            placeholder="0"
            onChange={(e) => setMarginDraft(e.target.value)}
            onBlur={commitMargin}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            style={{
              flex: 1,
              padding: "6px 10px",
              borderRadius: 7,
              border: "1.5px solid #E2E8F0",
              fontSize: 13,
              color: "#0F172A",
              outline: "none",
            }}
          />
          <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>%</span>
          <span style={{ fontSize: 11, color: "#94A3B8" }}>margin</span>
        </div>
      </div>

      <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 11, color: "#64748B" }}>
          per person{marginPercent > 0 ? ` (+$${effectiveMargin.toFixed(2)} margin)` : ""}
        </span>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
          Total: ${total.toFixed(2)}
        </span>
      </div>

      <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600 }}>
        {isManualPrice ? (
          <span style={{ color: "#16A34A" }}>✓ Manually confirmed fare</span>
        ) : (
          <span style={{ color: "#F97316" }}>
            ⚠ Indicative price — not yet confirmed for this booking
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// GuideAssignmentEditor
// ─────────────────────────────────────────────────────────────────────────────

interface GuideAssignmentEditorProps {
  guideQty: number;
  roleName: string | null;
  guideRole: any | null;
  groupSize: number;
  onUpdateQty: (qty: number) => void;
}

export function GuideAssignmentEditor({
  guideQty,
  roleName,
  guideRole,
  groupSize,
  onUpdateQty,
}: GuideAssignmentEditorProps) {
  const maxCap: number | null = guideRole?.maxCapacity ?? null;

  // Guides/porters are always auto-assigned from the group size and this
  // role's max capacity — never a manual pick — so this is the single source
  // of truth for "how many", instead of trusting whatever qty happens to be
  // stored on the selection. That stored qty can be stale: a brand-new
  // selection starts at "_guideQty: 1" (see DayAccordion.tsx) regardless of
  // capacity, and an existing selection's stored qty doesn't automatically
  // track later group-size or role changes.
  const neededGuides = maxCap ? Math.max(1, Math.ceil(groupSize / maxCap)) : 1;

  // Pricing reads the stored qty directly (see _guideQty in
  // resolve-pricing.util.ts and friends), so keep it in sync with the
  // auto-computed count whenever it drifts — e.g. right after this
  // selection is first added, or after the group size or role changes.
  useEffect(() => {
    if (neededGuides !== guideQty) {
      onUpdateQty(neededGuides);
    }
  }, [neededGuides, guideQty, onUpdateQty]);

  // Nothing to show here: guides/porters are fully automatic, there's
  // nothing for the office to configure, and a capacity/quantity readout
  // that isn't editable — and that briefly disagreed with the actual stored
  // count while this was still catching up — was reading as a control the
  // office could act on, which is misleading. The sync effect above still
  // runs and keeps the real (unseen) qty correct.
  return null;
}