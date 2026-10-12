"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Loader2, Search, ChevronDown, Truck, Building2, Ticket, ShieldCheck,
  Calendar, Users, RefreshCw, AlertTriangle, LayoutGrid, Mail, X, CheckCircle2,
  UserRound, Compass, ClipboardList, CalendarDays, Inbox, MessageSquare,
} from "lucide-react";
import {
  departmentDashboardApi,
  DepartmentDashboardResponse,
  DepartmentSummary,
  BookingContext,
  DashboardItem,
  DashboardVendorSummary,
  TransportDashboardItem,
  HotelDashboardItem,
  PermitDashboardItem,
  TicketingDashboardItem,
  GuideDashboardItem,
  ActivitySupplierDashboardItem,
  BookingStatusValue,
  DashboardLineStatus,
  DashboardRequest,
} from "@/lib/api/departmentDashboardApi";
import { myTasksApi, taskHref, type MyTask } from "@/lib/api/myTaskApi";
import { isTaskSection, sectionTaskHeadline, TASK_SECTION_LABEL } from "@/lib/task-sections";
import { emailTemplateApi } from "@/lib/api/emailApi";
import type { EmailTemplate } from "@/app/types/email";
import { InhouseVehicleExpiryAlerts } from "@/components/InhouseVehicleExpiryAlerts";
import { FinalEmailDuePanel } from "./FInalEmailDuePanel";
import { VendorInvoiceQueuePanel } from "./VendorInvoiceQueuePanel";
import { TicketingTtlDuePanel } from "./TicketingTtlDuePanel";
import { bookingTicketingApi, SECTOR_CLASS_LABEL, type TicketingLineState } from "@/lib/api/bookingTicketingApi";
import { VendorResponseControl } from "@/app/(dashboard)/bookings/components/VendorResponseControl";

// CKEditor touches `window` on mount — must be client-only, no SSR. This is
// the same shared editor used by the itinerary Send Email modal and the
// email template editor, so the grammar checker (red-underline mistakes +
// one-click suggestions) and AI autocomplete already wired up there light
// up here too instead of being rebuilt a second time.
const RichTextEditor = dynamic(
  () => import("@/app/(dashboard)/bookings/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div style={{ minHeight: 200, display: "flex", alignItems: "center", justifyContent: "center", color: "#94A3B8", fontSize: 12, border: "1.5px solid #E2E8F0", borderRadius: 10 }}>
        Loading editor…
      </div>
    ),
  },
);

/** Templates saved as "vendor" (plus any "general" ones) — see EmailTemplateService#findAll. */
const TEMPLATE_CATEGORY = "vendor";

// ─────────────────────────────────────────────────────────────────────────────
// Department visual metadata — falls back to a generic icon/color for any
// department not in this list (dashboard still works, just looks generic).
// ─────────────────────────────────────────────────────────────────────────────

const DEPT_META: Record<string, { icon: React.ElementType; color: string }> = {
  TRANSPORT: { icon: Truck,       color: "#3B82F6" },
  HOTEL:     { icon: Building2,   color: "#8B5CF6" },
  TICKETING: { icon: Ticket,      color: "#F59E0B" },
  PERMIT:    { icon: ShieldCheck, color: "#10B981" },
  GUIDE:     { icon: UserRound,   color: "#0EA5E9" },
  ACTIVITY_SUPPLIER: { icon: Compass, color: "#DB2777" },
};

function deptMeta(code?: string | null) {
  return (code && DEPT_META[code.toUpperCase()]) || { icon: LayoutGrid, color: "#64748B" };
}

// Departments whose line items carry a vendor — these are the ones that get
// the select-and-email UI. Permit is service-based and Guide is an internal
// service — neither is vendor-based.
const VENDOR_BACKED_CODES = new Set(["TRANSPORT", "HOTEL", "TICKETING", "ACTIVITY_SUPPLIER"]);

// ─────────────────────────────────────────────────────────────────────────────
// Small shared bits
// ─────────────────────────────────────────────────────────────────────────────

function StatCard({ label, value, Icon, color }: { label: string; value: string; Icon: React.ElementType; color: string }) {
  return (
    <div style={{ background: "#fff", borderRadius: 14, padding: "14px 16px", border: "1px solid #F1F5F9" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={13} color={color} />
        </div>
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: "#0F172A" }}>{value}</div>
    </div>
  );
}

function Th({ children, colSpan, rowSpan, center }: { children: React.ReactNode; colSpan?: number; rowSpan?: number; center?: boolean }) {
  return (
    <th
      colSpan={colSpan}
      rowSpan={rowSpan}
      style={{
        textAlign: center ? "center" : "left",
        padding: "8px 12px",
        fontSize: 10,
        fontWeight: 700,
        color: "#94A3B8",
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        borderBottom: "1px solid #F1F5F9",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </th>
  );
}

function Td({ children, bold }: { children: React.ReactNode; bold?: boolean }) {
  return (
    <td style={{ padding: "10px 12px", fontSize: 12.5, color: bold ? "#0F172A" : "#475569", fontWeight: bold ? 700 : 500, borderBottom: "1px solid #F8FAFC", verticalAlign: "top" }}>
      {children}
    </td>
  );
}

/** Colors shared by the read-only chip and the inline editable dropdown below. */
const STATUS_STYLE: Record<string, { bg: string; text: string }> = {
  draft:          { bg: "#F1F5F9", text: "#64748B" },
  tentative:      { bg: "#FFFBEB", text: "#D97706" },
  pending:        { bg: "#FFFBEB", text: "#D97706" },
  confirmed:      { bg: "#F0FDF4", text: "#16A34A" },
  partially_paid: { bg: "#ECFEFF", text: "#0891B2" },
  fully_paid:     { bg: "#EFF6FF", text: "#2563EB" },
  in_progress:    { bg: "#FDF4FF", text: "#A21CAF" },
  progress:       { bg: "#FDF4FF", text: "#A21CAF" },
  completed:      { bg: "#EEF2FF", text: "#4F46E5" },
  cancelled:      { bg: "#FEF2F2", text: "#DC2626" },
  not_available:  { bg: "#FFF7ED", text: "#EA580C" },
  wait_listed:    { bg: "#FFFBEB", text: "#B45309" },
};

/** Keep option list/labels in sync with BookingStatus in booking.entity.ts. */
const STATUS_OPTIONS: { value: BookingStatusValue; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "tentative", label: "Tentative" },
  { value: "confirmed", label: "Confirmed" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "fully_paid", label: "Fully Paid" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

/**
 * The only options a single row's Status dropdown offers. These are stored
 * per row (see lineKey) — they are NOT the booking's own status, which is
 * what STATUS_OPTIONS above (used by the Bookings panel chip) describes.
 */
const LINE_STATUS_OPTIONS: { value: DashboardLineStatus; label: string }[] = [
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "not_available", label: "Not Available" },
  { value: "wait_listed", label: "Waitlisted" },
];

function statusLabel(status: string) {
  return (
    STATUS_OPTIONS.find((o) => o.value === status?.toLowerCase())?.label ??
    LINE_STATUS_OPTIONS.find((o) => o.value === status?.toLowerCase())?.label ??
    status ??
    "—"
  );
}

function StatusChip({ status }: { status: string }) {
  const m = STATUS_STYLE[status?.toLowerCase()] ?? { bg: "#F1F5F9", text: "#64748B" };
  return (
    <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 20, background: m.bg, color: m.text, fontSize: 10.5, fontWeight: 700 }}>
      {statusLabel(status) || "—"}
    </span>
  );
}

/**
 * Editable "Status" cell used in every department table — a colored select
 * styled to look like the StatusChip above, but that PATCHes
 * /department-dashboard/bookings/:bookingId/line-status on change. It only
 * ever changes THIS row (identified by lineKey), never the booking's other
 * rows. Optimistic: flips immediately, rolls back if the request fails.
 */
