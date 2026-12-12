import type {
  CreateExtraSalePayload,
  ExtraSale,
  ExtraSaleBookingDetail,
  ExtraSalePriceBasis,
  ExtraSaleServiceItem,
} from "@/lib/api/extraSalesApi";
import type { BookingPaxDetail } from "@/lib/api/bookingApi";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
// The booking form's own pax helper — the no-booking pax forms are the same forms the booking screen uses.
import { resizePaxList } from "../../bookings/new/[itineraryId]/components/PaxDetailsForm";

/** Everything typed / picked on step 1 of Create Extra Sale. Steps 2 and 3 read it. */
export interface ExtraSaleFormState {
  year: number;
  /** Text in the QT box (kept so the user can type, clear and search again). */
  qtQuery: string;
  /** The booking picked by QT number — null when the extra sale is not tied to a booking. */
  booking: ExtraSaleBookingDetail | null;
  brandId: string;
  /** yyyy-MM-dd */
  serviceDate: string;
  paxGroupName: string;
  fileNumber: string;
  /** The booking's agent, or "RMT FIT" when there is no booking. */
  agentName: string;
  /** "None", the booking's tour leader, or a guide picked from the list. */
  tourLeader: string;
  /** Kept as text so the box can be empty; optional. */
  paxCount: string;
  /** The readable list of services (names), always derived from `serviceDays` — see summarizeServiceDays. */
  serviceItems: ExtraSaleServiceItem[];
  /** The real itinerary day(s) built with the itinerary's "Add item" modal — saved so the extra sale gets a full itinerary. */
  serviceDays: ItineraryDay[];
  priceBasis: ExtraSalePriceBasis;
  currency: "USD" | "NPR";
  /** Kept as text so the box can be empty. */
  price: string;
  /** Free-text review note at the bottom of step 1. Optional. */
  review: string;

  // ── Step 2 (pax) ──
  /** Which source the pax data below belongs to: the booking's id, or "manual". Tells step 2 when to start over. */
  paxSourceKey: string;
  /** Booking chosen: ids of the booking pax who get this service. */
  selectedPaxIds: string[];
  /** No booking chosen: one pax detail form per pax. */
  paxForms: BookingPaxDetail[];

  // ── Step 2 (payment) — all optional. Amounts are text so the boxes can be empty; dates are yyyy-MM-dd. ──
  paymentCollectionBy: string;
  /** The PERSON the allowance is payable to (a name, not an amount). Hidden for now — see SHOW_HIDDEN_PAYMENT_FIELDS. */
  allowancePayable: string;
  allowancePaidDate: string;
  commissionPayable: string;
  commissionPayableDate: string;
  /** Starts as the tour leader picked in step 1 (see prepareStepTwo); the user may still choose another. */
  commissionTourLeader: string;
  /** True once the user has chosen "Commission payable TL" by hand — from then on step 1 no longer changes it. */
  commissionTourLeaderTouched: boolean;
}

export const NO_TOUR_LEADER = "None";
export const AGENT_CHOICES = ["RMT FIT"] as const;
export const CURRENCIES = ["USD", "NPR"] as const;

export function emptyFormState(): ExtraSaleFormState {
  return {
    year: new Date().getFullYear(),
    qtQuery: "",
    booking: null,
    brandId: "",
    serviceDate: "",
    paxGroupName: "",
    fileNumber: "",
    agentName: "",
    tourLeader: NO_TOUR_LEADER,
    paxCount: "",
    serviceItems: [],
    serviceDays: [],
    priceBasis: "per_person",
    currency: "USD",
    price: "",
    review: "",
    paxSourceKey: "",
    selectedPaxIds: [],
    paxForms: [],
    paymentCollectionBy: "",
    allowancePayable: "",
    allowancePaidDate: "",
    commissionPayable: "",
    commissionPayableDate: "",
    commissionTourLeader: "",
    commissionTourLeaderTouched: false,
  };
}

/**
 * The readable list of services of the day(s) built in the form: one entry per hotel / transport / flight / guide /
 * permit / activity / activity-supplier line. Used for the review step and the Extra Sales list; the days themselves
 * are what is saved as the itinerary.
 */