function StatusCell({
  bookingId, lineKey, status, onStatusChange,
}: {
  bookingId: string;
  lineKey: string;
  status: string;
  onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>;
}) {
  const [localStatus, setLocalStatus] = useState(status);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setLocalStatus(status); }, [status]);

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as DashboardLineStatus;
    const previous = localStatus;
    setLocalStatus(next);
    setSaving(true);
    try {
      await onStatusChange(bookingId, lineKey, next);
    } catch {
      setLocalStatus(previous);
    } finally {
      setSaving(false);
    }
  };

  const m = STATUS_STYLE[localStatus?.toLowerCase()] ?? { bg: "#F1F5F9", text: "#64748B" };

  return (
    <Td>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ position: "relative", display: "inline-flex", alignItems: "center" }}
      >
        <select
          value={localStatus}
          onChange={handleChange}
          disabled={saving}
          title="Change status of this row"
          style={{
            appearance: "none",
            WebkitAppearance: "none",
            padding: "3px 22px 3px 10px",
            borderRadius: 20,
            border: "none",
            background: m.bg,
            color: m.text,
            fontSize: 10.5,
            fontWeight: 700,
            cursor: saving ? "wait" : "pointer",
            outline: "none",
            opacity: saving ? 0.7 : 1,
          }}
        >
          {/* Shown only while no status has been set on this row yet. */}
          {!localStatus && (
            <option value="" disabled style={{ color: "#94A3B8", background: "#fff", fontWeight: 500 }}>
              Set status
            </option>
          )}
          {LINE_STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value} style={{ color: "#0F172A", background: "#fff", fontWeight: 500 }}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={11} color={m.text} style={{ position: "absolute", right: 6, pointerEvents: "none" }} />
      </div>
    </Td>
  );
}