export function summarizeServiceDays(days: ItineraryDay[]): ExtraSaleServiceItem[] {
  const out: ExtraSaleServiceItem[] = [];
  const push = (type: string, category: string, id: unknown, name: unknown, subtitle?: unknown) => {
    const label = String(name ?? "").trim();
    if (!label) return;
    out.push({
      id: id == null ? null : String(id),
      key: `${type}:${out.length}`,
      name: label,
      category,
      type,
      subtitle: subtitle ? String(subtitle) : null,
    });
  };
  for (const d of days ?? []) {
    const day = d as any;
    for (const h of day.hotelSelections ?? []) push("hotel", "Hotel", h.vendorId, h.vendorName, h.selectedInventoryName);
    for (const t of day.transportSelections ?? []) {
      push("transport", "Transport", t.serviceId ?? t.vendorId, t.serviceName || t.vendorName, t.serviceName ? t.vendorName : t.vehicleTypeName);
    }
    for (const a of day.airlineSelections ?? []) {
      push("airline", "Airline", a.vendorId, a.vendorName, [a.sectorName, a.flightNumber].filter(Boolean).join(" · "));
    }
    for (const g of day.guideSelections ?? []) push("guide", "Guide", g.serviceId, g.serviceName, g.roleName);
    for (const p of day.permitSelections ?? []) push("permit", "Permit", p.serviceId, p.serviceName, p.permitName);
    for (const a of day.activitySelections ?? []) push("activity", "Activity", a.activityId ?? a.serviceId, a.activityName, a.productName);
    for (const a of day.activitySupplierSelections ?? []) push("activity_supplier", "Activity Supplier", a.vendorId, a.vendorName, a.activityName);
  }
  return out;
}

/** Year dropdown: last year up to three years ahead (an extra sale for next year's tour gets 027EX…). */
export function yearChoices(): number[] {
  const y = new Date().getFullYear();
  return [y - 1, y, y + 1, y + 2, y + 3];
}

/**
 * The tour leaders a booking offers in the Group / tour leader dropdown: every assigned leader, "Tour Leader" when
 * the booking has a leader but nobody is assigned yet, else just None.
 */
export function tourLeaderOptionsFromBooking(b: ExtraSaleBookingDetail): string[] {
  if (!b.hasTourLeader) return [NO_TOUR_LEADER];
  const names = [...new Set((b.tourLeaderNames ?? []).map((n) => n.trim()).filter(Boolean))];
  if (names.length) return names;
  return [b.tourLeaderName?.trim() || "Tour Leader"];
}

/**
 * Everyone assigned on the booking (tour leaders first, then the other guides), no duplicates. Empty when nobody is
 * assigned yet. These are the choices the Group / tour leader dropdown offers once a QT is selected.
 */
export function bookingGuideChoices(b: ExtraSaleBookingDetail): string[] {
  return [...new Map([...(b.tourLeaderNames ?? []), ...(b.guideNames ?? [])].map((n) => [n.trim().toLowerCase(), n.trim()])).values()].filter(Boolean);
}

/** The tour leader the form selects first for a booking: its first assigned tour leader, else None (the user then picks). */
export function tourLeaderFromBooking(b: ExtraSaleBookingDetail): string {
  const leaders = [...new Set((b.tourLeaderNames ?? []).map((n) => n.trim()).filter(Boolean))];
  return leaders[0] ?? NO_TOUR_LEADER;
}