function formatMoney(v: number, currency: string) {
  return `${currency} ${Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(d?: string | null) {
  if (!d) return "—";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return d;
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

/** The two "Travel Date" cells shared by every department table — arrival is the booking's travel start date, departure its end date. */
function TravelDateCells({ arrival, departure }: { arrival?: string | null; departure?: string | null }) {
  return (
    <>
      <Td>{formatDate(arrival)}</Td>
      <Td>{formatDate(departure)}</Td>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Service date + "not confirmed yet" alert — used by the Transport and
// Ticketing tables. A line's service date is the day of the trip it belongs
// to (booking start date + Day N − 1), i.e. the date the transfer / flight
// actually has to be arranged for — not the booking file's own travel date.
// ─────────────────────────────────────────────────────────────────────────────

/** Start flagging unconfirmed services this many days before the service date. */
const SERVICE_ALERT_DAYS = 5;

/** Statuses that mean the service is locked in — no alert needed. */
const SERVICE_CONFIRMED_STATUSES = new Set(["confirmed", "partially_paid", "fully_paid", "in_progress", "completed"]);

/** "YYYY-MM-DD" → local-midnight Date (avoids the UTC off-by-one you get from new Date("YYYY-MM-DD")). */
function parseYmd(d?: string | null): Date | null {
  if (!d) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Booking start date + (dayNumber − 1) days, as a Date. Null when the booking has no start date. */
function serviceDateOf(arrival?: string | null, dayNumber?: number | null): Date | null {
  const start = parseYmd(arrival);
  if (!start) return null;
  const offset = Math.max((dayNumber ?? 1) - 1, 0);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
}

interface ServiceAlert {
  level: "overdue" | "soon";
  label: string;
}

/** Whole days from today until the service date (negative = already passed). */
function daysUntilDate(date: Date): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - today.getTime()) / 86_400_000);
}

/** Alert when the service isn't confirmed and is within SERVICE_ALERT_DAYS of its date (or already past it). */
function getServiceAlert(date: Date | null, status: string): ServiceAlert | null {
  if (!date) return null;
  const s = status?.toLowerCase();
  if (s === "cancelled" || SERVICE_CONFIRMED_STATUSES.has(s)) return null;
  const days = daysUntilDate(date);
  if (days < 0) return { level: "overdue", label: `Overdue by ${-days} day${days === -1 ? "" : "s"}` };
  if (days === 0) return { level: "soon", label: "Due today" };
  if (days <= SERVICE_ALERT_DAYS) return { level: "soon", label: `Due in ${days} day${days === 1 ? "" : "s"}` };
  return null;
}

const SERVICE_ALERT_STYLE: Record<ServiceAlert["level"], { bg: string; text: string; border: string }> = {
  overdue: { bg: "#FEF2F2", text: "#DC2626", border: "#FECACA" },
  soon:    { bg: "#FFFBEB", text: "#D97706", border: "#FDE68A" },
};

/** The "Service Date" cell: the date the service is needed on, plus an alert chip while it's still unconfirmed and close. */
function ServiceDateCell({ arrival, dayNumber, status }: { arrival?: string | null; dayNumber?: number | null; status: string }) {
  const date = serviceDateOf(arrival, dayNumber);
  const alert = getServiceAlert(date, status);
  const c = alert ? SERVICE_ALERT_STYLE[alert.level] : null;
  return (
    <Td>
      <div style={{ whiteSpace: "nowrap" }}>{date ? date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "—"}</div>
      {alert && c && (
        <span
          title={`Not confirmed yet — needs to be booked for this date (alerts start ${SERVICE_ALERT_DAYS} days before)`}
          style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, padding: "2px 8px", borderRadius: 20, background: c.bg, color: c.text, border: `1px solid ${c.border}`, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}
        >
          <AlertTriangle size={10} /> {alert.label}
        </span>
      )}
    </Td>
  );
}

/** Summary strip above a table: how many unconfirmed services are overdue / coming up within the alert window. */
function ServiceAlertBanner({ items, noun }: { items: { departureDate: string | null; dayNumber: number; status: string }[]; noun: string }) {
  let overdue = 0;
  let soon = 0;
  items.forEach((it) => {
    const a = getServiceAlert(serviceDateOf(it.departureDate, it.dayNumber), it.status);
    if (a?.level === "overdue") overdue++;
    else if (a?.level === "soon") soon++;
  });
  if (overdue === 0 && soon === 0) return null;
  const c = overdue > 0 ? SERVICE_ALERT_STYLE.overdue : SERVICE_ALERT_STYLE.soon;
  const parts: string[] = [];
  if (overdue > 0) parts.push(`${overdue} overdue`);
  if (soon > 0) parts.push(`${soon} due within ${SERVICE_ALERT_DAYS} days`);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 12, background: c.bg, border: `1px solid ${c.border}`, color: c.text, fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>
      <AlertTriangle size={15} />
      <span>{parts.join(" · ")} — {noun} not yet confirmed. Confirm before the service date.</span>
    </div>
  );
}

/** Vendor name + contact line, shown under the vendor name in every vendor-backed table. */
function VendorCell({
  vendorName, vendorEmail, vendorSalesEmail, vendorPhone, extra,
}: {
  vendorName: string;
  vendorEmail?: string | null;
  vendorSalesEmail?: string | null;
  vendorPhone?: string | null;
  extra?: string;
}) {
  const email = vendorSalesEmail || vendorEmail;
  return (
    <div>
      <div style={{ fontWeight: 700, color: "#0F172A" }}>{vendorName}{extra ? ` · ${extra}` : ""}</div>
      {(email || vendorPhone) && (
        <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
          {email ?? "—"}{vendorPhone ? ` · ${vendorPhone}` : ""}
        </div>
      )}
    </div>
  );
}

/** Checkbox cell used to add/remove a row's vendor from the email-selection set. */
function VendorSelectCell({
  vendorId, selected, onToggle,
}: {
  vendorId: string | null;
  selected: Set<string>;
  onToggle: (vendorId: string) => void;
}) {
  if (!vendorId) return <Td>—</Td>;
  return (
    <Td>
      <input
        type="checkbox"
        checked={selected.has(vendorId)}
        onChange={() => onToggle(vendorId)}
        onClick={(e) => e.stopPropagation()}
        style={{ width: 15, height: 15, cursor: "pointer" }}
      />
    </Td>
  );
}

/**
 * Reservation: vendors are emailed one booking at a time, from that booking's Itinerary (Stay band →
 * "Email vendor"), never in bulk — so each row gets an Email button that opens exactly that spot.
 */
function EmailBookingCell({ bookingId, onEmail }: { bookingId: string; onEmail: (bookingId: string) => void }) {
  return (
    <Td>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onEmail(bookingId); }}
        title="Open this booking's Itinerary to email its vendors"
        style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 999, border: "1.5px solid #BFDBFE", background: "#EFF6FF", color: "#1D4ED8", fontSize: 11.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
      >
        <Mail size={12} /> Email
      </button>
    </Td>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-department tables — one component per supported department code so
// each renders exactly the fields relevant to that team, per the request
// that (e.g.) Transport never sees hotel/meal data and vice versa.
// ─────────────────────────────────────────────────────────────────────────────

function TransportTable({
  items, selected, onToggle, onStatusChange, onRowClick,
}: {
  items: TransportDashboardItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>;
  onRowClick: (bookingId: string) => void;
}) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th>Email</Th>
          <Th>Booking</Th><Th>Customer</Th>
          <Th>Service Date</Th>
          <Th>Day</Th>
          <Th>Vendor</Th><Th>Vehicle</Th><Th>Capacity</Th><Th>Reserved</Th>
          <Th>Total Price</Th><Th>Status</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => (
          <tr
            key={`${it.bookingId}-${i}`}
            onClick={() => onRowClick(it.bookingId)}
            title="View booking details"
            style={{ cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <VendorSelectCell vendorId={it.vendorId} selected={selected} onToggle={onToggle} />
            <Td bold>{it.bookingNumber}</Td>
            <Td>{it.customerName ?? "—"}</Td>
            <ServiceDateCell arrival={it.departureDate} dayNumber={it.dayNumber} status={it.status} />
            <Td>Day {it.dayNumber}</Td>
            <Td>
              <VendorCell
                vendorName={it.vendorName}
                vendorEmail={it.vendorEmail}
                vendorSalesEmail={it.vendorSalesEmail}
                vendorPhone={it.vendorPhone}
                extra={it.serviceName ?? undefined}
              />
            </Td>
            <Td>{it.vehicleTypeName ?? "—"}</Td>
            <Td>{it.capacity ?? "—"}</Td>
            <Td>{it.isReserved ? "Yes" : "No"}</Td>
            <Td bold>{formatMoney(it.exactNettPayable ?? it.totalPrice, it.currency)}</Td>
            <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sales requests (Reservation dashboard) — the request note, who sent it, the due
// date and the priority. Rows only exist on this dashboard because Sales pressed
// "Send request" on the Stay section of the booking's Itinerary table.
// ─────────────────────────────────────────────────────────────────────────────

const REQUEST_PRIORITY_STYLE: Record<string, { label: string; bg: string; text: string }> = {
  low:    { label: "Low",    bg: "#F1F5F9", text: "#64748B" },
  medium: { label: "Medium", bg: "#EFF6FF", text: "#2563EB" },
  high:   { label: "High",   bg: "#FFFBEB", text: "#B45309" },
  urgent: { label: "Urgent", bg: "#FFF1F2", text: "#E11D48" },
};

const requestIsOpen = (r: DashboardRequest) => r.taskStatus !== "done" && r.taskStatus !== "cancelled";

/** Status chip colours for a request that is open (On going / the vendor's answer). */
const REQUEST_STATUS_CHIP: Record<string, { label: string; bg: string; text: string }> = {
  todo:          { label: "To do",               bg: "#F1F5F9", text: "#64748B" },
  in_progress:   { label: "On going",            bg: "#EFF6FF", text: "#2563EB" },
  confirmed:     { label: "Confirmed",           bg: "#ECFDF5", text: "#059669" },
  waitlisted:    { label: "Waitlisted",          bg: "#FFFBEB", text: "#B45309" },
  not_confirmed: { label: "Not able to confirm", bg: "#FFF1F2", text: "#E11D48" },
};

/** Request note + "From <Sales person> · <date>". Extra requests on the same rows are summarised as "+N more". */
function RequestCell({
  requests, itineraryTitle, bookingId, onChanged,
}: {
  requests: DashboardRequest[];
  itineraryTitle?: string | null;
  bookingId: string;
  onChanged: () => void;
}) {
  const first = requests[0];
  if (!first) return <Td><span style={{ color: "#CBD5E1" }}>—</span></Td>;
  const more = requests.length - 1;
  return (
    <td style={{ padding: "10px 12px", fontSize: 12.5, borderBottom: "1px solid #F8FAFC", verticalAlign: "top", minWidth: 220, maxWidth: 300 }}>
      {itineraryTitle && (
        <div style={{ display: "inline-block", maxWidth: "100%", marginBottom: 4, padding: "1px 7px", borderRadius: 999, background: "#F5F3FF", color: "#6D28D9", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={itineraryTitle}>
          {itineraryTitle}
        </div>
      )}
      <div
        title={first.note ?? undefined}
        style={{ color: "#0F172A", fontWeight: 500, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}
      >
        {first.note || <span style={{ color: "#94A3B8" }}>No instruction given</span>}
      </div>
      <div style={{ marginTop: 3, fontSize: 11, color: "#94A3B8" }}>
        From <span style={{ color: "#64748B", fontWeight: 600 }}>{first.sentByName ?? "Sales"}</span> · {formatDate(first.sentAt)}
      </div>
      <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", gap: 4 }}>
        {!requestIsOpen(first) ? (
          <span style={{ padding: "1px 7px", borderRadius: 999, background: "#ECFDF5", color: "#059669", fontSize: 10.5, fontWeight: 700 }}>Resolved by Sales</span>
        ) : (
          <span style={{ padding: "1px 7px", borderRadius: 999, background: (REQUEST_STATUS_CHIP[first.taskStatus] ?? REQUEST_STATUS_CHIP.todo).bg, color: (REQUEST_STATUS_CHIP[first.taskStatus] ?? REQUEST_STATUS_CHIP.todo).text, fontSize: 10.5, fontWeight: 700 }}>
            {(REQUEST_STATUS_CHIP[first.taskStatus] ?? REQUEST_STATUS_CHIP.todo).label}
          </span>
        )}
        {more > 0 && (
          <span
            title={requests.slice(1).map((r) => `• ${r.sentByName ?? "Sales"}: ${r.note ?? "(no instruction)"}`).join("\n")}
            style={{ padding: "1px 7px", borderRadius: 999, background: "#F1F5F9", color: "#475569", fontSize: 10.5, fontWeight: 700, cursor: "help" }}
          >
            +{more} more request{more === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {/* Vendor's answer — Confirmed / Waitlisted / Not able to confirm — recorded by Reservation once the hotel replies. */}
      {requestIsOpen(first) && (
        <div style={{ marginTop: 6 }}>
          <VendorResponseControl bookingId={bookingId} taskId={first.taskId} status={first.taskStatus} variant="select" onChanged={onChanged} />
        </div>
      )}
    </td>
  );
}

/** Due date of the most pressing request — red once it has passed while the request is still open. */
function RequestDueCell({ request }: { request: DashboardRequest | null }) {
  const due = parseYmd(request?.dueDate);
  if (!request || !due) return <Td><span style={{ color: "#CBD5E1" }}>—</span></Td>;
  const days = daysUntilDate(due);
  const open = requestIsOpen(request);
  const late = open && days < 0;
  const soon = open && days >= 0 && days <= 2;
  return (
    <td style={{ padding: "10px 12px", fontSize: 12.5, borderBottom: "1px solid #F8FAFC", verticalAlign: "top", whiteSpace: "nowrap" }}>
      <div style={{ fontWeight: 600, color: late ? "#DC2626" : soon ? "#D97706" : "#475569" }}>{formatDate(request.dueDate)}</div>
      {late && <div style={{ fontSize: 10.5, fontWeight: 700, color: "#DC2626" }}>Overdue by {-days} day{days === -1 ? "" : "s"}</div>}
      {!late && soon && <div style={{ fontSize: 10.5, fontWeight: 700, color: "#D97706" }}>{days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`}</div>}
    </td>
  );
}

function RequestPriorityCell({ request }: { request: DashboardRequest | null }) {
  const meta = request ? REQUEST_PRIORITY_STYLE[request.priority] : null;
  if (!meta) return <Td><span style={{ color: "#CBD5E1" }}>—</span></Td>;
  return (
    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F8FAFC", verticalAlign: "top" }}>
      <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 999, background: meta.bg, color: meta.text, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>
        {meta.label}
      </span>
    </td>
  );
}

function HotelTable({
  items, onStatusChange, onRowClick, onEmailClick, onRequestChanged,
}: {
  items: HotelDashboardItem[];
  onRequestChanged: () => void;
  onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>;
  onRowClick: (bookingId: string) => void;
  onEmailClick: (bookingId: string) => void;
}) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th rowSpan={2}>Email</Th>
          <Th rowSpan={2}>Booking</Th><Th rowSpan={2}>Customer</Th>
          <Th rowSpan={2}>Request from Sales</Th><Th rowSpan={2}>Due</Th><Th rowSpan={2}>Priority</Th>
          <Th colSpan={2} center>Travel Date</Th>
          <Th rowSpan={2}>Check-in</Th><Th rowSpan={2}>Check-out</Th>
          <Th rowSpan={2}>Hotel / Lodge</Th><Th rowSpan={2}>Room Types</Th><Th rowSpan={2}>Meal Plan / Package</Th><Th rowSpan={2}>Add-ons</Th><Th rowSpan={2}>Nett Payable</Th><Th rowSpan={2}>Status</Th>
        </tr>
        <tr>
          <Th>Arrival</Th>
          <Th>Departure</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => (
          <tr
            key={`${it.bookingId}-${i}`}
            onClick={() => onRowClick(it.bookingId)}
            title="View booking details"
            style={{ cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <EmailBookingCell bookingId={it.bookingId} onEmail={onEmailClick} />
            <Td bold>{it.bookingNumber}</Td>
            <Td>{it.customerName ?? "—"}</Td>
            <RequestCell requests={it.requests ?? []} itineraryTitle={it.itineraryTitle} bookingId={it.bookingId} onChanged={onRequestChanged} />
            <RequestDueCell request={it.request} />
            <RequestPriorityCell request={it.request} />
            <TravelDateCells arrival={it.departureDate} departure={it.returnDate} />
            <Td>{it.checkIn ?? "—"}</Td>
            <Td>{it.checkOut ?? "—"}</Td>
            <Td>
              <VendorCell
                vendorName={it.vendorName}
                vendorEmail={it.vendorEmail}
                vendorSalesEmail={it.vendorSalesEmail}
                vendorPhone={it.vendorPhone}
              />
            </Td>
            <Td>
              {it.rooms.length === 0 ? "—" : it.rooms.map((r, ri) => (
                <div key={ri}>{r.roomTypeName} <span style={{ color: "#94A3B8" }}>(cap {r.capacity})</span></div>
              ))}
            </Td>
            <Td>
              {it.packages.length === 0
                ? <span style={{ color: "#CBD5E1" }}>Not set</span>
                : it.packages.map((p, pi) => (
                    <div key={pi}>
                      {p.name}
                      {p.duration ? <span style={{ color: "#94A3B8" }}> ({p.duration})</span> : null}
                    </div>
                  ))}
            </Td>
            <Td>
              {it.addOns.length === 0
                ? <span style={{ color: "#CBD5E1" }}>—</span>
                : it.addOns.join(", ")}
            </Td>
            <Td bold>{formatMoney(it.exactNettPayable ?? it.rooms.reduce((s, r) => s + (r.nettPayable || 0), 0), it.currency)}</Td>
            <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PermitTable({
  items, onStatusChange, onRowClick,
}: { items: PermitDashboardItem[]; onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>; onRowClick: (bookingId: string) => void }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th rowSpan={2}>Booking</Th><Th rowSpan={2}>Customer</Th>
          <Th colSpan={2} center>Travel Date</Th>
          <Th rowSpan={2}>Day</Th>
          <Th rowSpan={2}>Service</Th><Th rowSpan={2}>Permit</Th><Th rowSpan={2}>Total (NPR)</Th><Th rowSpan={2}>Total (USD)</Th><Th rowSpan={2}>Status</Th>
        </tr>
        <tr>
          <Th>Arrival</Th>
          <Th>Departure</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => (
          <tr
            key={`${it.bookingId}-${i}`}
            onClick={() => onRowClick(it.bookingId)}
            title="View booking details"
            style={{ cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <Td bold>{it.bookingNumber}</Td>
            <Td>{it.customerName ?? "—"}</Td>
            <TravelDateCells arrival={it.departureDate} departure={it.returnDate} />
            <Td>Day {it.dayNumber}</Td>
            <Td>{it.serviceName}</Td>
            <Td>{it.permitName ?? "—"}</Td>
            <Td>{(it.exactTotalNpr ?? it.totalNpr) ? `NPR ${(it.exactTotalNpr ?? it.totalNpr).toLocaleString()}` : "—"}</Td>
            <Td>{(it.exactTotalUsd ?? it.totalUsd) ? `USD ${(it.exactTotalUsd ?? it.totalUsd).toLocaleString()}` : "—"}</Td>
            <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "21 Nov 2026, 14:30" in Nepal time. */
const fmtTtl = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kathmandu",
  });

function TicketingTable({
  items, selected, onToggle, onStatusChange, onRowClick,
}: {
  items: TicketingDashboardItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>;
  onRowClick: (bookingId: string) => void;
}) {
  // PNR / time limit / airline-email state of every flight line on this page (one request, no fares).
  const bookingIds = useMemo(() => [...new Set(items.map((i) => i.bookingId))], [items]);
  const { data: states = [] } = useQuery({
    queryKey: ["ticketing-line-states", bookingIds.join(",")],
    queryFn: () => bookingTicketingApi.lines(bookingIds),
    enabled: bookingIds.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  const stateOf = useMemo(() => {
    const m = new Map<string, TicketingLineState>();
    states.forEach((st) => m.set(`${st.bookingId}|${st.lineKey}`, st));
    return m;
  }, [states]);

  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th>Email</Th>
          <Th>Booking</Th><Th>Customer</Th>
          <Th>Flight Date</Th>
          <Th>Airline</Th><Th>Sector</Th><Th>Flight No.</Th><Th>Selling Price</Th>
          <Th>PNR</Th><Th>Time Limit</Th><Th>Airline Email</Th>
          <Th>Status</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => {
          const st = stateOf.get(`${it.bookingId}|${it.lineKey}`);
          const days = st?.daysToTtl ?? null;
          const open = !!st?.ticketingTimeLimit && !st?.ticketedAt;
          const urgent = open && days !== null && days <= 5;
          return (
            <tr
              key={`${it.bookingId}-${i}`}
              onClick={() => onRowClick(it.bookingId)}
              title="View booking details"
              style={{ cursor: "pointer" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              <VendorSelectCell vendorId={it.vendorId} selected={selected} onToggle={onToggle} />
              <Td bold>{it.bookingNumber}</Td>
              <Td>{it.customerName ?? "—"}</Td>
              <ServiceDateCell arrival={it.departureDate} dayNumber={it.dayNumber} status={it.status} />
              <Td>
                <VendorCell
                  vendorName={it.vendorName}
                  vendorEmail={it.vendorEmail}
                  vendorSalesEmail={it.vendorSalesEmail}
                  vendorPhone={it.vendorPhone}
                />
              </Td>
              <Td>
                {it.sectorName ?? "—"}
                {st && st.sectorClass !== "other" && (
                  <div style={{ marginTop: 3, fontSize: 10, fontWeight: 700, color: st.sectorClass === "stol" ? "#C2410C" : "#0369A1" }}>
                    {SECTOR_CLASS_LABEL[st.sectorClass]}
                  </div>
                )}
              </Td>
              <Td>{it.flightNumber ?? "—"}</Td>
              <Td bold>{formatMoney(it.exactNettPayable ?? it.sellingPrice, it.currency)}</Td>
              <Td bold>{st?.pnr ?? <span style={{ color: "#CBD5E1", fontWeight: 500 }}>—</span>}</Td>
              <Td>
                {st?.ticketingTimeLimit ? (
                  <div>
                    <div style={{ whiteSpace: "nowrap" }}>{fmtTtl(st.ticketingTimeLimit)}</div>
                    {st.ticketedAt ? (
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#059669" }}>Ticketed</div>
                    ) : days !== null ? (
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: urgent ? "#DC2626" : "#64748B" }}>
                        {days < 0 ? `Overdue by ${Math.abs(days)}d` : days === 0 ? "Due today" : `${days} day${days === 1 ? "" : "s"} left`}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <span style={{ color: "#CBD5E1" }}>—</span>
                )}
              </Td>
              <Td>
                {!st ? (
                  <span style={{ color: "#CBD5E1" }}>—</span>
                ) : !st.requiresEmail ? (
                  <span style={{ fontSize: 11, color: "#94A3B8" }}>Not required</span>
                ) : st.emailSentAt ? (
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#059669" }}>
                    Sent {new Date(st.emailSentAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Asia/Kathmandu" })}
                  </span>
                ) : (
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#B45309" }}>To send</span>
                )}
              </Td>
              <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function GuideTable({
  items, onStatusChange, onRowClick,
}: { items: GuideDashboardItem[]; onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>; onRowClick: (bookingId: string) => void }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th rowSpan={2}>Booking</Th><Th rowSpan={2}>Customer</Th>
          <Th colSpan={2} center>Travel Date</Th>
          <Th rowSpan={2}>Day</Th>
          <Th rowSpan={2}>Guide Service</Th><Th rowSpan={2}>Role</Th><Th rowSpan={2}>Total Price</Th><Th rowSpan={2}>Per Person</Th><Th rowSpan={2}>Status</Th>
        </tr>
        <tr>
          <Th>Arrival</Th>
          <Th>Departure</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => (
          <tr
            key={`${it.bookingId}-${i}`}
            onClick={() => onRowClick(it.bookingId)}
            title="View booking details"
            style={{ cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <Td bold>{it.bookingNumber}</Td>
            <Td>{it.customerName ?? "—"}</Td>
            <TravelDateCells arrival={it.departureDate} departure={it.returnDate} />
            <Td>Day {it.dayNumber}</Td>
            <Td>{it.serviceName}</Td>
            <Td>{it.roleName ?? "—"}</Td>
            <Td bold>{formatMoney(it.exactNettPayable ?? it.totalPrice, it.currency)}</Td>
            <Td>{it.perPersonPrice != null ? formatMoney(it.perPersonPrice, it.currency) : "—"}</Td>
            <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ActivitySupplierTable({
  items, selected, onToggle, onStatusChange, onRowClick,
}: {
  items: ActivitySupplierDashboardItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onStatusChange: (bookingId: string, lineKey: string, next: DashboardLineStatus) => Promise<void>;
  onRowClick: (bookingId: string) => void;
}) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <Th rowSpan={2}>Email</Th>
          <Th rowSpan={2}>Booking</Th><Th rowSpan={2}>Customer</Th>
          <Th colSpan={2} center>Travel Date</Th>
          <Th rowSpan={2}>Day</Th>
          <Th rowSpan={2}>Supplier</Th><Th rowSpan={2}>Activity</Th><Th rowSpan={2}>Total (USD)</Th><Th rowSpan={2}>Status</Th>
        </tr>
        <tr>
          <Th>Arrival</Th>
          <Th>Departure</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((it, i) => (
          <tr
            key={`${it.bookingId}-${i}`}
            onClick={() => onRowClick(it.bookingId)}
            title="View booking details"
            style={{ cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <VendorSelectCell vendorId={it.vendorId} selected={selected} onToggle={onToggle} />
            <Td bold>{it.bookingNumber}</Td>
            <Td>{it.customerName ?? "—"}</Td>
            <TravelDateCells arrival={it.departureDate} departure={it.returnDate} />
            <Td>Day {it.dayNumber}</Td>
            <Td>
              <VendorCell
                vendorName={it.vendorName}
                vendorEmail={it.vendorEmail}
                vendorSalesEmail={it.vendorSalesEmail}
                vendorPhone={it.vendorPhone}
              />
            </Td>
            <Td>{it.activityName ?? "—"}</Td>
            <Td bold>{formatMoney(it.exactNettPayable ?? it.totalUsd, it.currency)}</Td>
            <StatusCell bookingId={it.bookingId} lineKey={it.lineKey} status={it.status} onStatusChange={onStatusChange} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sorting — every booking table on this page (and the Bookings panel) is
// ordered by booking arrival date, earliest first. Rows without a usable
// date sink to the bottom.
// ─────────────────────────────────────────────────────────────────────────────

function arrivalTime(d?: string | null): number {
  const t = d ? new Date(d).getTime() : NaN;
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

/** Arrival date → booking number → day, so a booking's own rows stay together and in day order. */
function compareByArrival(a: BookingContext, b: BookingContext): number {
  const byDate = arrivalTime(a.departureDate) - arrivalTime(b.departureDate);
  if (byDate !== 0) return byDate;
  const byNumber = (a.bookingNumber ?? "").localeCompare(b.bookingNumber ?? "");
  if (byNumber !== 0) return byNumber;
  return (a.dayNumber ?? 0) - (b.dayNumber ?? 0);
}

// ─────────────────────────────────────────────────────────────────────────────
// Top panels — Bookings (left) and My Tasks (right)
// ─────────────────────────────────────────────────────────────────────────────

function PanelCard({
  title, Icon, color, count, action, children,
}: {
  title: string;
  Icon: React.ElementType;
  color: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #F1F5F9", display: "flex", flexDirection: "column", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid #F1F5F9" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 26, height: 26, borderRadius: 8, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon size={13} color={color} />
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>{title}</span>
          {count != null && (
            <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", background: "#F1F5F9", borderRadius: 20, padding: "1px 8px" }}>{count}</span>
          )}
        </div>
        {action}
      </div>
      <div style={{ maxHeight: 320, overflowY: "auto" }}>{children}</div>
    </div>
  );
}

function PanelEmpty({ Icon, text }: { Icon: React.ElementType; text: string }) {
  return (
    <div style={{ textAlign: "center", padding: "36px 16px", color: "#94A3B8" }}>
      <Icon size={26} style={{ marginBottom: 8, opacity: 0.35 }} />
      <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B" }}>{text}</div>
    </div>
  );
}

interface BookingPanelRow {
  bookingId: string;
  bookingNumber: string;
  arrival: string | null;
  status: string;
}

/** Left panel — one row per booking: arrival date, QT (booking number) and status. */
function BookingsPanel({
  bookings, loading, onRowClick,
}: {
  bookings: BookingPanelRow[];
  loading: boolean;
  onRowClick: (bookingId: string) => void;
}) {
  return (
    <PanelCard title="Bookings" Icon={CalendarDays} color="#3B82F6" count={bookings.length}>
      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "36px 0" }}>
          <Loader2 size={20} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        </div>
      ) : bookings.length === 0 ? (
        <PanelEmpty Icon={CalendarDays} text="No bookings to show" />
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["Date", "QT", "Status"].map((h) => (
                <th
                  key={h}
                  style={{ position: "sticky", top: 0, background: "#fff", textAlign: "left", padding: "8px 16px", fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #F1F5F9" }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <tr
                key={b.bookingId}
                onClick={() => onRowClick(b.bookingId)}
                title="View booking details"
                style={{ cursor: "pointer" }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#F8FAFC"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                <td style={{ padding: "9px 16px", fontSize: 12.5, color: "#475569", fontWeight: 500, borderBottom: "1px solid #F8FAFC", whiteSpace: "nowrap" }}>{formatDate(b.arrival)}</td>
                <td style={{ padding: "9px 16px", fontSize: 12.5, color: "#0F172A", fontWeight: 700, borderBottom: "1px solid #F8FAFC" }}>{b.bookingNumber}</td>
                <td style={{ padding: "9px 16px", borderBottom: "1px solid #F8FAFC" }}><StatusChip status={b.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PanelCard>
  );
}

const TASK_STATUS: Record<string, { label: string; bg: string; text: string }> = {
  todo:        { label: "To do",       bg: "#F1F5F9", text: "#64748B" },
  in_progress: { label: "On going",    bg: "#EFF6FF", text: "#2563EB" },
  confirmed:   { label: "Confirmed",   bg: "#ECFDF5", text: "#059669" },
  waitlisted:  { label: "Waitlisted",  bg: "#FFFBEB", text: "#B45309" },
  not_confirmed: { label: "Not able to confirm", bg: "#FFF1F2", text: "#E11D48" },
  done:        { label: "Resolved",    bg: "#ECFDF5", text: "#059669" },
  cancelled:   { label: "Cancelled",   bg: "#F1F5F9", text: "#94A3B8" },
};

const TASK_PRIORITY: Record<string, { label: string; bg: string; text: string }> = {
  low:    { label: "Low",    bg: "#F1F5F9", text: "#64748B" },
  medium: { label: "Medium", bg: "#EFF6FF", text: "#2563EB" },
  high:   { label: "High",   bg: "#FFFBEB", text: "#B45309" },
  urgent: { label: "Urgent", bg: "#FFF1F2", text: "#E11D48" },
};

const TASK_RELATION: Record<MyTask["relation"], string> = {
  assigned_to_me: "Assigned to you",
  assigned_by_me: "Created by you",
  both: "Created by & assigned to you",
};

const isOpenTask = (t: MyTask) => t.status !== "done" && t.status !== "cancelled";

function TaskPill({ meta }: { meta: { label: string; bg: string; text: string } }) {
  return (
    <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 20, background: meta.bg, color: meta.text, fontSize: 10.5, fontWeight: 700 }}>
      {meta.label}
    </span>
  );
}

/** Right panel — every task the signed-in user created or is assigned to (same data as the My Tasks page). */
function TasksPanel() {
  const { data: tasks = [], isLoading, isError } = useQuery({
    queryKey: ["my-tasks", "list"],
    queryFn: () => myTasksApi.list(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  // Needs-attention first: new activity, then open tasks, then newest.
  const sorted = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
        const ao = isOpenTask(a), bo = isOpenTask(b);
        if (ao !== bo) return ao ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [tasks],
  );

  const openCount = useMemo(() => tasks.filter(isOpenTask).length, [tasks]);

  return (
    <PanelCard
      title="My Tasks"
      Icon={ClipboardList}
      color="#F97316"
      count={openCount}
      action={
        <Link href="/my-tasks" style={{ fontSize: 12, fontWeight: 600, color: "#3B82F6", textDecoration: "none" }}>
          View all
        </Link>
      }
    >
      {isLoading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "36px 0" }}>
          <Loader2 size={20} color="#F97316" style={{ animation: "spin 1s linear infinite" }} />
        </div>
      ) : isError ? (
        <PanelEmpty Icon={AlertTriangle} text="Couldn't load your tasks" />
      ) : sorted.length === 0 ? (
        <PanelEmpty Icon={Inbox} text="No tasks assigned to you, your department, or created by you" />
      ) : (
        <div>
          {sorted.map((t) => {
            const bookingLabel = [t.bookingNumber, t.customerName].filter(Boolean).join(" — ") || "Booking";
            // "Assign Task" from the booking's Itinerary table → "You have a new task for booking file …"
            // (clicking it opens that booking's Itinerary tab at the exact section).
            const section = isTaskSection(t.section) ? t.section : null;
            const sentByMe = t.relation === "assigned_by_me";
            const headline = section
              ? sentByMe
                ? `You assigned a ${TASK_SECTION_LABEL[section]} task for booking file ${t.bookingNumber ?? "—"}`
                : sectionTaskHeadline(t.bookingNumber)
              : t.title || "Task";
            return (
              <Link
                key={t.id}
                href={taskHref(t)}
                prefetch={false}
                style={{ display: "block", padding: "10px 16px", borderBottom: "1px solid #F8FAFC", textDecoration: "none", background: t.unseen ? "#FFF7ED" : "transparent" }}
              >
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                    {headline}
                  </span>
                  {section && (
                    <span style={{ background: "#FFEDD5", color: "#C2410C", borderRadius: 20, padding: "1px 8px", fontSize: 10.5, fontWeight: 700 }}>
                      {TASK_SECTION_LABEL[section]}
                      {t.itineraryTitle ? ` · ${t.itineraryTitle}` : ""}
                    </span>
                  )}
                  {t.unseen && (
                    <span style={{ background: "#EF4444", color: "#fff", borderRadius: 20, padding: "1px 7px", fontSize: 9.5, fontWeight: 800, textTransform: "uppercase" }}>New</span>
                  )}
                  <TaskPill meta={TASK_STATUS[t.status] ?? TASK_STATUS.todo} />
                  <TaskPill meta={TASK_PRIORITY[t.priority] ?? TASK_PRIORITY.medium} />
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 10px", marginTop: 4, fontSize: 11.5, color: "#94A3B8" }}>
                  <span style={{ fontWeight: 600, color: "#64748B" }}>{bookingLabel}</span>
                  <span>{section && !sentByMe ? "Your department's task" : TASK_RELATION[t.relation]}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <MessageSquare size={11} /> {t.replyCount}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </PanelCard>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// "Email Vendors" compose dialog — sends one message to every currently
// selected vendor via POST /department-dashboard/send-vendor-email.
// ─────────────────────────────────────────────────────────────────────────────

function EmailVendorsDialog({
  vendors, deptName, onClose, onSent,
}: {
  vendors: DashboardVendorSummary[];
  deptName: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const DEFAULT_SUBJECT = `${deptName} — Booking Update`;
  const DEFAULT_BODY =
    "<p>Dear Team,</p><p>We'd like to confirm the following booking(s) with you. Please review and get back to us at your earliest convenience.</p><p>Thank you.</p>";

  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_BODY);
  const [cc, setCc] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ sentTo: string[]; skipped: { vendorId: string; reason: string }[] } | null>(null);

  // ── Templates — fetched from the shared Email Templates library, same
  // source as the itinerary Send Email modal's "Template" dropdown (see
  // /email-templates?category=vendor, which also returns any "general"
  // template — see EmailTemplateService#findAll). ────────────────────────
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templatesLoading, setTemplatesLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    emailTemplateApi
      .list(TEMPLATE_CATEGORY)
      .then((list) => {
        if (cancelled) return;
        setTemplates(list);
        const preselect = list.find((t) => t.isDefault) ?? null;
        if (preselect) {
          setTemplateId(preselect.id);
          setSubject(preselect.subject);
          setBody(preselect.bodyHtml);
        }
      })
      .catch(() => { /* template list is a convenience — compose still works without it */ })
      .finally(() => { if (!cancelled) setTemplatesLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const applyTemplate = (id: string) => {
    if (id === "__blank__") {
      setTemplateId(null);
      setSubject(DEFAULT_SUBJECT);
      setBody(DEFAULT_BODY);
      return;
    }
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    setTemplateId(id);
    setSubject(tpl.subject);
    setBody(tpl.bodyHtml);
  };

  const recipientsPreview = vendors.map((v) => v.salesEmail || v.email).filter(Boolean) as string[];
  const missingEmail = vendors.filter((v) => !v.salesEmail && !v.email);

  const handleSend = async () => {
    setSending(true);
    setError(null);
    try {
      const ccList = cc.split(",").map((e) => e.trim()).filter(Boolean);
      const res = await departmentDashboardApi.sendVendorEmail({
        vendorIds: vendors.map((v) => v.id),
        cc: ccList.length ? ccList : undefined,
        subject: subject.trim(),
        bodyHtml: body,
        templateId: templateId ?? undefined,
      });
      setResult(res);
      onSent();
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? "Failed to send email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }}
      onClick={onClose}
    >
      <div
        style={{ background: "#fff", borderRadius: 16, width: 560, maxWidth: "100%", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.25)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px", borderBottom: "1px solid #F1F5F9" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Mail size={16} color="#3B82F6" />
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#0F172A" }}>Email Vendors</h2>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8" }}>
            <X size={18} />
          </button>
        </div>

        {result ? (
          <div style={{ padding: 24, textAlign: "center" }}>
            <CheckCircle2 size={36} color="#16A34A" style={{ marginBottom: 10 }} />
            <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>Email sent</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 12 }}>
              Sent to {result.sentTo.length} vendor{result.sentTo.length === 1 ? "" : "s"}: {result.sentTo.join(", ")}
            </div>
            {result.skipped.length > 0 && (
              <div style={{ fontSize: 12, color: "#D97706", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: "8px 12px", textAlign: "left", marginBottom: 12 }}>
                Skipped: {result.skipped.map((s) => s.reason).join("; ")}
              </div>
            )}
            <button
              onClick={onClose}
              style={{ padding: "9px 18px", borderRadius: 10, border: "none", background: "#0F172A", color: "#fff", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
            >
              Done
            </button>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>To ({vendors.length} vendor{vendors.length === 1 ? "" : "s"})</label>
              <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 6 }}>
                {vendors.map((v) => (
                  <span key={v.id} style={{ fontSize: 11.5, padding: "4px 10px", borderRadius: 20, background: (v.salesEmail || v.email) ? "#EFF6FF" : "#FEF2F2", color: (v.salesEmail || v.email) ? "#1D4ED8" : "#DC2626", fontWeight: 600 }}>
                    {v.name}{(v.salesEmail || v.email) ? "" : " (no email)"}
                  </span>
                ))}
              </div>
              {missingEmail.length > 0 && (
                <div style={{ fontSize: 11.5, color: "#DC2626", marginTop: 6 }}>
                  {missingEmail.length} vendor{missingEmail.length === 1 ? "" : "s"} have no email on file and will be skipped.
                </div>
              )}
              {recipientsPreview.length > 0 && (
                <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 4 }}>{recipientsPreview.join(", ")}</div>
              )}
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>Template</label>
              <select
                value={templateId ?? "__blank__"}
                onChange={(e) => applyTemplate(e.target.value)}
                disabled={templatesLoading}
                style={{ marginTop: 6, width: "100%", padding: "9px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", fontSize: 12.5, boxSizing: "border-box", background: "#fff", color: "#334155" }}
              >
                <option value="__blank__">{templatesLoading ? "Loading templates…" : "Blank message"}</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}{t.isDefault ? " (default)" : ""}
                  </option>
                ))}
              </select>
              {!templatesLoading && templates.length === 0 && (
                <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 4 }}>
                  No vendor templates saved yet — you can still write a message below, or add one under Itinerary → Email Templates.
                </div>
              )}
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>CC (optional)</label>
              <input
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="reservations@yourcompany.com"
                style={{ marginTop: 6, width: "100%", padding: "9px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", fontSize: 12.5, boxSizing: "border-box" }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                style={{ marginTop: 6, width: "100%", padding: "9px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", fontSize: 12.5, boxSizing: "border-box" }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>Message</label>
              {/* Grammar checker (red-underline mistakes + one-click fixes) and AI
                  autocomplete, same as the itinerary Send Email modal and the
                  email template editor — all three share this one component. */}
              <div style={{ marginTop: 6 }}>
                <RichTextEditor value={body} onChange={setBody} placeholder="Write your message…" minHeight={200} compact />
              </div>
            </div>

            {error && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12, marginBottom: 12 }}>
                <AlertTriangle size={14} /> {error}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                onClick={onClose}
                style={{ padding: "9px 16px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", color: "#334155", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={handleSend}
                disabled={sending || !subject.trim() || !body.replace(/<[^>]*>/g, "").trim() || recipientsPreview.length === 0}
                style={{ padding: "9px 18px", borderRadius: 10, border: "none", background: sending ? "#93C5FD" : "#3B82F6", color: "#fff", fontSize: 12.5, fontWeight: 700, cursor: sending ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6 }}
              >
                {sending && <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />}
                {sending ? "Sending…" : "Send Email"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function DepartmentDashboardPage() {
  const router = useRouter();
  const [data, setData]       = useState<DepartmentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  const [departmentCode, setDepartmentCode] = useState<string | undefined>(undefined);
  const [search, setSearch]     = useState("");
  const [status, setStatus]     = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate]     = useState("");
  // Reservation only: which of Sales' requests to list (open by default).
  const [requestStatus, setRequestStatus] = useState<"open" | "resolved" | "all">("open");
  const [deptMenuOpen, setDeptMenuOpen] = useState(false);

  // Vendor multi-select for the "Email Vendors" feature — keyed by vendorId,
  // shared across every table on the page (a page only ever shows one
  // department's items at a time, so there's no cross-department mix-up).
  const [selectedVendorIds, setSelectedVendorIds] = useState<Set<string>>(new Set());
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    departmentDashboardApi
      .getSummary({
        departmentCode,
        search: search || undefined,
        status: status || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        requestStatus,
      })
      .then((res) => {
        setData(res);
        setSelectedVendorIds(new Set());
        // Lock in whichever department the backend resolved (own department,
        // or its default pick for an admin/manager with none of their own)
        // so the switcher and future filter calls stay pinned to it.
        if (!departmentCode && res.department) setDepartmentCode(res.department.code);
      })
      .catch((e) => setError(e?.response?.data?.message ?? e?.message ?? "Failed to load dashboard"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentCode, search, status, fromDate, toDate, requestStatus]);

  useEffect(() => { load(); }, [departmentCode, status, fromDate, toDate, requestStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounce free-text search instead of firing on every keystroke.
  useEffect(() => {
    const t = setTimeout(load, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const dept: DepartmentSummary | null = data?.department ?? null;
  const { icon: DeptIcon, color: deptColor } = deptMeta(dept?.code);
  const code = dept?.code?.toUpperCase();
  const isVendorBacked = !!code && VENDOR_BACKED_CODES.has(code);
  // Reservation: the dashboard lists only what Sales has sent a request for.
  const requestsEnabled = !!data?.requestsEnabled;

  // Every table below renders rows ordered by booking arrival date.
  const groupedItems = useMemo(
    () => [...(data?.items ?? [])].sort((a, b) => compareByArrival(a, b)),
    [data],
  );

  // One row per booking for the Bookings panel (a booking can span several
  // line items), ordered by arrival date. Follows the same filters and live
  // status edits as the tables.
  const bookingRows = useMemo<BookingPanelRow[]>(() => {
    const seen = new Map<string, DashboardItem>();
    groupedItems.forEach((it) => { if (!seen.has(it.bookingId)) seen.set(it.bookingId, it); });
    return Array.from(seen.values()).map((it) => ({
      bookingId: it.bookingId,
      bookingNumber: it.bookingNumber,
      arrival: it.departureDate,
      // The panel lists whole bookings, so it shows the booking's own
      // status — not the status of whichever row happened to come first.
      status: it.bookingStatus,
    }));
  }, [groupedItems]);
  const vendorsById = useMemo(() => new Map((data?.vendors ?? []).map((v) => [v.id, v])), [data]);

  const toggleVendor = useCallback((vendorId: string) => {
    setSelectedVendorIds((prev) => {
      const next = new Set(prev);
      if (next.has(vendorId)) next.delete(vendorId); else next.add(vendorId);
      return next;
    });
  }, []);

  const selectAllVendors = useCallback(() => {
    setSelectedVendorIds(new Set((data?.vendors ?? []).map((v) => v.id)));
  }, [data]);

  const clearSelection = useCallback(() => setSelectedVendorIds(new Set()), []);

  // Inline "Status" dropdown — PATCHes ONE row (bookingId + lineKey), then
  // patches only that row in local state so the table reflects it
  // immediately without a full reload. A booking's other rows are untouched.
  const updateStatus = useCallback(async (bookingId: string, lineKey: string, next: DashboardLineStatus) => {
    await departmentDashboardApi.updateLineStatus(bookingId, lineKey, next);
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) =>
          it.bookingId === bookingId && it.lineKey === lineKey ? { ...it, status: next } : it,
        ),
      };
    });
  }, []);

  const selectedVendors = useMemo(
    () => Array.from(selectedVendorIds).map((id) => vendorsById.get(id)).filter(Boolean) as DashboardVendorSummary[],
    [selectedVendorIds, vendorsById],
  );

  // Row click → the booking detail page (Overview / Fulfilment / Cost
  // Breakdown / Comments etc.) — see bookings/[id]/page.tsx.
  const goToBooking = useCallback((bookingId: string) => {
    router.push(`/bookings/${bookingId}`);
  }, [router]);

  // Reservation's per-row "Email" → that booking's Itinerary tab, Stay band highlighted, where "Email vendor" lives.
  const goToBookingEmail = useCallback((bookingId: string) => {
    router.push(`/bookings/${bookingId}?tab=itinerary&section=stay`);
  }, [router]);

  return (
    <div style={{ fontFamily: "'DM Sans', 'Segoe UI', sans-serif", padding: "28px 32px", maxWidth: 1280, margin: "0 auto" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>

      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: `${deptColor}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <DeptIcon size={17} color={deptColor} />
            </div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "#0F172A" }}>
              {dept ? `${dept.name} Dashboard` : "Department Dashboard"}
            </h1>
          </div>
          <p style={{ color: "#64748B", fontSize: 13, margin: 0 }}>
            {requestsEnabled
              ? "Booking requests Sales has sent to your department."
              : "Booked-itinerary data scoped to your department."}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {data?.canSwitchDepartment && data.availableDepartments.length > 0 && (
            <div style={{ position: "relative" }}>
              <button
                onClick={() => setDeptMenuOpen((v) => !v)}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", cursor: "pointer", fontSize: 12.5, fontWeight: 600, color: "#334155" }}
              >
                {dept?.name ?? "Select department"}
                <ChevronDown size={13} style={{ transform: deptMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
              </button>
              {deptMenuOpen && (
                <div style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,0.1)", overflow: "hidden", zIndex: 20, minWidth: 180 }}>
                  {data.availableDepartments.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => { setDepartmentCode(d.code); setDeptMenuOpen(false); }}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 14px", border: "none", background: d.code === dept?.code ? "#EFF6FF" : "#fff", color: d.code === dept?.code ? "#1D4ED8" : "#334155", fontSize: 12.5, fontWeight: d.code === dept?.code ? 700 : 500, cursor: "pointer" }}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button
            onClick={load}
            title="Refresh"
            style={{ width: 36, height: 36, borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <RefreshCw size={14} color="#64748B" style={loading ? { animation: "spin 1s linear infinite" } : undefined} />
          </button>
        </div>
      </div>

      {/* ── Top panels: Bookings (left) · My Tasks (right) ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, marginBottom: 20 }}>
        <BookingsPanel bookings={bookingRows} loading={loading && !data} onRowClick={goToBooking} />
        <TasksPanel />
      </div>

      {/* ── Filters ── */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        <div style={{ flex: "1 1 220px", display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff" }}>
          <Search size={13} color="#94A3B8" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search booking #, customer, itinerary…"
            style={{ flex: 1, border: "none", outline: "none", fontSize: 12.5, background: "none" }}
          />
        </div>
        {requestsEnabled && (
          <select
            value={requestStatus}
            onChange={(e) => setRequestStatus(e.target.value as "open" | "resolved" | "all")}
            title="Which of Sales' requests to show"
            style={{ padding: "8px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", fontSize: 12.5, color: "#334155", fontWeight: 600 }}
          >
            <option value="open">Open requests</option>
            <option value="resolved">Resolved by Sales</option>
            <option value="all">All requests</option>
          </select>
        )}
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          style={{ padding: "8px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff", fontSize: 12.5, color: "#334155" }}
        >
          <option value="">All statuses</option>
          {LINE_STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 10, border: "1.5px solid #E2E8F0", background: "#fff" }}>
          <Calendar size={13} color="#94A3B8" />
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ border: "none", outline: "none", fontSize: 12, background: "none", color: "#334155" }} />
          <span style={{ color: "#CBD5E1" }}>–</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ border: "none", outline: "none", fontSize: 12, background: "none", color: "#334155" }} />
        </div>
      </div>

      {/* ── Stats ── */}
      {data && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 20 }}>
          {requestsEnabled && <StatCard label="Requests" value={String(data.stats.requestCount)} Icon={Inbox} color="#EF4444" />}
          <StatCard label="Bookings" value={String(data.stats.totalBookings)} Icon={Users} color="#3B82F6" />
          <StatCard label="Line Items" value={String(data.stats.totalItems)} Icon={LayoutGrid} color="#8B5CF6" />
          <StatCard label="Upcoming" value={String(data.stats.upcomingCount)} Icon={Calendar} color="#10B981" />
          {Object.entries(data.stats.totalsByCurrency).map(([currency, total]) => (
            <StatCard key={currency} label={`Total (${currency})`} value={total.toLocaleString(undefined, { maximumFractionDigits: 0 })} Icon={ShieldCheck} color="#F59E0B" />
          ))}
        </div>
      )}

      {/* ── Vendor selection / Email Vendors bar ── */}
      {isVendorBacked && code !== "HOTEL" && (data?.vendors?.length ?? 0) > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: "10px 14px", marginBottom: 16 }}>
          <div style={{ fontSize: 12.5, color: "#334155" }}>
            <span style={{ fontWeight: 700 }}>{selectedVendorIds.size}</span> of {data?.vendors.length} vendor{data?.vendors.length === 1 ? "" : "s"} selected
            {selectedVendorIds.size > 0 && (
              <button onClick={clearSelection} style={{ marginLeft: 10, border: "none", background: "none", color: "#3B82F6", fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                Clear
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={selectAllVendors}
              style={{ padding: "7px 12px", borderRadius: 8, border: "1.5px solid #E2E8F0", background: "#fff", color: "#334155", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
            >
              Select all vendors
            </button>
            <button
              onClick={() => setEmailDialogOpen(true)}
              disabled={selectedVendorIds.size === 0}
              style={{
                display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, border: "none",
                background: selectedVendorIds.size === 0 ? "#CBD5E1" : "#3B82F6", color: "#fff", fontSize: 12, fontWeight: 700,
                cursor: selectedVendorIds.size === 0 ? "default" : "pointer",
              }}
            >
              <Mail size={13} /> Email Vendors
            </button>
          </div>
        </div>
      )}

      {/* ── Final bookings due: send the final email + vouchers ~15 days before the service (Reservation) ── */}
      {code === "HOTEL" && <VendorInvoiceQueuePanel />}
      {code === "HOTEL" && <FinalEmailDuePanel />}

      {/* ── Ticketing time limits due: overdue / inside the 5-day reminder window (Ticketing) ── */}
      {code === "TICKETING" && <TicketingTtlDuePanel />}

      {/* ── In-house vehicle document expiry alerts (Transport only) ── */}
      {code === "TRANSPORT" && <InhouseVehicleExpiryAlerts className="mb-4" />}

      {/* ── Body ── */}
      {loading && !data ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "80px 0" }}>
          <Loader2 size={26} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        </div>
      ) : error ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: 16, borderRadius: 12, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 13 }}>
          <AlertTriangle size={16} /> {error}
        </div>
      ) : !dept ? (
        <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16 }}>
          <LayoutGrid size={32} style={{ marginBottom: 10, opacity: 0.3 }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: "#64748B" }}>No department assigned</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>Ask an admin to assign you to a department to see this dashboard.</div>
        </div>
      ) : !data?.supported ? (
        <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16 }}>
          <LayoutGrid size={32} style={{ marginBottom: 10, opacity: 0.3 }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: "#64748B" }}>No dashboard view yet for {dept.name}</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>Transport, Reservation (Hotel), Ticketing, Permit, Guide and Activity Supplier are supported so far.</div>
        </div>
      ) : groupedItems.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16 }}>
          {requestsEnabled ? (
            <>
              <Inbox size={32} style={{ marginBottom: 10, opacity: 0.3 }} />
              <div style={{ fontSize: 14, fontWeight: 600, color: "#64748B" }}>
                {requestStatus === "open" && !search && !status && !fromDate && !toDate
                  ? "No open requests from Sales"
                  : "No requests match these filters"}
              </div>
              <div style={{ fontSize: 12, marginTop: 4 }}>
                Bookings appear here once Sales sends your department a request from the booking&apos;s Itinerary tab.
              </div>
            </>
          ) : (
            <div style={{ fontSize: 14, fontWeight: 600, color: "#64748B" }}>No booked items match these filters</div>
          )}
        </div>
      ) : (
        <>
        {code === "TRANSPORT" && <ServiceAlertBanner items={groupedItems} noun="transport services" />}
        {code === "TICKETING" && <ServiceAlertBanner items={groupedItems} noun="flight bookings" />}
        <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #F1F5F9", overflow: "auto" }}>
          {code === "TRANSPORT" && <TransportTable items={groupedItems as TransportDashboardItem[]} selected={selectedVendorIds} onToggle={toggleVendor} onStatusChange={updateStatus} onRowClick={goToBooking} />}
          {code === "HOTEL"     && <HotelTable items={groupedItems as HotelDashboardItem[]} onStatusChange={updateStatus} onRowClick={goToBooking} onEmailClick={goToBookingEmail} onRequestChanged={load} />}
          {code === "PERMIT"    && <PermitTable items={groupedItems as PermitDashboardItem[]} onStatusChange={updateStatus} onRowClick={goToBooking} />}
          {code === "TICKETING" && <TicketingTable items={groupedItems as TicketingDashboardItem[]} selected={selectedVendorIds} onToggle={toggleVendor} onStatusChange={updateStatus} onRowClick={goToBooking} />}
          {code === "GUIDE"     && <GuideTable items={groupedItems as GuideDashboardItem[]} onStatusChange={updateStatus} onRowClick={goToBooking} />}
          {code === "ACTIVITY_SUPPLIER" && <ActivitySupplierTable items={groupedItems as ActivitySupplierDashboardItem[]} selected={selectedVendorIds} onToggle={toggleVendor} onStatusChange={updateStatus} onRowClick={goToBooking} />}
        </div>
        </>
      )}

      {emailDialogOpen && selectedVendors.length > 0 && (
        <EmailVendorsDialog
          vendors={selectedVendors}
          deptName={dept?.name ?? "Department"}
          onClose={() => setEmailDialogOpen(false)}
          onSent={() => { clearSelection(); }}
        />
      )}
    </div>
  );
}