/** Returns a warning text when the service date is outside the booking's trip dates, else null. Only warns — never blocks. */
export function serviceDateWarning(
  serviceDate: string,
  booking: ExtraSaleBookingDetail | null,
): string | null {
  if (!booking || !serviceDate) return null;
  const { departureDate, returnDate } = booking;
  if (!departureDate || !returnDate) return null;
  // yyyy-MM-dd strings compare correctly as text, so no time-zone maths is needed.
  if (serviceDate >= departureDate && serviceDate <= returnDate) return null;
  return `This date is outside the trip dates of ${booking.bookingNumber} (${fmtDate(departureDate)} to ${fmtDate(returnDate)}). You can still continue.`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-03" → "03 Jan 2027". */
export function fmtDate(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "—";
  return `${m[3]} ${MONTHS_SHORT[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** What is still missing on step 1 (empty when the user may proceed). */
export function validateStepOne(f: ExtraSaleFormState): string[] {
  const missing: string[] = [];
  if (!f.brandId) missing.push("Company");
  if (!f.serviceDate) missing.push("Service date");
  if (!f.paxGroupName.trim()) missing.push("Pax / group member name");
  if (!f.agentName.trim()) missing.push("Agent");
  if (f.serviceItems.length === 0) missing.push("Service type (add at least one service)");
  const price = Number(f.price);
  if (!f.price.trim() || !Number.isFinite(price) || price <= 0) missing.push("Price (must be more than 0)");
  if (f.paxCount.trim()) {
    const n = Number(f.paxCount);
    if (!Number.isInteger(n) || n < 1 || n > 500) missing.push("Pax count (a whole number from 1 to 500)");
  }
  return missing;
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 (pax)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * "Commission payable TL" is pre-selected with the tour leader chosen in step 1 (nothing when step 1 says "None").
 * It follows step 1 until the user picks someone by hand; after that their choice is kept.
 */
function withAutoCommissionTourLeader(f: ExtraSaleFormState): ExtraSaleFormState {
  if (f.commissionTourLeaderTouched) return f;
  const tl = f.tourLeader && f.tourLeader !== NO_TOUR_LEADER ? f.tourLeader : "";
  return f.commissionTourLeader === tl ? f : { ...f, commissionTourLeader: tl };
}

/** Gets the pax data ready when step 2 opens: no booking pax assigned the first time, or one form per pax count. */
export function prepareStepTwo(f: ExtraSaleFormState): ExtraSaleFormState {
  const key = f.booking?.id ?? "manual";
  const sameSource = key === f.paxSourceKey;
  if (f.booking) {
    const ids = f.booking.pax.map((p) => p.id);
    return withAutoCommissionTourLeader({
      ...f,
      paxSourceKey: key,
      selectedPaxIds: sameSource ? f.selectedPaxIds.filter((id) => ids.includes(id)) : [],
    });
  }
  // No booking: as many forms as the pax count (1 when it was left empty). Typed details survive a change of count.
  const n = Math.max(1, Math.min(500, Math.floor(Number(f.paxCount)) || 1));
  return withAutoCommissionTourLeader({ ...f, paxSourceKey: key, paxForms: resizePaxList(sameSource ? f.paxForms : [], n) });
}

/** How many pax this extra sale is for. */
export function paxServedCount(f: ExtraSaleFormState): number {
  if (f.booking) return f.booking.pax.length > 0 ? f.selectedPaxIds.length : Math.max(1, f.booking.paxSize || 1);
  return f.paxForms.length;
}

/** What the extra sale comes to: price × pax for a per-person price, else the price as typed. */
export function computeTotal(f: ExtraSaleFormState): number {
  const price = Number(f.price);
  if (!Number.isFinite(price) || price <= 0) return 0;
  const raw = f.priceBasis === "per_person" ? price * paxServedCount(f) : price;
  return Math.round(raw * 100) / 100;
}

/** "USD 1,250.00" */
export function money(n: number, currency: string): string {
  return `${currency} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** What is still missing on step 2 (empty when the user may proceed). */
export function validateStepTwo(f: ExtraSaleFormState): string[] {
  const missing: string[] = [];
  if (f.booking) {
    if (f.booking.pax.length > 0 && f.selectedPaxIds.length === 0) missing.push("Assign this service to at least one pax");
  } else {
    f.paxForms.forEach((p, i) => {
      if (!(p.paxName ?? "").trim()) missing.push(`Pax ${p.label || i + 1}: first name`);
    });
  }
  // Allowance payable is a person's name (free text) — only the commission amount has to be a number.
  const commission = Number(f.commissionPayable);
  if (f.commissionPayable.trim() && !(commission >= 0 && commission <= 1_000_000_000)) {
    missing.push("Commission payable (a number, 0 or more)");
  }
  return missing;
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 (review & book)
// ─────────────────────────────────────────────────────────────────────────────

/** An optional amount box → a number with 2 decimals, or nothing when it was left empty. */
function optionalAmount(text: string): number | undefined {
  return text.trim() ? Math.round(Number(text) * 100) / 100 : undefined;
}

/** The request body for POST /extra-sales. Booking details are re-read by the server; only the choices are sent. */
export function buildCreatePayload(f: ExtraSaleFormState): CreateExtraSalePayload {
  const payload: CreateExtraSalePayload = {
    year: f.year,
    brandId: f.brandId,
    serviceDate: f.serviceDate,
    paxGroupName: f.paxGroupName.trim(),
    fileNumber: f.fileNumber.trim() || undefined,
    agentName: f.agentName.trim() || undefined,
    tourLeader: f.tourLeader,
    paxCount: f.paxCount.trim() ? Number(f.paxCount) : undefined,
    serviceItems: f.serviceItems,
    serviceDays: f.serviceDays,
    priceBasis: f.priceBasis,
    currency: f.currency,
    price: Math.round(Number(f.price) * 100) / 100,
    review: f.review.trim() || undefined,
    paymentCollectionBy: f.paymentCollectionBy.trim() || undefined,
    allowancePayable: f.allowancePayable.trim() || undefined,
    allowancePaidDate: f.allowancePaidDate || undefined,
    commissionPayable: optionalAmount(f.commissionPayable),
    commissionPayableDate: f.commissionPayableDate || undefined,
    commissionTourLeader: f.commissionTourLeader || undefined,
  };
  if (f.booking) {
    payload.bookingId = f.booking.id;
    payload.selectedPaxIds = f.selectedPaxIds;
  } else {
    payload.paxList = f.paxForms as unknown as Record<string, unknown>[];
  }
  return payload;
}

/** The names of the pax this extra sale is for (for the review). */
export function servedPaxNames(f: ExtraSaleFormState): string[] {
  if (f.booking) {
    return f.booking.pax.filter((p) => f.selectedPaxIds.includes(p.id)).map((p) => p.name);
  }
  return f.paxForms.map((p) => (p.paxName ?? "").trim()).filter(Boolean);
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification (Super Admin): open a saved extra sale in the same form
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Turns a SAVED extra sale back into the form's state, so the Super Admin can look at it step by step in the very form it was
 * created in. `booking` is the QT booking it is linked to (null when it has none, or when that booking can no longer be read).
 */
export function formFromExtraSale(sale: ExtraSale, booking: ExtraSaleBookingDetail | null): ExtraSaleFormState {
  const base = emptyFormState();
  const saved = (Array.isArray(sale.paxList) ? sale.paxList : []) as Record<string, unknown>[];
  const date = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : "");

  // Booking-linked: the saved pax carry the booking pax ids. Otherwise they are the pax forms typed in step 2
  // (a pax of a booking that can no longer be read is shown as a form too, using the name it was saved with).
  const selectedPaxIds = booking ? saved.map((p) => String(p.id ?? "")).filter(Boolean) : [];
  const paxForms = booking
    ? []
    : (saved.map((p) => ({ ...p, paxName: String(p.paxName ?? p.name ?? "") })) as unknown as BookingPaxDetail[]);

  return {
    ...base,
    year: sale.year,
    qtQuery: sale.qtNumber ?? "",
    booking,
    brandId: sale.brandId ?? "",
    serviceDate: date(sale.serviceDate),
    paxGroupName: sale.paxGroupName ?? "",
    fileNumber: sale.fileNumber ?? "",
    agentName: sale.agentName ?? "",
    tourLeader: sale.tourLeader?.trim() || NO_TOUR_LEADER,
    // Without a booking the number of forms follows the pax count, so it has to be the number of saved pax.
    paxCount: booking ? (sale.paxCount != null ? String(sale.paxCount) : "") : String(Math.max(1, saved.length)),
    serviceItems: Array.isArray(sale.serviceItems) ? sale.serviceItems : [],
    serviceDays: (Array.isArray(sale.serviceDays) ? sale.serviceDays : []) as ItineraryDay[],
    priceBasis: sale.priceBasis,
    currency: sale.currency === "NPR" ? "NPR" : "USD",
    price: sale.unitPrice != null ? String(sale.unitPrice) : "",
    review: sale.review ?? "",
    paxSourceKey: booking?.id ?? "manual",
    selectedPaxIds,
    paxForms,
    paymentCollectionBy: sale.paymentCollectionBy ?? "",
    allowancePayable: sale.allowancePayable ?? "",
    allowancePaidDate: date(sale.allowancePaidDate),
    commissionPayable: sale.commissionPayable != null ? String(sale.commissionPayable) : "",
    commissionPayableDate: date(sale.commissionPayableDate),
    commissionTourLeader: sale.commissionTourLeader ?? "",
    // What was saved is shown as saved — step 1 must not overwrite it.
    commissionTourLeaderTouched: true,
  };
}