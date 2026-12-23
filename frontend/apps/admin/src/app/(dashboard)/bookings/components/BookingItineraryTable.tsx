"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { addDays, format } from "date-fns";
import { dayDateOffset } from "@/lib/booking-nights";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, CalendarClock, Filter, ChevronDown, Check, Search, Upload, Download, Trash2, Eye, Loader2, PlaneLanding, PlaneTakeoff, ExternalLink, X } from "lucide-react";
import { paxFlightLeg, type PaxFlightKind } from "@/lib/booking-pax";
import { collectItineraryFlights, paxOfFlight } from "@/lib/booking-pax-flights";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Modal } from "@/components/ui/modal";
import { apiClient } from "@/lib/api/client";
import { vendorApi, fetchVendorCategories } from "@/lib/api/vendorApi";
import { serviceApi } from "@/lib/api/serviceApi";
import {
  bookingApi,
  type BookingPaxDetail,
  type BookingRoomAssignment,
  type BookingSupplierStatus,
  type SupplierBookingStatusValue,
  type SupplierType,
  type VehicleAssignment,
} from "@/lib/api/bookingApi";
import { isBookingLocked } from "@/lib/booking-lock";
import { bookingRef } from "@/lib/booking-ref";
import type { AmendChangeGroup } from "@/lib/booking-amend-changes";
import { roomTypeCounts } from "@/lib/booking-pax";
import { isPorterGuideSelection } from "./booking-confirm-readiness";
import { finalizeStayNight, stayFinalizationOf, type FinalizeStayNightResult } from "@/lib/booking-stay-finalize";
import {
  bookingTicketingApi,
  TICKET_FILE_ACCEPT,
  TICKET_FILE_MAX_BYTES,
  TICKET_FILE_TYPES,
  TICKET_MAX_FILES_PER_LINE,
  TICKET_MAX_FILES_PER_UPLOAD,
  type TicketFile,
  type SaveSalesFlightInfoPayload,
  type TicketingLine,
} from "@/lib/api/bookingTicketingApi";
import { bookingPermitApi, type PermitFile } from "@/lib/api/bookingPermitApi";
import { PermitUploadCell } from "./PermitUploadCell";
import { departmentDashboardApi, type DashboardLineStatus } from "@/lib/api/departmentDashboardApi";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { usePermission } from "@/hooks/use-permission";
import { useItineraryAccess, ITINERARY_UPDATE_PERMISSION } from "@/hooks/use-itinerary-access";
import { useOperationBookingAccess } from "@/hooks/use-operation-access";
import { isSalesDepartment } from "@/hooks/use-is-sales";
import {
  departmentHandlesAllVendors,
  isTaskSection,
  OPERATION_HANDOFF_SECTIONS,
  parseItineraryScope,
  taskScopeOf,
  type ItineraryScope,
  type TaskSection,
} from "@/lib/task-sections";
import { AssignSectionTaskButton } from "./AssignSectionTaskButton";
import { AmendTaskForm } from "./AmendTaskModal";
import { SectionVendorEmailButton } from "./SectionVendorEmailButton";
import { SectionGuideEmailButton } from "./SectionGuideEmailButton";
import { TourLeaderDatalist, TourLeaderInput, TourLeaderRoleLabel, useBookingTourLeaders } from "./TourLeaderFields";
import type { VendorEmailSection } from "@/lib/api/BookingVendorEmailApi";
import { SectionTaskCallout } from "./SectionTaskCallout";

// ── Row item shape ──────────────────────────────────────────────────────────

interface RowItem {
  name: string;
  detail?: string;
  /** Key used to positionally pair this item with its seeded supplier-status row. */
  matchKey: string;
  /**
   * Place of this item in the day accordion's order (the day's `_itemOrder`, i.e. the order items were added or dragged).
   * DISPLAY ONLY — the item keeps its original position in the day's list (status rows, line keys and guide slots all use that).
   */
  pos?: number;
  /** Guide items only — the role picked for this guide on the itinerary. */
  roleId?: string | null;
  roleName?: string | null;
  /** Guide items only — the Guide / Staff service this guide was costed from, and every role id/name that service carries. */
  serviceId?: string | null;
  roleIds?: string[];
  roleNames?: string[];
  /** Guide items only — a porter line: never shown (no role, guide or status cell), but it keeps its position in the list. */
  isPorter?: boolean;
  /** Airline items only — the route and flight number. */
  sector?: string | null;
  flightNumber?: string | null;
  /** Airline items only — departure date, arrival date (yyyy-MM-dd) and 24h time entered in the booking's day editor. */
  flightDate?: string | null;
  flightArrivalDate?: string | null;
  flightTime?: string | null;
  /** Airline items only — the key pax carry in `assignedFlights` (see lib/booking-pax-flights.ts); feeds the "View more" of the Flight band. */
  flightKey?: string;
  /** Transport items only — the vendor, the vehicle type booked and how many of that vehicle. */
  vendorId?: string | null;
  /** Transport items only — the transport service's name (used to spot "International" / "Mountain" services). */
  serviceName?: string | null;
  /** Transport items only — the transport service's id, used only to show its pick-up time under the name. */
  pickupServiceId?: string | null;
  vehicleTypeId?: string | null;
  vehicleTypeName?: string | null;
  vehicleQty?: number;
  /** Hotel (accommodation) items only — rooms the hotel lists in its inventory (null = not known). Notice only, never a limit. */
  listedRooms?: number | null;
  /** Hotel items only — one line per selected room type with how many, e.g. "2 × Deluxe Twin". */
  roomLines?: string[];
  /** Hotel items only — the room inventory (category) the rooms were picked from, as set up on the vendor. */
  roomCategory?: string;
  /** Hotel items only — room by room, which pax sleep in it (feeds the "View more" of the Stay → No. of Rooms cell). */
  roomPax?: StayRoomPax[];
  /** Hotel items only — `trip`: the booking's room sharing (pax in no room are listed as "not in a room"); `night`: the room list of a pre / post night (pax in no room are not staying). */
  roomPaxScope?: "trip" | "night";
  /**
   * Hotel items of a Pre / Post night only — where the "Finalize Booking" button of the Stay → "View more" window writes to
   * (`dayNumber` + this hotel line's place among the day's hotel lines) and whether the night is finalized right now.
   * `outdated`: it was finalized, but its pax / rooms changed afterwards, so it has to be finalized again.
   */
  nightFinalize?: {
    dayNumber: number;
    hotelIndex: number;
    finalized: boolean;
    outdated: boolean;
    finalizedAt: string | null;
    finalizedByName: string | null;
  };
  /** Hotel items only — every meal / extra picked for the stay on the itinerary (`included` = comes with the room plan, no extra charge). */
  mealExtras?: MealExtraLine[];
}

/** One room of a hotel stay and the pax sleeping in it (Stay → "View more"). */
interface StayRoomPax {
  roomNo: number;
  roomTypeName: string;
  paxIds: string[];
}

/** One meal / extra shown in the Stay → "Meals & Extras" cell. */
interface MealExtraLine {
  label: string;
  /** True when the meal is part of the room plan (e.g. BB / HB in the room name) rather than an extra the user added. */
  included?: boolean;
}

interface DayRow {
  dayNumber: number;
  title: string;
  /** Activities / activity suppliers of the day, shown under the title in "Program / Activity of the Day". */
  programActivities: string[];
  programSuppliers: string[];
  date: Date | null;
  accommodation: RowItem[];
  transport: RowItem[];
  airline: RowItem[];
  guide: RowItem[];
  permit: RowItem[];
  activities: RowItem[];
  activitySuppliers: RowItem[];
}

/** A road captain from the inventory (GET /inventory/road-captains). */
interface RoadCaptainOpt {
  id: string;
  name: string;
  phone: string | null;
}

/** A tour officer: an inventory guide / staff member whose role or assigned service is "Tour Officer". */
interface TourOfficerOpt {
  id: string;
  name: string;
  phone: string | null;
}

/** A vehicle registered under a transport vendor (Vendors → Vehicle Details). */
interface TransportVehicle {
  vehicleNumber: string;
  vehicleTypeId: string | null;
  vehicleTypeName: string | null;
  roadCaptainId: string | null;
  roadCaptainName: string | null;
}

/** An in-house (company-owned) vehicle from the inventory (GET /inventory/inhouse-vehicles). */
interface InhouseVehicleOpt {
  id: string;
  vehicleNumber: string;
  vehicleName: string | null;
  /** Inventory → Vehicle Types entry this vehicle is (null for legacy free-text vehicles). */
  vehicleTypeId: string | null;
  vehicleTypeName: string | null;
  roadCaptainId: string | null;
  roadCaptainName: string | null;
  condition: "working" | "in_repair" | "damaged" | null;
}

const INHOUSE_CONDITION_LABEL: Record<string, string> = {
  working: "Working",
  in_repair: "In repair",
  damaged: "Damaged",
};

/** One option in a PickerCell dropdown. */
interface PickerOption {
  id: string;
  label: string;
  sub?: string | null;
  /** Optional section heading (e.g. "Vendors"): shown once above the first option of each group. */
  group?: string | null;
}

/** A guide / staff member from the inventory (GET /inventory/guide-staff). */
interface GuideStaff {
  id: string;
  name: string;
  roleId: string | null;
  roleName: string | null;
  /** Guide / Staff services this person is linked to (Inventory → Guide Staff → Services). */
  serviceIds: string[];
}

const STATUS_LABEL: Record<SupplierBookingStatusValue, string> = {
  pending: "Pending",
  booked: "Booked",
  planned: "Planned",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

const STATUS_CLASS: Record<SupplierBookingStatusValue, string> = {
  pending: "bg-amber-50 text-amber-600 border-amber-200",
  booked: "bg-sky-50 text-sky-600 border-sky-200",
  planned: "bg-violet-50 text-violet-600 border-violet-200",
  confirmed: "bg-emerald-50 text-emerald-600 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
};

// Roles that count as "admin" for editing statuses. Mirrors ADMIN_TIER_ROLE_KEYS
// in store/auth.store.ts (names are normalised so "Super Admin", "super_admin"
// and "SuperAdmin" all match).
const ADMIN_ROLE_KEYS = new Set(["superadmin", "superadministrator", "admin", "administrator"]);
const normalizeRoleName = (role: string) => (role ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const ALL_ROLES = "__all_roles__";
/** Upper bound on vehicle slots shown for one transport selection (guards against a bad quantity value). */
const MAX_VEHICLE_SLOTS = 20;
/** Same guard for International / Mountain lines, which get one row per pax flight on the date. */
const MAX_FLIGHT_SLOTS = 60;
const EMPTY_ASSIGNMENT: VehicleAssignment = { vehicleNumber: "", roadCaptainId: null, roadCaptainName: null };
const clampQty = (v: unknown): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_VEHICLE_SLOTS) : 1;
};
const SLOT = "flex min-h-8 items-center";

const PICKUP_HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const PICKUP_MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const PICKUP_SELECT_CLS =
  "h-5 rounded border border-slate-200 bg-white px-0.5 text-[10.5px] font-semibold tabular-nums text-slate-700 focus:border-sky-400 focus:outline-none disabled:opacity-50";

/**
 * 24-hour time picker (00–23 : 00–59) — a plain <input type="time"> follows the browser's locale and can show AM / PM.
 * `value` is "HH:mm" (or "" when not set); it only ever reports a complete "HH:mm".
 */
function Pickup24Field({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [hour = "", minute = ""] = /^\d{2}:\d{2}$/.test(value) ? value.split(":") : [];
  return (
    <span className="inline-flex items-center gap-0.5">
      <select
        aria-label="Pickup hour (24-hour)"
        className={PICKUP_SELECT_CLS}
        value={hour}
        disabled={disabled}
        onChange={(e) => onChange(`${e.target.value}:${minute || "00"}`)}
      >
        <option value="" disabled>--</option>
        {PICKUP_HOURS.map((h) => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
      <span className="text-slate-500">:</span>
      <select
        aria-label="Pickup minute"
        className={PICKUP_SELECT_CLS}
        value={minute}
        disabled={disabled}
        onChange={(e) => onChange(`${hour || "00"}:${e.target.value}`)}
      >
        <option value="" disabled>--</option>
        {PICKUP_MINUTES.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>
    </span>
  );
}

/** Comparison key for role / service names: "Trekking Guide", "trekking-guide" and "TREKKING  GUIDE" all match. */
const looseKey = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const uniqStrings = (vals: Array<string | null | undefined>): string[] =>
  Array.from(new Set(vals.filter((v): v is string => typeof v === "string" && v.trim() !== "")));
const normName = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * The vehicle types named in a Vehicle Booked text, case-insensitive: "Car / SUVs" → ["car", "suv"]. Splits on / , & + | and
 * the words "and" / "or", drops spaces / punctuation, and ignores a plural "s" (SUVs = SUV, Cars = Car).
 */
const vehicleTypeTokens = (s: string | null | undefined): string[] =>
  (s ?? "")
    .split(/[\/,&+|]|\band\b|\bor\b/i)
    .map((part) => looseKey(part).replace(/^([a-z0-9]{3,})s$/, "$1"))
    .filter(Boolean);

/**
 * Does a vehicle's type name belong to the booked vehicle type? True when the two are the same text (ignoring case /
 * spaces / punctuation) or share at least one of the types they name — so a booked "Car / SUVs" matches vehicles typed
 * "Car", "car", "SUV" or "suvs" (and a "Car" booking also matches a vehicle typed "Car / SUV").
 */
const vehicleTypeNameMatches = (vehicleType: string | null | undefined, booked: string | null | undefined): boolean => {
  if (!vehicleType || !booked) return false;
  if (looseKey(vehicleType) === looseKey(booked)) return true;
  const wanted = new Set(vehicleTypeTokens(booked));
  return vehicleTypeTokens(vehicleType).some((t) => wanted.has(t));
};

/**
 * Transport services whose name contains one of these words (case-insensitive) are flight-linked
 * (e.g. "International Transfer", "Mountain Flight"). For them the Vehicle Number / Road Captain /
 * Transport Status cells are collapsed behind a "View more" button, which opens a modal with one row per pax
 * flight on that day (flight number / date / time and the pax's details).
 */
const FLIGHT_TRANSPORT_KEYWORDS = ["international", "mountain"];
function isFlightTransport(item: Pick<RowItem, "name" | "serviceName">): boolean {
  const hay = `${item.serviceName ?? ""} ${item.name ?? ""}`.toLowerCase();
  return FLIGHT_TRANSPORT_KEYWORDS.some((k) => hay.includes(k));
}

/**
 * One vehicle's worth of pax on a day: everyone landing / flying at the same time (the date is already the
 * day's date). Same date + same time → one vehicle; same date, different time → a separate vehicle.
 */
interface PaxVehicleGroup {
  /** Pax arriving (picked up at the airport) and pax departing (dropped at the airport) never share a vehicle. */
  kind: PaxFlightKind;
  /** "HH:mm", or "" when the pax on this group have no flight time yet. */
  time: string;
  flightNumbers: string[];
  pax: string[];
}

/** One pax's flight (arrival or departure) on a date — one row of the "View more" flight table. */
interface PaxFlightRow {
  paxId: string;
  /** "Pax 1" … */
  paxLabel: string;
  /** Traveller's name ("—" in the table when not entered). */
  paxName: string;
  kind: PaxFlightKind;
  flightNumber: string;
  flightDate: string; // yyyy-MM-dd
  flightTime: string; // HH:mm
  nationality: string;
  passportNo: string;
}

/** Both flights of a pax, in the order they are listed on a day: arrival first, then departure. */
const PAX_FLIGHT_KINDS: PaxFlightKind[] = ["arrival", "departure"];

/** "2027-04-12" → "12 Apr 2027" ("" when not set or not a date). */
function flightDay(iso: string | null | undefined): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso ?? "")) return "";
  const d = new Date(`${iso!.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : format(d, "d MMM yyyy");
}

/**
 * The pax flights of one day (from Pax details), shown under the airline lines of the Departure / Arrival columns.
 * Pax on the same flight number and time share one entry.
 */
function PaxFlightList({ flights, kind }: { flights: PaxFlightRow[]; kind: PaxFlightKind }) {
  const groups = new Map<string, { number: string; time: string; names: string[] }>();
  for (const f of flights) {
    if (f.kind !== kind) continue;
    const key = `${f.flightNumber}|${f.flightTime}`;
    const g = groups.get(key) ?? { number: f.flightNumber, time: f.flightTime, names: [] };
    g.names.push(f.paxName || f.paxLabel);
    groups.set(key, g);
  }
  if (groups.size === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {Array.from(groups.entries()).map(([key, g]) => (
        <div key={key} className="leading-tight" title={g.names.join(", ")}>
          <span className="font-mono font-semibold text-slate-700">{g.number || "—"}</span>
          {g.time && <span className="text-slate-600"> · {g.time}</span>}
          <span className="block text-[11px] text-slate-400">{g.names.length === 1 ? g.names[0] : `${g.names.length} pax`}</span>
        </div>
      ))}
    </div>
  );
}

/** Small "Arrival" / "Departure" tag shown next to a pax flight. */
function FlightKindBadge({ kind }: { kind: PaxFlightKind }) {
  const arrival = kind === "arrival";
  const Icon = arrival ? PlaneLanding : PlaneTakeoff;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
        arrival ? "border-sky-200 bg-sky-50 text-sky-700" : "border-amber-200 bg-amber-50 text-amber-700"
      }`}
    >
      <Icon className="h-3 w-3" />
      {arrival ? "Arrival" : "Departure"}
    </span>
  );
}

// ── Department-based visibility ─────────────────────────────────────────────
// Who sees which sections is decided by useItineraryAccess (hooks/use-itinerary-access.ts) so the
// booking page, the Itinerary panel and this table always agree. Names are normalised, so
// "Sales Admin", "sales_admin" and "SalesAdmin" all match.

/** The table's column groups (Day is always shown). Activities covers both the Activities and Activity Suppliers columns. */
type SectionKey = "stay" | "transport" | "flight" | "guide" | "permit" | "activities";
type SectionAccess = Record<SectionKey, boolean>;

const ALL_SECTIONS: SectionAccess = {
  stay: true,
  transport: true,
  flight: true,
  guide: true,
  permit: true,
  activities: true,
};
const NO_SECTIONS: SectionAccess = {
  stay: false,
  transport: false,
  flight: false,
  guide: false,
  permit: false,
  activities: false,
};

/**
 * Which single section a department OWNS (it additionally always sees Day and
 * Accommodation — see the access memo in BookingItineraryTable), matched loosely on the
 * department's code and name (HOTEL / "Accommodation", TRANSPORT, TICKETING /
 * "Airline", GUIDE, PERMIT, ACTIVITY_SUPPLIER / "Activities"). Returns null
 * for a department we don't recognise, so it is never locked out by accident.
 */
function sectionForDepartment(dept: { code?: string | null; name?: string | null } | null | undefined): SectionKey | null {
  const keys = [looseKey(dept?.code), looseKey(dept?.name)].filter(Boolean);
  const has = (...needles: string[]) => keys.some((k) => needles.some((n) => k.includes(n)));
  // Deliberately forgiving about spelling: "Accomodation" / "Accommodation" / "Accomodations" all count.
  if (has("hotel", "accom", "acom", "lodg", "stay")) return "stay";
  if (has("transport", "transfer", "vehicle")) return "transport";
  if (has("ticket", "airline", "flight", "air")) return "flight";
  if (has("guide")) return "guide";
  if (has("permit")) return "permit";
  if (has("activit", "supplier")) return "activities";
  return null;
}

/** Approximate widths (px) of each column group — they add up to the table's original 2900px minimum. */
const SECTION_MIN_WIDTH: Record<"day" | SectionKey, number> = {
  day: 340,
  stay: 720,
  transport: 960,
  flight: 1180,
  guide: 430,
  permit: 320,
  activities: 290,
};

/**
 * Room type(s) actually SELECTED for a hotel stay — same source the itinerary
 * and cost breakdown use (`_assignedRoomTypes` / `_assignedRooms`), never the
 * hotel's full list of room types. Falls back to the hotel's only room line
 * when nothing was ever assigned and there's just one to choose from; for
 * package stays with no rooms, shows the selected package name(s).
 */
/**
 * Room category (inventory) of a selected hotel package (vendor package → Assign Room), copied onto the stay as
 * `_assignedPackages[].assignedRoom` when the package was picked on the itinerary. null when no selected package names one.
 */
function packageRoomOf(h: any): { roomName: string; packageName: string } | null {
  for (const p of Array.isArray(h?._assignedPackages) ? h._assignedPackages : []) {
    const roomName = typeof p?.assignedRoom?.roomName === "string" ? p.assignedRoom.roomName.trim() : "";
    if (!roomName) continue;
    return { roomName, packageName: String(p?.packageName ?? "").trim() };
  }
  return null;
}

function selectedRoomLabel(h: any): string | undefined {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const pkgRoom = packageRoomOf(h);

  if (pkgRoom) {
    // The stay's room comes with a package: show the room type(s), then the package it belongs to.
    const names = Array.isArray(explicit)
      ? Array.from(new Set(explicit.map((r: any) => r?.roomTypeName).filter(Boolean)))
      : [];
    if (names.length) return pkgRoom.packageName ? `${names.join(", ")} · ${pkgRoom.packageName}` : names.join(", ");
  }

  if (Array.isArray(explicit)) {
    const names = Array.from(new Set(explicit.map((r: any) => r?.roomTypeName).filter(Boolean)));
    if (names.length) return names.join(", ");
  } else if (Array.isArray(h?.rooms) && h.rooms.length === 1) {
    return h.rooms[0]?.roomTypeName || undefined;
  }

  const pkgs = Array.isArray(h?._assignedPackages) ? h._assignedPackages : [];
  const pkgNames = Array.from(new Set(pkgs.map((p: any) => p?.packageName).filter(Boolean)));
  return pkgNames.length ? pkgNames.join(", ") : undefined;
}

/**
 * "2 × Deluxe Twin" lines — the room type(s) SELECTED for a hotel stay together with how many of each
 * (`_quantity`, the same number the plan page's room picker and the cost breakdown use). Same source and
 * fallback as `selectedRoomLabel`, but package-only stays have no rooms, so they return an empty list.
 */
function selectedRoomLines(h: any): string[] {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const counts = new Map<string, number>();

  if (Array.isArray(explicit)) {
    for (const r of explicit) {
      const name = r?.roomTypeName;
      if (!name) continue;
      const q = Number(r?._quantity);
      counts.set(name, (counts.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
    }
  } else if (Array.isArray(h?.rooms) && h.rooms.length === 1 && h.rooms[0]?.roomTypeName) {
    counts.set(h.rooms[0].roomTypeName, 1);
  }

  return Array.from(counts.entries()).map(([name, qty]) => `${qty} × ${name}`);
}

/**
 * How many rooms of each type the itinerary's own hotel stay holds (`_quantity` per assigned room type) — the number
 * the plan page's room picker writes when a stay's room quantity is edited (Edit / Amend → day → hotel → room quantity).
 * Only rooms that were explicitly assigned count; it is empty for a stay with no assigned rooms.
 */
function stayRoomCounts(h: any): Map<string, number> {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const counts = new Map<string, number>();
  if (!Array.isArray(explicit)) return counts;
  for (const r of explicit) {
    const name = typeof r?.roomTypeName === "string" ? r.roomTypeName.trim() : "";
    if (!name) continue;
    const q = Number(r?._quantity);
    counts.set(name, (counts.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
  }
  return counts;
}

/**
 * Room category = the room inventory the vendor set up (Vendor → Room inventory → its room types) that this
 * stay's rooms were picked from. Resolved like the plan page's room picker does: the inventory chosen on the
 * stay, else the hotel's first one. Only shown when rooms were actually selected.
 */
function roomCategoryOf(h: any): string | undefined {
  // The package's own room category first (the one the vendor assigned to it), even when the stay has no rooms.
  const pkgCategory = packageRoomOf(h)?.roomName;
  if (pkgCategory) return pkgCategory;
  if (selectedRoomLines(h).length === 0) return undefined;
  const inventory: any[] = Array.isArray(h?.hotelInventory) ? h.hotelInventory : [];
  const name = h?.selectedInventoryName || inventory[0]?.name;
  return name ? String(name) : undefined;
}

/**
 * Rooms the hotel itself lists in its inventory — the quantity of the inventory the stay was costed from
 * (the first one when none was picked). Used ONLY for the soft "block holds more rooms than the hotel lists"
 * notice on block bookings; it never limits anything. null when the hotel has no inventory snapshot.
 */
function listedRoomsOf(h: any): number | null {
  const inventory: any[] = Array.isArray(h?.hotelInventory) ? h.hotelInventory : [];
  if (inventory.length === 0) return null;
  const slot = inventory.find((s) => s?.name === h?.selectedInventoryName) ?? inventory[0];
  const qty = Number(slot?.quantity);
  return Number.isFinite(qty) && qty > 0 ? qty : null;
}

// Meal-plan codes a hotel puts in a room-type name ("Deluxe Double BB"). Same table the itinerary's Meals & Extras
// editor uses, so what shows here matches what was ticked while creating the booking. "Room only" is not a meal.
const MEAL_PLAN_CODES: Array<{ keywords: string[]; code: string; label: string }> = [
  { keywords: ["BB", "B&B", "BED AND BREAKFAST", "BREAKFAST INCLUDED"], code: "BB", label: "Bed & Breakfast" },
  { keywords: ["HB", "HALF BOARD", "HALF-BOARD"], code: "HB", label: "Half Board" },
  { keywords: ["FB", "FULL BOARD", "FULL-BOARD"], code: "FB", label: "Full Board" },
  { keywords: ["AI", "ALL INCLUSIVE", "ALL-INCLUSIVE"], code: "AI", label: "All Inclusive" },
  { keywords: ["BD", "MAP", "MODIFIED AMERICAN PLAN"], code: "BD", label: "Breakfast & Dinner" },
  { keywords: ["LI", "LUNCH INCLUDED", "WITH LUNCH"], code: "LI", label: "Lunch Included" },
  { keywords: ["DI", "DINNER INCLUDED", "WITH DINNER"], code: "DI", label: "Dinner Included" },
];

function detectMealPlanCodes(roomTypeName: string): string[] {
  const upper = (roomTypeName ?? "").toUpperCase();
  const found: string[] = [];
  for (const plan of MEAL_PLAN_CODES) {
    const matched = plan.keywords.some((kw) => {
      if (kw.includes(" ") || kw.includes("-") || kw.includes("&")) return upper.includes(kw);
      return new RegExp(`(?<![A-Z])${kw}(?![A-Z])`, "i").test(upper);
    });
    if (matched && !found.includes(plan.code)) found.push(plan.code);
  }
  return found;
}

function mealNameMatchesPlan(mealName: string, code: string): boolean {
  const plan = MEAL_PLAN_CODES.find((p) => p.code === code);
  if (!plan) return false;
  const upper = (mealName ?? "").trim().toUpperCase();
  return plan.keywords.some((kw) => kw === upper) || (mealName ?? "").trim() === plan.label;
}

// A hotel's "Meals & Extra Services" also holds transfers, spa, activities and so on, with no field telling them
// apart, so a meal is recognised by its name. A package is not a meal, even when its name mentions one.
const MEAL_WORDS = /\b(break ?fast|brunch|lunch|dinner|supper|meals?|buffet|bbq|barbe(que|cue)|high tea|(half|full) ?-?board|all ?-?inclusive)\b/i;
const PACKAGE_WORDS = /\bpackages?\b|\b\d+\s*(n|d|nights?|days?)\b/i;

function isMealName(name: string): boolean {
  if (PACKAGE_WORDS.test(name)) return false;
  return MEAL_WORDS.test(name) || MEAL_PLAN_CODES.some((p) => mealNameMatchesPlan(name, p.code));
}

/**
 * Every MEAL chosen for a hotel stay on the itinerary (other extras are left out):
 *  • vendor meals / extras ticked in the Meals & Extras tab (`_selectedMealExtraIds`),
 *  • meals that come with the room plan (BB, HB … in the assigned room names) — marked `included`,
 *  • older itineraries: mandatory / ticked `mealLines`.
 * Duplicates are removed (case-insensitive). Empty array when nothing was chosen.
 */
function mealExtrasOf(h: any): MealExtraLine[] {
  const out: MealExtraLine[] = [];
  const seen = new Set<string>();
  const add = (label: unknown, included = false) => {
    const text = typeof label === "string" ? label.trim() : "";
    // The vendor's emoji prefix does not affect the word match, but would break an exact plan-code match.
    if (!text || !isMealName(text.replace(/^[^A-Za-z0-9]+/, ""))) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ label: text, included });
  };

  const vendorMeals: any[] = Array.isArray(h?._vendorMealExtras) ? h._vendorMealExtras : [];
  const selectedIds: any[] = Array.isArray(h?._selectedMealExtraIds) ? h._selectedMealExtraIds : [];
  const roomNames: string[] = ((h?._assignedRoomTypes?.length ? h._assignedRoomTypes : h?._assignedRooms) ?? [])
    .map((r: any) => r?.roomTypeName)
    .filter((n: any): n is string => typeof n === "string" && n.trim() !== "");
  const planCodes = Array.from(new Set(roomNames.flatMap(detectMealPlanCodes)));

  for (const m of vendorMeals) {
    const name = typeof m?.name === "string" ? m.name.trim() : "";
    if (!name) continue;
    const auto = planCodes.some((c) => mealNameMatchesPlan(name, c));
    if (auto) add(`${m?.emoji ? `${m.emoji} ` : ""}${name}`, true);
    else if (selectedIds.includes(m?.id ?? m?.name)) add(`${m?.emoji ? `${m.emoji} ` : ""}${name}`);
  }

  // A room plan whose meal is not listed among the vendor's extras still feeds the guest — show it by its plan name.
  for (const code of planCodes) {
    const plan = MEAL_PLAN_CODES.find((p) => p.code === code);
    if (plan && !vendorMeals.some((m) => mealNameMatchesPlan(String(m?.name ?? ""), code))) add(plan.label, true);
  }

  const mealLines: any[] = Array.isArray(h?.mealLines) ? h.mealLines : [];
  const ticked: number[] = Array.isArray(h?._selectedMealIdxs) ? h._selectedMealIdxs : [];
  mealLines.forEach((m, i) => {
    if (m?.mandatory || ticked.includes(i)) add(m?.name, !!m?.mandatory);
  });

  return out;
}

/**
 * The id the day accordion gives a selection (DayAccordion's item loop) — the ids `_itemOrder` is made of. Keep the id rules
 * in step with DayAccordion.tsx / ScheduleHelpers.tsx.
 */
function accordionItemId(kind: "h" | "t" | "a" | "g" | "p" | "ac" | "as", sel: any): string {
  const key = sel?._instanceKey;
  if (key) return `${kind}-${key}`;
  if (kind === "ac") return `ac-${sel?.activityId}`;
  if (kind === "g" || kind === "p") return `${kind}-${sel?.serviceId}`;
  if (kind === "as") return sel?._rateKey != null ? `as-${sel?.vendorId}-${sel._rateKey}` : `as-${sel?.vendorId}`;
  return `${kind}-${sel?.vendorId}`;
}

/** The order the day accordion shows a day's items in: `pos` of an item = its place in the day's `_itemOrder` (unlisted items come last, in list order). */
function itemPositioner(day: any) {
  const saved: unknown = day?._itemOrder;
  const map = new Map<string, number>();
  if (Array.isArray(saved)) saved.forEach((id, idx) => typeof id === "string" && !map.has(id) && map.set(id, idx));
  return (kind: "h" | "t" | "a" | "g" | "p" | "ac" | "as", sel: any): number => {
    const at = map.get(accordionItemId(kind, sel));
    return at === undefined ? 9999 : at;
  };
}

/** Indexes of `items` in display order (the day accordion's order). Ties keep the list order. */
function displayIdx(items: RowItem[]): number[] {
  return items.map((_, i) => i).sort((a, b) => (items[a].pos ?? 9999) - (items[b].pos ?? 9999) || a - b);
}

/** `items` in display order — for cells that only show the items and never pair them with a status row by position. */
function inDisplayOrder<T extends RowItem>(items: T[]): T[] {
  return displayIdx(items).map((i) => items[i]);
}

/** Like `items.map(fn)`, but visits the items in display order. `i` is still the item's ORIGINAL position in the day's list. */
function eachInOrder<T extends RowItem, R>(items: T[], fn: (item: T, i: number) => R): R[] {
  return displayIdx(items).map((i) => fn(items[i], i));
}

/**
 * The "No. of Rooms" lines ("2 × Twin", "1 × Double") of the first hotel stay that has any, exactly as the Stay column
 * shows them (used by the budget's "Room required" box). Empty when no stay lists rooms.
 */
export function firstStayRoomLines(days: any[], bookedRooms: BookingRoomAssignment[] = []): string[] {
  for (const row of buildRows(days, bookedRooms)) {
    const stay = row.accommodation.find((it) => (it.roomLines?.length ?? 0) > 0);
    if (stay?.roomLines) return stay.roomLines;
  }
  return [];
}

/** Build the flattened per-day rows this table renders, from the raw itinerary days. */
function buildRows(days: any[], bookedRooms: BookingRoomAssignment[] = []): DayRow[] {
  // Rooms the pax were actually put in (Edit / Amend → Room sharing). When there are any, every hotel stay of the
  // trip shows them in "No. of Rooms", so the table follows the pax size / room changes. Stays that are priced as a
  // package (no rooms) and bookings without any room sharing keep what the itinerary itself says.
  const booked = roomTypeCounts(bookedRooms);
  const bookedLines = booked.map((c) => `${c.count} × ${c.name}`);
  const bookedLabel = booked.map((c) => c.name).join(", ") || undefined;
  // The room sharing is what the pax were put in, but the stay's own quantity can be higher: raising a hotel's room
  // quantity on the itinerary (Edit / Amend → day → hotel → rooms) rewrites the stay only, never the room sharing.
  // So for a room type the room sharing and the stay both have, the larger count wins — the same rule the vendor
  // emails use. Room types and their order still come from the room sharing, so nothing else about this cell changes.
  const bookedLinesFor = (h: any): string[] => {
    const own = stayRoomCounts(h);
    return booked.map((c) => `${Math.max(c.count, own.get(c.name) ?? 0)} × ${c.name}`);
  };
  // The same rooms, room by room with their pax (the booking's room sharing), numbered in list order.
  const bookedRoomPax: StayRoomPax[] = (bookedRooms ?? []).map((r, idx) => ({
    roomNo: idx + 1,
    roomTypeName: (r?.roomTypeName ?? "").trim(),
    paxIds: Array.isArray(r?.paxIds) ? r.paxIds.filter((id): id is string => typeof id === "string") : [],
  }));

  const sorted = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);

  // Each airline item's key (the one pax carry in `assignedFlights`), found by the item itself so day order never matters.
  const flightKeyOf = new Map<any, string>(collectItineraryFlights(sorted).map((f) => [f.selection, f.key]));

  return sorted.map((day) => {
    const posOf = itemPositioner(day);
    const custom = (day?.activities ?? [])
      .filter((a: any) => a.type === "custom")
      .map((a: any) => a.title)
      .filter(Boolean);

    return {
      dayNumber: day.dayNumber,
      title: [day.title || `Day ${day.dayNumber}`, ...custom].filter(Boolean).join(" — "),
      programActivities: (day?.activitySelections ?? [])
        .map((ac: any) => [ac?.activityName, ac?.productName ? `(${ac.productName})` : ""].filter(Boolean).join(" "))
        .filter(Boolean),
      programSuppliers: (day?.activitySupplierSelections ?? [])
        .map((s: any) => [s?.vendorName, s?.activityName].filter(Boolean).join(" – "))
        .filter(Boolean),
      date: null, // resolved later once departure date is known
      accommodation: (day?.hotelSelections ?? []).map((h: any, i: number) => {
        const isPackageStay = Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0;
        // Services-only hotel line: another hotel line of the SAME day carries the actual rooms (where the pax stay), and this
        // line has none of its own (only a package / meals & extras, e.g. a sound bath at a wellness centre). Nobody sleeps
        // here, so it must never be given the booking's room sharing.
        const dayHasRoomStay = (day?.hotelSelections ?? []).some(
          (o: any, oi: number) => oi !== i && selectedRoomLines(o).length > 0,
        );
        const isServicesOnly = dayHasRoomStay && selectedRoomLines(h).length === 0 && !(Array.isArray(h?._nightRooms) && h._nightRooms.length > 0);
        // A pre / post night added with its own rooms (Additional booking) shows THOSE rooms, not the trip-wide room sharing.
        const hasOwnRooms = h?._nightRoomsChosen === true;
        // A stay whose rooms were deliberately left empty on the itinerary (only meals / extras were picked) has NO room:
        // the booking-wide room sharing must not be painted onto it. (`_assignedRoomTypes` missing = older itinerary → unchanged.)
        const explicitRooms = h?._assignedRoomTypes ?? h?._assignedRooms;
        const noRoomSelected = !isPackageStay && !hasOwnRooms && Array.isArray(explicitRooms) && selectedRoomLines(h).length === 0;
        const useBooked = bookedLines.length > 0 && !isPackageStay && !hasOwnRooms && !noRoomSelected && !isServicesOnly;
        // Room by room, who sleeps where: a pre / post night keeps its own list on the hotel line (`_nightRooms`); the
        // trip's hotel stays follow the booking's room sharing. Package stays have no rooms, so there is nothing to show.
        const nightRoomPax: StayRoomPax[] = Array.isArray(h?._nightRooms)
          ? h._nightRooms.map((r: any, ri: number) => ({
              roomNo: Number(r?.roomNo) || ri + 1,
              roomTypeName: String(r?.roomTypeName ?? "").trim(),
              paxIds: Array.isArray(r?.paxIds) ? r.paxIds.filter((id: unknown): id is string => typeof id === "string") : [],
            }))
          : [];
        // A night that carries its own room list always shows that one, even when its hotel line has no room types to choose from.
        const ownList = nightRoomPax.length > 0;
        const isExtensionDay = day?._nightExtension === "pre" || day?._nightExtension === "post";
        // The trip's own hotel stays (main itinerary) follow the booking's room sharing — also when the rooms have no type yet
        // or the stay is priced as a package. A pre / post night never borrows the trip's rooms: it shows its own list or none.
        const roomPax = ownList
          ? nightRoomPax
          : isExtensionDay || hasOwnRooms || noRoomSelected || isServicesOnly
            ? []
            : bookedRoomPax.filter((r) => r.paxIds.length > 0);
        return {
          name: h.vendorName,
          detail: useBooked ? bookedLabel : selectedRoomLabel(h),
          matchKey: `hotel:${day.dayNumber}:${i}`,
          pos: posOf("h", h),
          listedRooms: listedRoomsOf(h),
          roomLines: useBooked ? bookedLinesFor(h) : selectedRoomLines(h),
          roomCategory: roomCategoryOf(h),
          roomPax: roomPax.length > 0 ? roomPax : undefined,
          roomPaxScope: ownList || hasOwnRooms ? "night" : "trip",
          nightFinalize:
            isExtensionDay && ownList
              ? { dayNumber: day.dayNumber, hotelIndex: i, ...stayFinalizationOf(h) }
              : undefined,
          mealExtras: mealExtrasOf(h),
        };
      }),
      transport: (day?.transportSelections ?? []).map((t: any, i: number) => ({
        name: t.vendorName,
        detail: t.vehicleTypeName ?? undefined,
        matchKey: `transport:${day.dayNumber}:${i}`,
        pos: posOf("t", t),
        vendorId: t.vendorId ? String(t.vendorId) : null,
        serviceName: t.serviceName ?? null,
        pickupServiceId: t.serviceId ? String(t.serviceId) : null,
        vehicleTypeId: t.vehicleTypeId ? String(t.vehicleTypeId) : null,
        vehicleTypeName: t.vehicleTypeName ?? null,
        vehicleQty: clampQty(t._vehicleQty),
      })),
      airline: (day?.airlineSelections ?? []).map((a: any, i: number) => ({
        name: a.vendorName,
        matchKey: `flight:${day.dayNumber}:${i}`,
        pos: posOf("a", a),
        sector: a.sectorName ?? null,
        flightNumber: a.flightNumber ?? null,
        flightDate: a.flightDate ?? null,
        flightArrivalDate: a.flightArrivalDate ?? null,
        flightTime: a.flightTime ?? null,
        flightKey: flightKeyOf.get(a),
      })),
      guide: (day?.guideSelections ?? []).map((g: any, i: number) => ({
        name: g.serviceName,
        detail: g.roleName ?? undefined,
        matchKey: `guide:${day.dayNumber}:${i}`,
        pos: posOf("g", g),
        roleId: g.roleId ?? null,
        roleName: g.roleName ?? null,
        serviceId: g.serviceId ?? null,
        roleIds: uniqStrings([g.roleId, g._guideRole?.id, ...(g.guideStaffRates ?? []).map((r: any) => r?.roleId)]),
        roleNames: uniqStrings([g.roleName, g._guideRole?.name, ...(g.guideStaffRates ?? []).map((r: any) => r?.roleName)]),
        // Porters are not shown (no row, no guide, no status). They stay in the list so every line keeps its position.
        isPorter: isPorterGuideSelection(g),
      })),
      permit: (day?.permitSelections ?? []).map((p: any) => ({
        name: p.serviceName,
        detail: p.permitName ?? undefined,
        matchKey: "",
        pos: posOf("p", p),
      })),
      activities: (day?.activitySelections ?? []).map((ac: any) => ({
        name: ac.activityName,
        detail: ac.productName ?? undefined,
        matchKey: "",
        pos: posOf("ac", ac),
      })),
      activitySuppliers: (day?.activitySupplierSelections ?? []).map((s: any) => ({
        name: s.vendorName,
        detail: s.activityName ?? undefined,
        matchKey: "",
        pos: posOf("as", s),
      })),
    };
  });
}

/**
 * Group the booking's seeded supplier-status rows by `type:dayNumber` and
 * hand them out in the same order they were seeded in (createdAt ASC, same
 * order BookingSupplierStatusService#autoSeedFromItinerary walked the day's
 * selections in) — so the Nth hotel selection on a day pairs with the Nth
 * seeded hotel status row for that day, matching them positionally the same
 * way `matchKey` above enumerates items positionally.
 */
function groupSuppliersByTypeAndDay(suppliers: BookingSupplierStatus[]) {
  const map = new Map<string, BookingSupplierStatus[]>();
  for (const s of suppliers) {
    const key = `${s.supplierType}:${s.dayNumber ?? ""}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  return map;
}

/** Every active guide / staff member in the inventory, A→Z. */
async function fetchGuideStaff(): Promise<GuideStaff[]> {
  const res = await apiClient.get<any>("/inventory/guide-staff");
  const raw = res.data;
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  return list
    .filter((m) => m?.isActive !== false)
    .map((m) => ({
      id: String(m.id),
      name: String(m.guideName ?? "").trim(),
      roleId: m.roleId ? String(m.roleId) : null,
      roleName: m.roleName ? String(m.roleName) : null,
      serviceIds: Array.isArray(m.serviceIds)
        ? m.serviceIds.map(String)
        : Array.isArray(m.service_ids)
          ? m.service_ids.map(String)
          : [],
    }))
    .filter((m) => m.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every active road captain in the inventory, A→Z. */
async function fetchRoadCaptains(): Promise<RoadCaptainOpt[]> {
  const res = await apiClient.get<any>("/inventory/road-captains");
  const raw = res.data;
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  return list
    .filter((r) => r?.isActive !== false)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name ?? "").trim(),
      phone: r.phone ? String(r.phone) : null,
    }))
    .filter((r) => r.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every active guide / staff member whose ROLE or any ASSIGNED SERVICE is a "Tour Officer"
 * (Settings → Inventory → Guide Staff), A→Z. Matching ignores case and punctuation, so
 * "Tour Officer", "tour-officer" and "TOUR  OFFICER" all count. Never throws: if the list can't
 * be loaded the Tour Officer dropdown is simply empty and nothing else on the page is affected.
 */
const TOUR_OFFICER_KEY = "tourofficer";
async function fetchTourOfficers(): Promise<TourOfficerOpt[]> {
  try {
    const res = await apiClient.get<any>("/inventory/guide-staff");
    const raw = res.data;
    const all: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    const list: any[] = all.filter((m: any) => m?.isActive !== false && String(m?.guideName ?? "").trim());
    const idsOf = (m: any): string[] =>
      Array.isArray(m.serviceIds) ? m.serviceIds.map(String) : Array.isArray(m.service_ids) ? m.service_ids.map(String) : [];
    const roleIsTourOfficer = (m: any) => looseKey(m.roleName ?? m.role_name).includes(TOUR_OFFICER_KEY);

    // Service names are only needed for guides whose role doesn't already match.
    const needServiceLookup = list.some((m: any) => !roleIsTourOfficer(m) && idsOf(m).length > 0);
    const tourOfficerServiceIds = new Set<string>();
    if (needServiceLookup) {
      try {
        for (let page = 1; page <= 50; page++) {
          const r = await apiClient.get<any>("/services", { params: { page, limit: 200 } });
          const rows: any[] = Array.isArray(r.data) ? r.data : Array.isArray(r.data?.data) ? r.data.data : [];
          const total: number = typeof r.data?.total === "number" ? r.data.total : Number.POSITIVE_INFINITY;
          for (const s of rows) if (looseKey(s?.name).includes(TOUR_OFFICER_KEY)) tourOfficerServiceIds.add(String(s.id));
          if (rows.length === 0 || page * 200 >= total) break;
        }
      } catch {
        /* service names unavailable → fall back to the role match only */
      }
    }

    return list
      .filter((m: any) => roleIsTourOfficer(m) || idsOf(m).some((id) => tourOfficerServiceIds.has(id)))
      .map((m: any) => ({
        id: String(m.id),
        name: String(m.guideName).trim(),
        phone: m.contactNumber ? String(m.contactNumber) : m.contact_number ? String(m.contact_number) : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/**
 * Every active in-house vehicle from the inventory, A→Z. Never throws: if the
 * list can't be loaded (e.g. no access) the vehicle dropdown simply keeps
 * showing the vendor's vehicles, exactly as before.
 */
async function fetchInhouseVehicles(): Promise<InhouseVehicleOpt[]> {
  try {
    const res = await apiClient.get<any>("/inventory/inhouse-vehicles");
    const raw = res.data;
    const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    return list
      .filter((v) => v?.isActive !== false)
      .map((v) => ({
        id: String(v.id),
        vehicleNumber: String(v.vehicleNumber ?? "").trim(),
        vehicleName: v.vehicleName ? String(v.vehicleName) : null,
        vehicleTypeId: v.vehicleTypeId ? String(v.vehicleTypeId) : null,
        vehicleTypeName: v.vehicleTypeName ? String(v.vehicleTypeName) : null,
        roadCaptainId: v.roadCaptainId ? String(v.roadCaptainId) : null,
        roadCaptainName: v.roadCaptainName ? String(v.roadCaptainName) : null,
        condition: v.condition === "working" || v.condition === "in_repair" || v.condition === "damaged" ? v.condition : null,
      }))
      .filter((v) => v.vehicleNumber)
      .sort((a, b) => a.vehicleNumber.localeCompare(b.vehicleNumber));
  } catch {
    return [];
  }
}

/** The vehicles registered on a transport vendor (multi-vehicle `vehicles[]`, or the legacy single vehicle). */
function vehiclesFromVendor(vendor: any): TransportVehicle[] {
  const v = vendor && !Array.isArray(vendor.vehicles) && vendor.data && typeof vendor.data === "object" ? vendor.data : vendor;
  const list: any[] =
    Array.isArray(v?.vehicles) && v.vehicles.length > 0
      ? v.vehicles
      : v?.vehicleNumber
        ? [v]
        : [];
  const seen = new Set<string>();
  const out: TransportVehicle[] = [];
  for (const x of list) {
    const vehicleNumber = String(x?.vehicleNumber ?? "").trim();
    if (!vehicleNumber || seen.has(normName(vehicleNumber))) continue;
    seen.add(normName(vehicleNumber));
    out.push({
      vehicleNumber,
      vehicleTypeId: x?.vehicleTypeId ? String(x.vehicleTypeId) : null,
      vehicleTypeName: x?.vehicleTypeName ? String(x.vehicleTypeName) : null,
      roadCaptainId: x?.roadCaptainId ? String(x.roadCaptainId) : null,
      roadCaptainName: x?.roadCaptainName ? String(x.roadCaptainName) : null,
    });
  }
  return out;
}

/**
 * One transport vendor's registered vehicles. The vendor id saved on an
 * itinerary can be stale (vendors are copied per fiscal year, and a vendor may
 * since have been replaced or removed — GET /vendors/:id then answers 404), so
 * the vendor is looked up BY NAME first (preferring the same id, then an exact
 * name match that actually has vehicles) and only falls back to the id.
 * Returns null when no vendor could be found.
 */
async function loadTransportVendorVehicles(id: string, name: string): Promise<TransportVehicle[] | null> {
  try {
    const q = (name ?? "").trim();
    if (q) {
      const res: any = await vendorApi.list({ search: q });
      const rows: any[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const exact = rows.filter((v) => normName(v?.name) === normName(q) || normName(v?.businessName) === normName(q));
      const pick =
        rows.find((v) => String(v?.id) === id) ??
        exact.find((v) => vehiclesFromVendor(v).length > 0) ??
        exact[0];
      if (pick) return vehiclesFromVendor(pick);
    }
    // Last resort: by id. A stale id answers 404 — expected here (the vendor was replaced or
    // removed), so accept it as "not found" instead of letting the API client log an error.
    const byId = await apiClient.get<any>(`/vendors/${id}`, {
      validateStatus: (status) => (status >= 200 && status < 300) || status === 404,
    });
    if (byId.status === 404) return null;
    return vehiclesFromVendor(byId.data);
  } catch {
    return null;
  }
}

/** vendorId → its registered vehicles (null when that vendor couldn't be found). */
async function fetchTransportVehicles(vendors: { id: string; name: string }[]): Promise<Record<string, TransportVehicle[] | null>> {
  const out: Record<string, TransportVehicle[] | null> = {};
  await Promise.all(
    vendors.map(async (v) => {
      out[v.id] = await loadTransportVendorVehicles(v.id, v.name);
    }),
  );
  return out;
}

/**
 * Does this inventory guide belong to the guide picked on the itinerary?
 * True when ANY of these hold:
 *   • the guide is linked to that Guide / Staff service (Inventory → Guide
 *     Staff → Services), or
 *   • the guide's role is the same role (by id, or by name ignoring case and
 *     punctuation) as one carried by the itinerary's guide, or
 *   • the guide's role is named like the itinerary's guide service itself
 *     (e.g. role "Trekking Guide" ↔ service "Trekking Guide").
 * A guide slot with no service and no role at all has nothing to match on,
 * so every guide qualifies.
 */
function staffMatchesGuideItem(s: GuideStaff, item: RowItem): boolean {
  const hasCriteria = !!item.serviceId || !!item.roleIds?.length || !!item.roleNames?.length || !!item.name;
  if (!hasCriteria) return true;
  if (item.serviceId && s.serviceIds.includes(item.serviceId)) return true;
  if (s.roleId && item.roleIds?.includes(s.roleId)) return true;
  const staffRole = looseKey(s.roleName);
  if (staffRole) {
    if ((item.roleNames ?? []).some((r) => looseKey(r) === staffRole)) return true;
    if (looseKey(item.name) === staffRole) return true;
  }
  return false;
}

// ── Column-group colours ────────────────────────────────────────────────────
// Every class string is written out in full (no string-building) so Tailwind
// can see and generate it.

type GroupKey = "day" | "stay" | "transport" | "flight" | "guide" | "permit" | "activities" | "suppliers";

const THEME: Record<
  GroupKey,
  { banner: string; th: string; tdEven: string; tdOdd: string; edge: string }
> = {
  day: {
    banner: "bg-slate-700 text-white",
    th: "bg-slate-200 text-slate-800 border-b-slate-300",
    tdEven: "bg-slate-50 border-b-slate-200",
    tdOdd: "bg-slate-100/80 border-b-slate-200",
    edge: "border-l-slate-400",
  },
  stay: {
    banner: "bg-violet-600 text-white",
    th: "bg-violet-100 text-violet-800 border-b-violet-200",
    tdEven: "bg-violet-50/50 border-b-violet-100",
    tdOdd: "bg-violet-50 border-b-violet-100",
    edge: "border-l-violet-300",
  },
  transport: {
    banner: "bg-sky-600 text-white",
    th: "bg-sky-100 text-sky-800 border-b-sky-200",
    tdEven: "bg-sky-50/50 border-b-sky-100",
    tdOdd: "bg-sky-50 border-b-sky-100",
    edge: "border-l-sky-300",
  },
  flight: {
    banner: "bg-amber-500 text-white",
    th: "bg-amber-100 text-amber-900 border-b-amber-200",
    tdEven: "bg-amber-50/50 border-b-amber-100",
    tdOdd: "bg-amber-50 border-b-amber-100",
    edge: "border-l-amber-300",
  },
  guide: {
    banner: "bg-emerald-600 text-white",
    th: "bg-emerald-100 text-emerald-800 border-b-emerald-200",
    tdEven: "bg-emerald-50/50 border-b-emerald-100",
    tdOdd: "bg-emerald-50 border-b-emerald-100",
    edge: "border-l-emerald-300",
  },
  permit: {
    banner: "bg-rose-600 text-white",
    th: "bg-rose-100 text-rose-800 border-b-rose-200",
    tdEven: "bg-rose-50/50 border-b-rose-100",
    tdOdd: "bg-rose-50 border-b-rose-100",
    edge: "border-l-rose-300",
  },
  activities: {
    banner: "bg-teal-600 text-white",
    th: "bg-teal-100 text-teal-800 border-b-teal-200",
    tdEven: "bg-teal-50/50 border-b-teal-100",
    tdOdd: "bg-teal-50 border-b-teal-100",
    edge: "border-l-teal-300",
  },
  suppliers: {
    banner: "bg-fuchsia-600 text-white",
    th: "bg-fuchsia-100 text-fuchsia-800 border-b-fuchsia-200",
    tdEven: "bg-fuchsia-50/50 border-b-fuchsia-100",
    tdOdd: "bg-fuchsia-50 border-b-fuchsia-100",
    edge: "border-l-fuchsia-300",
  },
};

/**
 * The locked Day columns (Date + Program / Activity of the Day) stay on the left while the table scrolls sideways. The Date
 * column has a fixed width so the Program column knows how far from the left edge to lock; the Program column carries a thin
 * edge so scrolled columns visibly slide under the pair.
 */
const STICKY_DATE_WIDTH = 150;
const STICKY_DATE_STYLE = { width: STICKY_DATE_WIDTH, minWidth: STICKY_DATE_WIDTH, maxWidth: STICKY_DATE_WIDTH } as const;
const STICKY_PROGRAM_EDGE = "shadow-[2px_0_0_0_rgba(148,163,184,0.6)]";

const TH_BASE = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap border-b";
const TD_BASE = "px-3 py-3 text-xs align-top border-b";

/** Column-heading cell classes; `first` puts a coloured divider on the group's left edge. */
const thc = (g: GroupKey, first = false) =>
  `${TH_BASE} ${THEME[g].th} sec-${g}${first ? ` border-l-2 ${THEME[g].edge}` : ""}`;

/** Body cell classes for a group (alternating tint per row); `extra` adds sizing/typography. */
const tdc = (g: GroupKey, odd: boolean, extra = "", first = false) =>
  `${TD_BASE} ${odd ? THEME[g].tdOdd : THEME[g].tdEven} sec-${g}${extra ? ` ${extra}` : ""}${
    first ? ` border-l-2 ${THEME[g].edge}` : ""
  }`;

/**
 * PNR cell — Ticketing types it in; it saves on blur / Enter (Esc reverts). Read-only text for
 * anyone who isn't Ticketing (or an Admin). Saved through the Ticketing record of that flight, so the
 * Ticketing tab shows the same PNR.
 */
function PnrCell({
  saved,
  canEdit,
  saving,
  onSave,
}: {
  saved: string;
  canEdit: boolean;
  saving?: boolean;
  onSave: (pnr: string) => void;
}) {
  const [value, setValue] = useState(saved);
  useEffect(() => {
    setValue(saved);
  }, [saved]);

  if (!canEdit) {
    return saved ? (
      <span className="font-mono text-xs font-semibold tracking-widest text-slate-700">{saved}</span>
    ) : (
      <span className="text-slate-300">—</span>
    );
  }

  const commit = () => {
    const next = value.trim().toUpperCase();
    setValue(next);
    if (next !== saved) onSave(next);
  };

  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setValue(saved);
          (e.target as HTMLInputElement).blur();
        }
      }}
      disabled={saving}
      maxLength={20}
      placeholder="Enter PNR"
      spellCheck={false}
      className="h-8 w-full min-w-[120px] max-w-[150px] rounded-md border border-amber-200 bg-white px-2 font-mono text-xs font-semibold uppercase tracking-widest text-slate-700 shadow-xs outline-none placeholder:font-sans placeholder:text-[11px] placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-200 disabled:opacity-60"
    />
  );
}

/**
 * TTL (ticketing time limit) date cell — DD-MM-YYYY input with a calendar button (the app's shared
 * DatePickerInput). Ticketing picks the date; the exact time can be refined on the Ticketing tab and
 * is shown under the date when it isn't the end of the day. Clearing the box clears the time limit.
 */
function TtlDateCell({
  saved,
  time,
  canEdit,
  onSave,
}: {
  /** YYYY-MM-DD (Nepal calendar day) or "". */
  saved: string;
  /** "HH:mm" Nepal time of the saved time limit, if any. */
  time: string | null;
  canEdit: boolean;
  onSave: (ttlDate: string | null) => void;
}) {
  const timeNote = time && time !== "23:59" ? <div className="mt-0.5 text-[10px] text-slate-400">{time} NPT</div> : null;

  if (!canEdit) {
    if (!saved) return <span className="text-slate-300">—</span>;
    const d = new Date(saved + "T00:00:00");
    return (
      <div>
        <span className="font-medium text-slate-700">{Number.isNaN(d.getTime()) ? saved : format(d, "d MMM yyyy")}</span>
        {timeNote}
      </div>
    );
  }

  return (
    <div>
      <DatePickerInput
        value={saved}
        onChange={(next) => {
          if ((next || "") !== saved) onSave(next || null);
        }}
        className="h-8 rounded-md border-amber-200 bg-white px-2 pr-8 text-xs shadow-xs"
      />
      {timeNote}
    </div>
  );
}

/**
 * Arrival / Departure cell of ONE flight line — a flight number plus a time. Typed in by the SALES
 * department only; everyone else sees read-only text. Each box saves on blur / Enter (Esc reverts) and
 * sends ONLY the field that changed, so the flight number and the time can never overwrite each other.
 * Times are 24-hour "HH:mm". Stored on the flight's Ticketing record, next to PNR / TTL.
 */
function SalesFlightInfoCell({
  savedFlightNumber,
  savedTime,
  canEdit,
  onSave,
  flightPlaceholder,
}: {
  savedFlightNumber: string;
  /** "HH:mm" or "". */
  savedTime: string;
  canEdit: boolean;
  /** Rejects when the save fails, so the boxes can fall back to what is saved. */
  onSave: (patch: { flightNumber?: string | null; time?: string | null }) => Promise<unknown>;
  flightPlaceholder: string;
}) {
  const [flightNumber, setFlightNumber] = useState(savedFlightNumber);
  const [time, setTime] = useState(savedTime);
  // Separate effects: a refetch after saving one box must not reset the other box while it is being typed in.
  useEffect(() => {
    setFlightNumber(savedFlightNumber);
  }, [savedFlightNumber]);
  useEffect(() => {
    setTime(savedTime);
  }, [savedTime]);

  if (!canEdit) {
    if (!savedFlightNumber && !savedTime) return <span className="text-slate-300">—</span>;
    return (
      <div className="leading-tight">
        <div className="font-medium text-slate-700">{savedFlightNumber || "—"}</div>
        {savedTime && <div className="text-[11px] text-slate-400">{savedTime}</div>}
      </div>
    );
  }

  const commitFlightNumber = () => {
    const next = flightNumber.trim().replace(/\s+/g, " ").toUpperCase();
    setFlightNumber(next);
    if (next === savedFlightNumber) return;
    onSave({ flightNumber: next || null }).catch(() => setFlightNumber(savedFlightNumber));
  };
  const commitTime = () => {
    if (time === savedTime) return;
    onSave({ time: time || null }).catch(() => setTime(savedTime));
  };

  const inputCls =
    "h-8 rounded-md border border-amber-200 bg-white px-2 text-xs text-slate-700 shadow-xs outline-none placeholder:text-[11px] placeholder:text-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-200";

  return (
    <div className="flex items-center gap-1.5">
      <input
        value={flightNumber}
        onChange={(e) => setFlightNumber(e.target.value.replace(/[^A-Za-z0-9 -]/g, ""))}
        onBlur={commitFlightNumber}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setFlightNumber(savedFlightNumber);
            (e.target as HTMLInputElement).blur();
          }
        }}
        maxLength={20}
        placeholder={flightPlaceholder}
        spellCheck={false}
        aria-label={flightPlaceholder}
        className={`${inputCls} w-[88px] font-mono font-semibold uppercase tracking-wide placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal`}
      />
      <input
        type="time"
        value={time}
        onChange={(e) => setTime(e.target.value)}
        onBlur={commitTime}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setTime(savedTime);
            (e.target as HTMLInputElement).blur();
          }
        }}
        aria-label={`${flightPlaceholder} time`}
        className={`${inputCls} w-[96px]`}
      />
    </div>
  );
}

/** The four booking statuses a flight can have (shared with the Ticketing dashboard's row status). */
const FLIGHT_STATUS_LABEL: Record<DashboardLineStatus, string> = {
  confirmed: "Confirmed",
  issued: "Issued",
  wait_listed: "Waitlisted",
  cancelled: "Cancelled",
  not_available: "Not Available",
};
const FLIGHT_STATUS_CLASS: Record<DashboardLineStatus | "unset", string> = {
  confirmed: "bg-emerald-50 text-emerald-600 border-emerald-200",
  issued: "bg-sky-50 text-sky-600 border-sky-200",
  wait_listed: "bg-amber-50 text-amber-600 border-amber-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
  not_available: "bg-slate-100 text-slate-600 border-slate-300",
  unset: "bg-white text-slate-400 border-slate-200",
};
const FLIGHT_PENDING_CLASS = "bg-amber-50 text-amber-600 border-amber-200";
const FLIGHT_STATUS_ORDER: DashboardLineStatus[] = ["confirmed", "issued", "wait_listed", "cancelled", "not_available"];

/**
 * Booking status of ONE flight: Confirmed / Waitlisted / Cancelled / Not Available. Only Ticketing (or an
 * Admin) can change it; everyone else sees it as a chip. It is the same status the Ticketing dashboard
 * shows for that row, so both screens always agree.
 */
function FlightStatusCell({
  status,
  canEdit,
  disabled,
  onChange,
}: {
  // "pending" is set by an amendment (the flight has to be confirmed again); it is shown, never picked.
  status: DashboardLineStatus | "pending" | "";
  canEdit: boolean;
  disabled: boolean;
  onChange: (next: DashboardLineStatus) => void;
}) {
  const cls = status === "pending" ? FLIGHT_PENDING_CLASS : FLIGHT_STATUS_CLASS[status || "unset"];
  if (!canEdit) {
    return (
      <span
        title="Only the Ticketing department (or an Admin) can change this status"
        className={`inline-flex h-7 items-center px-3 text-[11px] font-semibold rounded-full border ${cls}`}
      >
        {status === "pending" ? "Pending" : status ? FLIGHT_STATUS_LABEL[status] : "—"}
      </span>
    );
  }
  return (
    <Select value={status || undefined} onValueChange={(v) => onChange(v as DashboardLineStatus)} disabled={disabled}>
      <SelectTrigger size="sm" className={`h-7 px-2 text-[11px] font-semibold rounded-full border ${cls}`}>
        <SelectValue placeholder="Select status" />
      </SelectTrigger>
      <SelectContent>
        {status === "pending" && (
          <SelectItem value="pending" disabled className="text-xs">
            Pending
          </SelectItem>
        )}
        {FLIGHT_STATUS_ORDER.map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {FLIGHT_STATUS_LABEL[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Wraps an image ticket (JPG / PNG / WEBP) in a one-page PDF, entirely in the browser, so every ticket can be viewed in
 * the PDF viewer. The image is re-encoded as JPEG (white behind transparency) and embedded; the page is A4-wide
 * (595 pt) and as tall as the image needs. The stored file is never changed — Download still gives the original.
 */
async function imageBlobToPdfBlob(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  const jpeg = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image"))), "image/jpeg", 0.92),
  );
  const jpegBytes = new Uint8Array(await jpeg.arrayBuffer());

  const pw = 595;
  const ph = Math.max(1, Math.round((pw * canvas.height) / canvas.width));
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const startObject = (n: number) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
  };

  push("%PDF-1.4\n");
  startObject(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  startObject(2);
  push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  startObject(3);
  push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`);
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  startObject(4);
  push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  startObject(5);
  push(
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  push(jpegBytes);
  push("\nendstream\nendobj\n");
  const xrefAt = length;
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  for (let n = 1; n <= 5; n++) xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

/** "1.2 MB" / "340 KB" */
function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatTicketUploadedOn(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Viewer for ALL tickets of ONE flight: a list on the left (name, size, who / when), a preview of the selected file
 * on the right (PDF or image, fetched with the user's token), and View / Download / Remove per file. Ticketing
 * (canUpload) can also add more files from here.
 */
function TicketViewerDialog({
  open,
  onOpenChange,
  title,
  files,
  canUpload,
  uploading,
  removingId,
  onPickFiles,
  onRemove,
  onDownload,
  fetchBlob,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  files: TicketFile[];
  canUpload: boolean;
  uploading: boolean;
  removingId: string | null;
  onPickFiles: () => void;
  onRemove: (file: TicketFile) => void;
  onDownload: (file: TicketFile) => void;
  fetchBlob: (file: TicketFile) => Promise<Blob>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const [previewState, setPreviewState] = useState<"idle" | "loading" | "error">("idle");

  // Keep a valid file selected: the first one when opened, a neighbour after the selected one is removed.
  useEffect(() => {
    if (!open) return;
    if (files.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !files.some((f) => f.id === selectedId)) setSelectedId(files[0].id);
  }, [open, files, selectedId]);

  const selected = files.find((f) => f.id === selectedId) ?? null;
  const selectedFileId = selected?.id ?? null;

  // Load the selected file as a blob URL (revoked when the selection changes or the dialog closes).
  useEffect(() => {
    if (!open || !selected) {
      setPreview(null);
      setPreviewState("idle");
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setPreview(null);
    setPreviewState("loading");
    fetchBlob(selected)
      .then(async (blob) => {
        // PDF mode: a PDF is shown as is; an image ticket is wrapped in a one-page PDF. If that fails, show the image itself.
        let shown: Blob = new Blob([blob], { type: selected.mime || blob.type });
        if (selected.mime.startsWith("image/")) {
          try {
            shown = await imageBlobToPdfBlob(blob);
          } catch {
            /* keep the image */
          }
        }
        if (cancelled) return;
        objectUrl = URL.createObjectURL(shown);
        setPreview({ url: objectUrl, mime: shown.type });
        setPreviewState("idle");
      })
      .catch(() => {
        if (!cancelled) setPreviewState("error");
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedFileId]);

  const isImage = (mime: string) => mime.startsWith("image/"); // only when the PDF conversion failed

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Tickets — {title}</DialogTitle>
          <DialogDescription>
            {files.length} {files.length === 1 ? "file" : "files"} uploaded for this flight. Select a file to view it as a PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 gap-3 md:grid-cols-[280px_1fr]">
          <div className="flex min-h-0 flex-col gap-2">
            <ul className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
              {files.length === 0 && <li className="rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-400">No tickets uploaded yet.</li>}
              {files.map((f) => {
                const active = f.id === selectedId;
                const when = formatTicketUploadedOn(f.uploadedAt);
                return (
                  <li
                    key={f.id}
                    className={`rounded-md border p-2 ${active ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}
                  >
                    <button type="button" onClick={() => setSelectedId(f.id)} className="block w-full text-left">
                      <div className="truncate text-xs font-semibold text-slate-800" title={f.name}>
                        {f.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {[formatFileSize(f.size), when, f.uploadedByName ? `by ${f.uploadedByName}` : null].filter(Boolean).join(" · ")}
                      </div>
                    </button>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onDownload(f)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Download className="size-3" /> Download
                      </button>
                      {canUpload && (
                        <button
                          type="button"
                          disabled={removingId === f.id}
                          onClick={() => {
                            if (window.confirm(`Remove "${f.name}"?`)) onRemove(f);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {removingId === f.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Remove
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {canUpload && (
              <button
                type="button"
                onClick={onPickFiles}
                disabled={uploading}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                Add more tickets
              </button>
            )}
          </div>

          <div className="flex h-[55vh] min-h-[260px] flex-col overflow-hidden rounded-md border border-slate-200 bg-slate-50">
            {selected && preview && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
                <span className="truncate text-xs font-medium text-slate-700">{selected.name}</span>
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 hover:underline"
                >
                  <ExternalLink className="size-3" /> Open in new tab
                </a>
              </div>
            )}
            <div className="flex min-h-0 flex-1 items-center justify-center">
              {!selected ? (
                <span className="text-xs text-slate-400">Nothing to preview</span>
              ) : previewState === "loading" ? (
                <Loader2 className="size-5 animate-spin text-slate-400" />
              ) : previewState === "error" ? (
                <span className="px-4 text-center text-xs text-rose-600">Could not load this ticket. Try Download instead.</span>
              ) : preview && isImage(preview.mime) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.url} alt={selected.name} className="max-h-full max-w-full object-contain" />
              ) : preview ? (
                <iframe src={`${preview.url}#toolbar=1&navpanes=0&view=FitH`} title={selected.name} className="size-full border-0 bg-white" />
              ) : null}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Issued-ticket cell of ONE flight. Ticketing (or an Admin) uploads one or MORE tickets the airline issued — PDF or
 * image — and can add more or remove any of them; everyone else who can open the booking (Sales) can view and download
 * all of them. The files live on the flight's Ticketing record, so the Ticketing tab and this table always agree.
 */
function TicketCell({
  line,
  title,
  canUpload,
  uploading,
  removingId,
  onUpload,
  onRemove,
  onDownload,
  fetchBlob,
}: {
  line: TicketingLine | undefined;
  /** Short label of the flight, shown in the viewer's heading. */
  title: string;
  canUpload: boolean;
  uploading: boolean;
  removingId: string | null;
  onUpload: (files: File[]) => void;
  onRemove: (file: TicketFile) => void;
  onDownload: (file: TicketFile) => void;
  fetchBlob: (file: TicketFile) => Promise<Blob>;
}) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const files = line?.ticketFiles ?? [];

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // so picking the same files again still fires onChange
    if (picked.length === 0) return;
    if (picked.length > TICKET_MAX_FILES_PER_UPLOAD) {
      toast({ title: "Too many files", description: `Upload at most ${TICKET_MAX_FILES_PER_UPLOAD} files at a time.`, variant: "destructive" });
      return;
    }
    if (files.length + picked.length > TICKET_MAX_FILES_PER_LINE) {
      toast({ title: "Too many tickets", description: `A flight can hold at most ${TICKET_MAX_FILES_PER_LINE} ticket files.`, variant: "destructive" });
      return;
    }
    const bad = picked.find((f) => !TICKET_FILE_TYPES.includes(f.type));
    if (bad) {
      toast({ title: "Unsupported file", description: `"${bad.name}" must be a PDF, JPG, PNG or WEBP file.`, variant: "destructive" });
      return;
    }
    const big = picked.find((f) => f.size > TICKET_FILE_MAX_BYTES);
    if (big) {
      toast({ title: "File too large", description: `"${big.name}" is over 10 MB.`, variant: "destructive" });
      return;
    }
    onUpload(picked);
  };

  const iconBtn =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-xs hover:bg-slate-50 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex items-center gap-1.5">
      {canUpload && (
        <input ref={inputRef} type="file" multiple accept={TICKET_FILE_ACCEPT} onChange={pick} className="hidden" tabIndex={-1} />
      )}

      {files.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => setViewerOpen(true)}
            title="View all uploaded tickets of this flight"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <Eye className="size-3.5 shrink-0" />
            View tickets ({files.length})
          </button>
          {canUpload && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              title="Add more tickets"
              aria-label="Add more tickets"
              className={iconBtn}
            >
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
            </button>
          )}
        </>
      ) : canUpload ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          title="Upload the issued tickets — one or several (PDF, JPG, PNG or WEBP, up to 10 MB each)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-800 shadow-xs hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5 shrink-0" />}
          Upload ticket
        </button>
      ) : (
        <span className="text-[11px] text-slate-400" title="Ticketing has not uploaded the issued ticket yet">
          Not uploaded
        </span>
      )}

      <TicketViewerDialog
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        title={title}
        files={files}
        canUpload={canUpload}
        uploading={uploading}
        removingId={removingId}
        onPickFiles={() => inputRef.current?.click()}
        onRemove={onRemove}
        onDownload={onDownload}
        fetchBlob={fetchBlob}
      />
    </div>
  );
}

/** "yyyy-MM-dd" of an instant on the Nepal calendar. */
const nptDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
/** "HH:mm" of an instant in Nepal time. */
// ── Transport vendor / route assignment (itinerary table ONLY) ─────────────────────────
// The vendor, the service / route and the typed road captain picked here are saved ONLY on the line's
// `vehicleAssignments` (the Itinerary table's own record). They never touch the itinerary's transport selections, so
// the costing sheet, pricing and invoices are NOT affected.

/** Prefix on a Vehicle Number option id that marks a transport VENDOR (so it can't be mistaken for a vehicle number). */
const VENDOR_OPTION_PREFIX = "vendor:";

interface TransportVendorOpt {
  id: string;
  name: string;
}

/** Every vendor of the "Transport" category, A→Z. Never throws: on failure the dropdown simply has no "Vendors" section. */
async function fetchTransportVendorList(): Promise<TransportVendorOpt[]> {
  try {
    const cats: any = await fetchVendorCategories();
    const transport = (Array.isArray(cats) ? cats : []).find((c: any) => looseKey(c?.name) === "transport");
    if (!transport?.id) return [];
    const out = new Map<string, TransportVendorOpt>();
    for (let page = 1; page <= 10; page++) {
      const res: any = await vendorApi.list({ categoryId: String(transport.id), page, limit: 200 } as any);
      const rows: any[] = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      for (const v of rows) {
        const id = v?.id ? String(v.id) : "";
        const name = String(v?.name ?? v?.businessName ?? "").trim();
        if (id && name && !out.has(id)) out.set(id, { id, name });
      }
      const total = Number(res?.total ?? 0);
      if (rows.length === 0 || !total || out.size >= total) break;
    }
    return Array.from(out.values()).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** One service / route a transport vendor offers. */
interface VendorRouteOpt {
  id: string;
  name: string;
  /** The vehicle types the vendor prices this route for. */
  sub: string | null;
  /** The same vehicle types as structured data (id is null when the vendor's row has none). */
  vehicleTypes: Array<{ id: string | null; name: string }>;
}

/**
 * The services / routes of one transport vendor: its own Transport pricing rows, else those of the inventory service
 * it is linked to. Read-only; never throws (an unreadable vendor just has an empty list).
 */
async function fetchVendorRoutes(vendorId: string): Promise<VendorRouteOpt[]> {
  try {
    const raw: any = await vendorApi.get(vendorId);
    const v: any = raw && raw.data && typeof raw.data === "object" && !Array.isArray(raw.transportVendorRates) ? raw.data : raw;
    let rates: any[] = Array.isArray(v?.transportVendorRates) ? [...v.transportVendorRates] : [];
    if (rates.length === 0 && v?.selectedInventoryVendorId) {
      let ids: string[];
      try {
        const parsed = JSON.parse(String(v.selectedInventoryVendorId));
        ids = Array.isArray(parsed) ? parsed.map(String) : [String(v.selectedInventoryVendorId)];
      } catch {
        ids = [String(v.selectedInventoryVendorId)];
      }
      const linked = await Promise.allSettled(ids.map((sid) => serviceApi.get(sid)));
      for (const r of linked) {
        if (r.status === "fulfilled" && Array.isArray((r.value as any)?.transportVendorRates)) rates.push(...(r.value as any).transportVendorRates);
      }
    }
    const byKey = new Map<string, { id: string; name: string; types: Set<string>; typeOpts: Map<string, { id: string | null; name: string }> }>();
    for (const r of rates) {
      const name = String(r?.serviceName ?? r?.routeType ?? "").trim();
      if (!name) continue;
      const key = r?.serviceId ? String(r.serviceId) : `name:${normName(name)}`;
      if (!byKey.has(key)) byKey.set(key, { id: key, name, types: new Set(), typeOpts: new Map() });
      const type = String(r?.vehicleTypeName ?? r?.vehicleType ?? "").trim();
      if (type) {
        byKey.get(key)!.types.add(type);
        const typeOpts = byKey.get(key)!.typeOpts;
        if (!typeOpts.has(looseKey(type))) typeOpts.set(looseKey(type), { id: r?.vehicleTypeId ? String(r.vehicleTypeId) : null, name: type });
      }
    }
    // Older vendors kept their routes as "meals & extras" rows carrying a routeType.
    if (byKey.size === 0 && Array.isArray(v?.mealExtraServices)) {
      for (const m of v.mealExtraServices) {
        const name = String(m?.routeType ?? "").trim();
        if (!name) continue;
        const key = `name:${normName(name)}`;
        if (!byKey.has(key)) byKey.set(key, { id: key, name, types: new Set(), typeOpts: new Map() });
        const type = String(m?.vehicleType ?? "").trim();
        if (type) {
          byKey.get(key)!.types.add(type);
          const typeOpts = byKey.get(key)!.typeOpts;
          if (!typeOpts.has(looseKey(type))) typeOpts.set(looseKey(type), { id: null, name: type });
        }
      }
    }
    return Array.from(byKey.values())
      .map((r) => ({
        id: r.id,
        name: r.name,
        sub: r.types.size ? Array.from(r.types).slice(0, 4).join(" · ") : null,
        vehicleTypes: Array.from(r.typeOpts.values()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/**
 * A plain typeable text field (used for the Road Captain once a vendor route is picked). Saves on blur / Enter,
 * Esc reverts. Nothing is saved while typing, so every keystroke does not hit the API.
 */
function TypedCaptainInput({
  value,
  onCommit,
  disabled,
  placeholder = "Type road captain name",
}: {
  value: string;
  onCommit: (next: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const next = draft.trim();
    if (next !== value.trim()) onCommit(next);
  };
  return (
    <input
      type="text"
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      title={value || undefined}
      // The field is exactly as wide as what is typed in it (the placeholder's width while empty), never wider than its cell.
      style={{ width: `${Math.max(draft.length || placeholder.length, 6) + 3}ch`, maxWidth: "100%" }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="h-8 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 shadow-xs outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

/**
 * "View more" of a vehicle line that has a vendor picked: the vendor's services / routes as a selectable list;
 * once one is picked, the Road Captain is typed in (not picked from a list).
 */
function VendorRouteDialog({
  vendorId,
  vendorName,
  title,
  selectedServiceId,
  captainName,
  disabled,
  onSelectRoute,
  onClearRoute,
  onCommitCaptain,
  onRemoveVendor,
  onClose,
}: {
  vendorId: string;
  vendorName: string;
  title: string;
  selectedServiceId: string | null;
  captainName: string;
  disabled?: boolean;
  onSelectRoute: (route: VendorRouteOpt) => void;
  onClearRoute: () => void;
  onCommitCaptain: (name: string) => void;
  onRemoveVendor: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const { data: routes = [], isLoading } = useQuery({
    queryKey: ["booking-itinerary-vendor-routes", vendorId],
    queryFn: () => fetchVendorRoutes(vendorId),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const q = query.trim().toLowerCase();
  const shown = q ? routes.filter((r) => r.name.toLowerCase().includes(q) || (r.sub ?? "").toLowerCase().includes(q)) : routes;
  const selected = selectedServiceId ? routes.find((r) => r.id === selectedServiceId) : undefined;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vendorName}</DialogTitle>
          <DialogDescription>
            {title} — pick the service / route, then type the road captain. This only updates the itinerary table; costing and invoices are not changed.
          </DialogDescription>
        </DialogHeader>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Service / Route</span>
            {selectedServiceId && !disabled && (
              <button type="button" onClick={onClearRoute} className="text-[11px] font-medium text-rose-500 hover:underline">
                Clear route
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search services / routes…"
              className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
            />
          </div>
          <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-slate-100 p-1" onWheel={(e) => e.stopPropagation()}>
            {isLoading ? (
              <div className="px-2 py-4 text-center text-xs text-slate-400">Loading services / routes…</div>
            ) : shown.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-slate-400">
                {routes.length === 0 ? "This vendor has no services / routes set up" : "No results match your search"}
              </div>
            ) : (
              shown.map((r) => {
                const isSel = r.id === selectedServiceId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectRoute(r)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 ${
                      isSel ? "bg-sky-50 font-semibold text-slate-800" : "text-slate-700"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{r.name}</span>
                      {r.sub && <span className="block truncate text-[10px] font-normal text-slate-400">{r.sub}</span>}
                    </span>
                    {isSel && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {selectedServiceId && (
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Road Captain</div>
            <TypedCaptainInput value={captainName} onCommit={onCommitCaptain} disabled={disabled} />
            <p className="mt-1 text-[10px] text-slate-400">
              Type the name — it saves when you leave the field or press Enter.
              {selected ? ` Route: ${selected.name}.` : ""}
            </p>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          {!disabled ? (
            <button type="button" onClick={onRemoveVendor} className="text-xs font-medium text-rose-500 hover:underline">
              Remove vendor
            </button>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A vehicle type of the inventory (Settings → Inventory → Vehicle Types) — the choices of "Vehicle Booked". */
interface VehicleTypeOpt {
  id: string;
  name: string;
}

/**
 * Every active vehicle type, in the inventory's own order. Never throws: if the list can't be loaded the
 * "Vehicle Booked" dropdown of the View more panel is simply empty and everything else works as before.
 */
async function fetchVehicleTypes(): Promise<VehicleTypeOpt[]> {
  try {
    const res = await apiClient.get<any>("/inventory/vehicle-types");
    const raw = res.data;
    const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    return list
      .filter((t) => t?.id && String(t?.name ?? "").trim() && t?.isActive !== false)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || String(a.name).localeCompare(String(b.name)))
      .map((t) => ({ id: String(t.id), name: String(t.name).trim() }));
  } catch {
    return [];
  }
}

const nptTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit", hour12: false });

/**
 * Generic searchable dropdown (popover list) used for Vehicle Number and Road
 * Captain. Same approach as GuideCell — a popover anchored to the button, so
 * it works with an empty selection — but not tied to guide/staff data.
 *
 * The currently saved value is always kept in the list, even if it has since
 * been removed from the inventory, so it never disappears from its own dropdown.
 */
function PickerCell({
  valueLabel,
  selectedId,
  options,
  placeholder,
  searchPlaceholder,
  notice,
  emptyText,
  onSelect,
  onClear,
  disabled,
  loading,
  loadingText,
  allowCustom,
}: {
  valueLabel: string;
  selectedId: string | null;
  options: PickerOption[];
  placeholder: string;
  searchPlaceholder: string;
  notice?: string;
  emptyText: string;
  onSelect: (id: string) => void;
  onClear?: () => void;
  disabled?: boolean;
  loading?: boolean;
  loadingText: string;
  /** Lets the user type a value that isn't in the list (e.g. a vehicle the vendor record doesn't have yet). */
  allowCustom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const list =
    selectedId && !options.some((o) => o.id === selectedId)
      ? [{ id: selectedId, label: valueLabel || selectedId }, ...options]
      : options;
  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((o) => o.label.toLowerCase().includes(q) || (o.sub ?? "").toLowerCase().includes(q)) : list;
  const customValue = query.trim();
  const showCustom = !!allowCustom && customValue !== "" && !list.some((o) => o.label.toLowerCase() === customValue.toLowerCase());

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title={valueLabel || undefined}
          disabled={disabled || loading}
          className="flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-white px-2 text-left text-xs shadow-xs transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className={`truncate ${valueLabel ? "font-medium text-slate-700" : "text-slate-400"}`}>
            {loading ? loadingText : valueLabel || placeholder}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} className="z-[60] w-64 overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
          />
        </div>
        {notice && (
          <div className="border-b border-amber-100 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-snug text-amber-700">
            {notice}
          </div>
        )}
        <div className="max-h-64 overflow-y-auto p-1" onWheel={(e) => e.stopPropagation()}>
          {onClear && selectedId && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
                onClear();
              }}
              className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-xs text-rose-500 hover:bg-rose-50"
            >
              Clear selection
            </button>
          )}
          {showCustom && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
                onSelect(customValue);
              }}
              className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-xs font-medium text-sky-700 hover:bg-sky-50"
            >
              Use “{customValue}”
            </button>
          )}
          {shown.length === 0 ? (
            !showCustom && (
              <div className="px-2 py-3 text-center text-xs text-slate-400">
                {list.length === 0 ? emptyText : "No results match your search"}
              </div>
            )
          ) : (
            shown.map((o, idx) => {
              const selected = selectedId === o.id;
              const showHeading = !!o.group && (idx === 0 || shown[idx - 1].group !== o.group);
              return (
                <Fragment key={o.id}>
                  {showHeading && (
                    <div className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{o.group}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                      onSelect(o.id);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-100 ${
                      selected ? "bg-slate-50 font-semibold text-slate-800" : "text-slate-700"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{o.label}</span>
                      {o.sub && <span className="block truncate text-[10px] text-slate-400">{o.sub}</span>}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                  </button>
                </Fragment>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function StatusCell({
  supplier,
  onChange,
  disabled,
  canEdit,
  locked,
  confirmBlockedReason,
}: {
  supplier: BookingSupplierStatus | undefined;
  onChange: (id: string, status: SupplierBookingStatusValue) => void;
  disabled: boolean;
  /** When set, "Confirmed" cannot be picked and this says why (e.g. a vehicle number / vendor is missing). */
  confirmBlockedReason?: string | null;
  /** Only the department that owns this supplier type, a Super Admin or an Admin may change a status. */
  canEdit: boolean;
  /** The booking is confirmed — nothing can be changed any more. */
  locked?: boolean;
}) {
  if (!supplier) {
    return <span className="text-[10px] text-slate-300 italic">Not synced</span>;
  }

  if (!canEdit) {
    return (
      <span
        title={locked ? "This booking is confirmed and locked" : "Only the department that owns this service (or an Admin) can change this status"}
        className={`inline-flex h-7 items-center px-3 text-[11px] font-semibold rounded-full border ${STATUS_CLASS[supplier.status]}`}
      >
        {STATUS_LABEL[supplier.status]}
      </span>
    );
  }

  return (
    <Select
      value={supplier.status}
      onValueChange={(v) => onChange(supplier.id, v as SupplierBookingStatusValue)}
      disabled={disabled}
    >
      <SelectTrigger
        size="sm"
        title={confirmBlockedReason && supplier.status !== "confirmed" ? confirmBlockedReason : undefined}
        className={`h-7 px-2 text-[11px] font-semibold rounded-full border ${STATUS_CLASS[supplier.status]}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(STATUS_LABEL) as SupplierBookingStatusValue[])
          // "Booked" is Transport-only (vehicle details are added closer to the operation date) and
          // "Planned" is Guide-only. A line already holding one of them keeps it in its list.
          .filter((s) => {
            if (s === "booked") return supplier.supplierType === "transport" || supplier.status === "booked";
            if (s === "planned") return supplier.supplierType === "guide" || supplier.status === "planned";
            return true;
          })
          .map((s) => {
          const blocked = s === "confirmed" && !!confirmBlockedReason && supplier.status !== "confirmed";
          return (
            <SelectItem key={s} value={s} className="text-xs" disabled={blocked} title={blocked ? confirmBlockedReason ?? undefined : undefined}>
              {STATUS_LABEL[s]}
              {blocked ? " — select vehicle number or vendor first" : ""}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function ItemCell({ items, heldRooms = 0 }: { items: RowItem[]; heldRooms?: number }) {
  if (items.length === 0) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={i} className="leading-tight">
          <div className="font-medium text-slate-700">{it.name}</div>
          {it.detail && <div className="text-[11px] text-slate-400">{it.detail}</div>}
          {/* Block bookings: a heads-up only — nothing is blocked or disabled because of it. */}
          {heldRooms > 0 && it.listedRooms != null && it.listedRooms < heldRooms && (
            <div
              className="mt-0.5 text-[10.5px] font-medium text-amber-600"
              title="Notice only — you can still use every feature for this hotel."
            >
              Heads-up: this block holds {heldRooms} rooms, the hotel lists {it.listedRooms}.
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * "Finalize Booking" / "Re-open" of a Pre / Post night (Stay → View more) is switched OFF for now: the block is hidden and the
 * vendor email no longer waits for it. Set this to `true` to bring the button back (the server side is untouched).
 */
const SHOW_NIGHT_FINALIZE = false;

/**
 * Stay → "View more": which room each pax sleeps in, and which rooms are shared. One modal per hotel of the day.
 * Read-only — worked out from the room list the itinerary / booking already carries, nothing is fetched or saved.
 */
function StayRoomPaxViewMore({
  item,
  paxDetails,
  dayLabel,
  bookingId,
  readOnly = false,
}: {
  item: RowItem;
  paxDetails: BookingPaxDetail[];
  dayLabel: string;
  bookingId?: string;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const nf = SHOW_NIGHT_FINALIZE ? item.nightFinalize : undefined;
  // Finalize Booking / Re-open: saves a marker on this night's hotel line; the vendor email then lists only the finalized pax.
  const finalizeMutation = useMutation({
    mutationFn: (finalized: boolean) =>
      finalizeStayNight(bookingId as string, { dayNumber: nf!.dayNumber, hotelIndex: nf!.hotelIndex, finalized }),
    onSuccess: (res: FinalizeStayNightResult) => {
      qc.invalidateQueries({ queryKey: ["booking", bookingId] });
      toast({ title: res.finalized ? "Booking finalized" : "Finalization removed" });
    },
    onError: (e: any) =>
      toast({ title: "Could not update this night", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });
  const rooms = item.roomPax ?? [];
  if (rooms.length === 0) return null;

  const paxOf = (id: string) => paxDetails.find((p) => p.id === id);
  const nameOf = (id: string) => {
    const p = paxOf(id);
    if (!p) return "Pax (no longer in the booking)";
    const name = (p.paxName ?? "").trim();
    return name ? `${name} (Pax ${p.label})` : `Pax ${p.label}`;
  };
  const placed = new Set(rooms.flatMap((r) => r.paxIds));
  const notPlaced = paxDetails.filter((p) => !placed.has(p.id));
  const isNight = item.roomPaxScope === "night";
  const sharedRooms = rooms.filter((r) => r.paxIds.length > 1).length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-50"
      >
        View more
        <ExternalLink className="h-3 w-3" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Rooms &amp; pax — {item.name}</DialogTitle>
            <DialogDescription>
              {dayLabel} · {rooms.length} room{rooms.length === 1 ? "" : "s"}
              {sharedRooms > 0 ? ` · ${sharedRooms} shared` : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5">
            {rooms.map((r) => {
              const n = r.paxIds.length;
              return (
                <div key={r.roomNo} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">Room {r.roomNo}</span>
                    <span className="text-xs text-slate-500">{r.roomTypeName || "Room type not set"}</span>
                    <span className="flex-1" />
                    {n > 1 && (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">Shared by {n}</span>
                    )}
                    {n === 1 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">One pax</span>
                    )}
                    {n === 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">No pax assigned</span>
                    )}
                  </div>
                  {n > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {r.paxIds.map((id) => (
                        <li key={id} className="text-xs text-slate-700">
                          {nameOf(id)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          {notPlaced.length > 0 && (
            <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500">
              {isNight ? "Not staying this night" : "Not in a room yet"}: {notPlaced.map((p) => nameOf(p.id)).join(", ")}
            </p>
          )}

          {nf && bookingId && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="min-w-0 flex-1 text-xs text-slate-600">
                {nf.finalized ? (
                  <>
                    <span className="font-semibold text-emerald-700">Finalized</span>
                    {nf.finalizedByName ? ` by ${nf.finalizedByName}` : ""}
                    {nf.finalizedAt && !Number.isNaN(Date.parse(nf.finalizedAt)) ? ` · ${format(new Date(nf.finalizedAt), "d MMM yyyy, HH:mm")}` : ""}
                    <span className="block text-[11px] text-slate-500">The vendor email lists only the pax above.</span>
                  </>
                ) : nf.outdated ? (
                  <>
                    <span className="font-semibold text-amber-700">Pax changed since this was finalized</span>
                    <span className="block text-[11px] text-slate-500">Finalize again so the vendor email uses the new list.</span>
                  </>
                ) : (
                  <span>Not finalized yet.</span>
                )}
              </div>
              {!readOnly && nf.finalized && (
                <Button type="button" variant="outline" size="sm" disabled={finalizeMutation.isPending} onClick={() => finalizeMutation.mutate(false)}>
                  {finalizeMutation.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  Re-open
                </Button>
              )}
              {!readOnly && !nf.finalized && (
                <Button
                  type="button"
                  size="sm"
                  disabled={finalizeMutation.isPending || !rooms.some((r) => r.paxIds.length > 0)}
                  onClick={() => finalizeMutation.mutate(true)}
                >
                  {finalizeMutation.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  {nf.outdated ? "Finalize again" : "Finalize Booking"}
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Flight → Sector cell → "View more": which pax are on this flight. One modal per airline line.
 * Read-only — worked out from the `assignedFlights` the office ticked on each pax (Edit / Amend → Pax details),
 * nothing is fetched or saved. Renders nothing when the booking has no pax or the line has no key.
 */
function FlightPaxViewMore({
  item,
  paxDetails,
  dayLabel,
}: {
  item: RowItem;
  paxDetails: BookingPaxDetail[];
  dayLabel: string;
}) {
  const [open, setOpen] = useState(false);
  if (!item.flightKey || paxDetails.length === 0) return null;

  const onFlight = paxOfFlight(item.flightKey, paxDetails);
  const notOnFlight = paxDetails.filter((p) => !onFlight.some((q) => q.id === p.id));
  const nameOf = (p: BookingPaxDetail) => {
    const name = (p.paxName ?? "").trim();
    return name ? `${name} (Pax ${p.label})` : `Pax ${p.label}`;
  };
  const when = [item.flightDate ? flightDay(item.flightDate) : "", item.flightTime ?? ""].filter(Boolean).join(" · ");

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-50"
      >
        View more
        <ExternalLink className="h-3 w-3" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Pax on this flight — {item.name || "Flight"}</DialogTitle>
            <DialogDescription>
              {[dayLabel, item.sector, item.flightNumber, when].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
              {onFlight.length} of {paxDetails.length} pax
            </span>
          </div>

          {onFlight.length === 0 ? (
            <p className="rounded-lg border border-dashed border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              No pax is assigned to this flight yet. Assign it from Edit / Amend → Pax details.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {onFlight.map((p) => (
                <li key={p.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-800">{nameOf(p)}</span>
                  {p.nationality ? <span className="text-slate-400"> · {p.nationality}</span> : null}
                  {p.passportNo ? <span className="text-slate-400"> · Passport {p.passportNo}</span> : null}
                </li>
              ))}
            </ul>
          )}

          {notOnFlight.length > 0 && onFlight.length > 0 && (
            <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500">
              Not on this flight: {notOnFlight.map(nameOf).join(", ")}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Stay → "No. of Rooms" / "Room Category" cell. One block per hotel of the day, in the same order as the
 * Accommodation cell next to it. Read-only. The "No. of Rooms" cell also carries the "View more" button that shows
 * which room each pax sleeps in.
 */
function StayRoomCell({
  items,
  field,
  paxDetails = [],
  dayLabel = "",
  bookingId,
  readOnly = false,
}: {
  items: RowItem[];
  field: "rooms" | "category";
  paxDetails?: BookingPaxDetail[];
  dayLabel?: string;
  bookingId?: string;
  readOnly?: boolean;
}) {
  if (items.length === 0) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => {
        const lines = field === "rooms" ? it.roomLines ?? [] : it.roomCategory ? [it.roomCategory] : [];
        return (
          <div key={i} className="min-h-8 leading-tight">
            {lines.length === 0 ? (
              <span className="text-slate-300">—</span>
            ) : (
              lines.map((line, j) => (
                <div key={j} className="font-medium text-slate-700">{line}</div>
              ))
            )}
            {field === "rooms" && <StayRoomPaxViewMore item={it} paxDetails={paxDetails} dayLabel={dayLabel} bookingId={bookingId} readOnly={readOnly} />}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Stay → "Meals & Extras" cell. One block per hotel of the day, in the same order as the Accommodation cell next
 * to it. Shows every meal / extra picked on the itinerary; plan meals are tagged "included". Read-only.
 */
function StayMealsCell({ items }: { items: RowItem[] }) {
  if (items.length === 0) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => {
        const meals = it.mealExtras ?? [];
        return (
          <div key={i} className="min-h-8 leading-tight">
            {meals.length === 0 ? (
              <span className="text-slate-300">—</span>
            ) : (
              <div className="flex flex-wrap gap-1">
                {meals.map((m, j) => (
                  <span
                    key={j}
                    title={m.included ? "Included in the room plan" : "Extra added on the itinerary"}
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight ${
                      m.included
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-violet-200 bg-white text-violet-700"
                    }`}
                  >
                    {m.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Read-only cell showing the role picked for a guide on the itinerary. */
function GuideRoleCell({ item }: { item: RowItem }) {
  const role = item.roleName || item.name;
  return (
    <div className="leading-tight">
      <div className="font-medium text-slate-700">{role}</div>
      {item.roleName && item.name && normName(item.name) !== normName(item.roleName) && (
        <div className="text-[11px] text-slate-400">{item.name}</div>
      )}
    </div>
  );
}

/**
 * One guide dropdown — a searchable popover list.
 *
 * (This deliberately isn't the Radix <Select> used for the status cells: that
 * one's default "item-aligned" mode positions its list over the SELECTED
 * item, and a guide slot starts out with nothing selected — so the list
 * never got a position and rendered off-screen. A popover anchors to the
 * button no matter what, and works with an empty selection.)
 *
 * `options` are the inventory guides of this slot's role, already minus the
 * guides picked in other slots on the same date; the guide currently
 * assigned to THIS slot is always kept in the list so it never disappears
 * from its own dropdown.
 */
function GuideCell({
  currentName,
  currentStaff,
  options,
  notice,
  emptyText,
  onSelect,
  onClear,
  disabled,
  loading,
}: {
  currentName: string;
  currentStaff: GuideStaff | undefined;
  options: GuideStaff[];
  /** Small heads-up shown above the list (e.g. when the list had to fall back to every guide). */
  notice?: string;
  emptyText: string;
  onSelect: (guide: GuideStaff) => void;
  /** Empties this slot again (offered only while a guide is selected). */
  onClear: () => void;
  disabled: boolean;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const list = currentStaff && !options.some((o) => o.id === currentStaff.id) ? [currentStaff, ...options] : options;
  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((g) => g.name.toLowerCase().includes(q)) : list;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled || loading}
          className="flex h-8 w-full min-w-[170px] max-w-[220px] items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-white px-2 text-left text-xs shadow-xs transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className={`truncate ${currentName ? "font-medium text-slate-700" : "text-slate-400"}`}>
            {loading ? "Loading guides…" : currentName || "Select guide"}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} className="z-[60] w-64 overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guides…"
            className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
          />
        </div>
        {notice && (
          <div className="border-b border-amber-100 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-snug text-amber-700">
            {notice}
          </div>
        )}
        {currentName && (
          <div className="border-b border-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
                onClear();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              Clear selection
            </button>
          </div>
        )}
        <div className="max-h-64 overflow-y-auto p-1">
          {shown.length === 0 ? (
            <div className="px-2 py-3 text-center text-xs text-slate-400">
              {list.length === 0 ? emptyText : "No guides match your search"}
            </div>
          ) : (
            shown.map((g) => {
              const selected = currentStaff?.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                    onSelect(g);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-100 ${
                    selected ? "bg-slate-50 font-semibold text-slate-800" : "text-slate-700"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{g.name}</span>
                    {g.roleName && <span className="block truncate text-[10px] text-slate-400">{g.roleName}</span>}
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── "Assign Task" on the coloured header bands ──────────────────────────────

/** A banner label with the "Assign Task" button (when there is one) next to it. */
function BannerContent({ label, action }: { label: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
      <span>{label}</span>
      {action}
    </div>
  );
}

/** Which column group a task section belongs to (Activity Suppliers shares the Activities group's access). */
const accessKeyForTaskSection = (s: Exclude<TaskSection, "operation">): SectionKey => (s === "suppliers" ? "activities" : s);

/** Flashes the columns of the section a task was assigned from, for ~6s after arriving from a notification. */
const SECTION_FLASH_CSS = `
@keyframes section-flash {
  0%, 100% { box-shadow: inset 0 0 0 9999px rgba(249, 115, 22, 0); }
  50% { box-shadow: inset 0 0 0 9999px rgba(249, 115, 22, 0.28); }
}
${(["stay", "transport", "flight", "guide", "permit", "activities", "suppliers"] as const)
  .map((k) => `.flash-${k} .sec-${k}`)
  .join(",\n")} {
  animation: section-flash 1.2s ease-in-out 5;
}
`;

interface BookingItineraryTableProps {
  bookingId: string;
  days: any[];
  departureDate: string | null;
  returnDate: string | null;
  /** Fully read-only view (used for saved versions): no edits, no auto-sync, no re-sync button. */
  readOnly?: boolean;
  /** The booking's room sharing (which pax share which room type). Feeds the Stay band's room columns. */
  roomAssignments?: BookingRoomAssignment[];
  /** The booking's pax details — their flight number / date / time feed the "View more" panel of International / Mountain transport. */
  paxDetails?: BookingPaxDetail[];
  /** The table shows the additional booking itinerary (pre / post nights, airport transfers): no "Email vendor" on its Stay band. */
  hideStayVendorEmail?: boolean;
  /**
   * Extra controls for the table's toolbar, shown right next to the Re-sync button (and kept even when that button is
   * hidden — e.g. for Sales). Used by extra sales for their "Request amend / Amend extra sales" control.
   */
  toolbarExtra?: ReactNode;
  /**
   * Which half of the Itinerary tab this table is: the "main" itinerary (default) or the "additional" booking itinerary.
   * Tasks assigned from this table are tagged with it, and only tasks of the same half are counted, listed,
   * highlighted or granted edit rights here.
   */
  itineraryScope?: ItineraryScope;
}

// ── Horizontal scroll with a scrollbar on BOTH the top and the bottom ───────
// The trip-sheet is much wider than the screen. With only a bottom scrollbar,
// someone looking at the first rows of a tall table has to scroll the whole
// page down just to reach it (and on a mouse-only desktop there is no
// trackpad swipe to fall back on). This mirrors the native scrollbar above
// the table, keeps the two in sync, and keeps the top one pinned just under
// the app header while the table is on screen — so it's reachable from
// wherever you are in the table. The scrollbars are drawn thicker and with a
// visible track so they're easy to see and grab (the app-wide 6px, transparent
// -track style is too faint on older monitors). Nothing extra is shown when
// the table already fits.

const DUAL_SCROLL_CSS = `
.dual-scroll-bar {
  scrollbar-width: auto;
  scrollbar-color: #94a3b8 #e2e8f0;
}
.dual-scroll-bar::-webkit-scrollbar { height: 14px; width: 14px; }
.dual-scroll-bar::-webkit-scrollbar-track { background: #e2e8f0; border-radius: 9999px; }
.dual-scroll-bar::-webkit-scrollbar-thumb {
  background-color: #94a3b8;
  border-radius: 9999px;
  border: 3px solid #e2e8f0;
}
.dual-scroll-bar::-webkit-scrollbar-thumb:hover,
.dual-scroll-bar::-webkit-scrollbar-thumb:active { background-color: #64748b; }
`;

/** useLayoutEffect on the client (no flicker); useEffect during server rendering (avoids the SSR warning). */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function DualScrollbar({ children }: { children: ReactNode }) {
  const topRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);
  const [scrollWidth, setScrollWidth] = useState(0);
  const [overflowing, setOverflowing] = useState(false);

  // Measure how wide the content really is, and whether it overflows at all.
  const measure = useCallback(() => {
    const body = bodyRef.current;
    if (!body) return;
    setScrollWidth(body.scrollWidth);
    setOverflowing(body.scrollWidth > body.clientWidth + 1);
  }, []);

  useEffect(() => {
    measure();
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    if (body.firstElementChild) ro.observe(body.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);

  // Keep the two bars in lock-step. `syncing` stops each one's scroll event
  // from bouncing back and re-triggering the other.
  const mirror = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (!from || !to) return;
    if (syncing.current) { syncing.current = false; return; }
    if (to.scrollLeft === from.scrollLeft) return;
    syncing.current = true;
    to.scrollLeft = from.scrollLeft;
  };

  return (
    <div>
      <style>{DUAL_SCROLL_CSS}</style>

      {/* Top bar — sticks just under the 4rem app header while the table is in view */}
      <div
        ref={topRef}
        aria-hidden="true"
        onScroll={() => mirror(topRef.current, bodyRef.current)}
        className="dual-scroll-bar overflow-x-auto overflow-y-hidden rounded-lg border border-slate-200 bg-slate-100"
        style={{
          display: overflowing ? "block" : "none",
          position: "sticky",
          top: "4rem",
          zIndex: 20,
          marginBottom: 6,
        }}
        title="Drag to scroll sideways"
      >
        <div style={{ width: scrollWidth, height: 1 }} />
      </div>

      {/* The table itself — its own (bottom) scrollbar stays */}
      <div
        ref={bodyRef}
        onScroll={() => mirror(bodyRef.current, topRef.current)}
        className="dual-scroll-bar overflow-x-auto rounded-xl border border-slate-200"
      >
        {children}
      </div>
    </div>
  );
}

export function BookingItineraryTable({ bookingId, days, departureDate, returnDate, readOnly = false, roomAssignments, paxDetails, hideStayVendorEmail = false, toolbarExtra, itineraryScope = "main" }: BookingItineraryTableProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { user, hasHydrated, isSuperAdmin } = useAuth();
  // What this user may WORK on (admin tier: everything · Sales: everything, view-only · work departments:
  // only the columns of an open task assigned to them · otherwise: nothing). Every user may VIEW every column —
  // see `sections` / `viewAllColumns` below.
  const access = useItineraryAccess(bookingId, itineraryScope);
  const salesView = access.mode === "sales";
  // Operation Team (Sales' assistants): while an Operation task for this booking is open they may fill in the
  // Flight band's Arrival / Departure columns, like Sales (the API enforces the same rule).
  const operationAccess = useOperationBookingAccess(bookingId);
  const [roleFilter, setRoleFilter] = useState<string>(ALL_ROLES);
  const canAssignTasks = usePermission("bookings.edit");
  // Lets a department user work their own band of this table without bookings.edit (see useItineraryAccess).
  const hasItineraryTablePermission = usePermission(ITINERARY_UPDATE_PERMISSION);

  // Arriving from a task notification / My Tasks card:
  //   /bookings/<id>?tab=itinerary&section=<band>&task=<taskId>
  // → scroll to that band, flash its columns, and show the task card above the table.
  const searchParams = useSearchParams();
  const onItineraryLink = !readOnly && searchParams?.get("tab")?.toLowerCase() === "itinerary";
  const linkedSectionParam = onItineraryLink ? searchParams?.get("section") : null;
  const linkedScopeParam = onItineraryLink ? parseItineraryScope(searchParams?.get("scope")) : null;
  const linkedTaskParam = onItineraryLink ? searchParams?.get("task") : null;
  const [flashSection, setFlashSection] = useState<TaskSection | null>(null);
  const flashedForRef = useRef<string | null>(null);

  // Which table sections this user may WORK (edit / assign / email from). Viewing is open to everyone (see `sections`).
  //   • Admin-tier / Sales Admin / Travel Consultant / Sales → everything, in the original column order
  //     (Sales is view-only — see `salesView` — except the Flight band's Arrival / Departure columns).
  //   • A user whose department is Hotel / Transport / Ticketing (Airline) / Guide / Activities /
  //     Permit → NOTHING until a task is assigned to them from the Itinerary; then Day (Date +
  //     Program) and ONLY the column group(s) the task was assigned from. A Stay task shows the
  //     Accommodation columns, a Suppliers or Activities task the Activities + Suppliers columns, etc.
  //   • Anyone else (no department, unrecognised department) keeps the full table.
  // `ready` is false until the auth store has hydrated (and, for a work-department user, until their
  // tasks have loaded), so a restricted user never gets a flash of editable cells.
  const { sections: workSections, ready, stayLast } = useMemo<{ sections: SectionAccess; ready: boolean; stayLast: boolean }>(() => {
    if (!hasHydrated || access.mode === "loading") return { sections: NO_SECTIONS, ready: false, stayLast: false };
    if (access.mode === "none") return { sections: NO_SECTIONS, ready: true, stayLast: false };
    if (access.mode === "task") {
      const next: SectionAccess = { ...NO_SECTIONS };
      for (const t of access.sections) if (t !== "operation") next[accessKeyForTaskSection(t)] = true;
      return { sections: next, ready: true, stayLast: true };
    }
    return { sections: ALL_SECTIONS, ready: true, stayLast: false };
  }, [hasHydrated, access]);

  // Every user SEES every column. A work-department user (an open task assigned to them, or none at all) gets the
  // full table too — but only the bands in `workSections` stay editable for them; every edit / assign / email
  // control below is still checked against `workSections`, exactly as before.
  const viewAllColumns = ready && (access.mode === "task" || access.mode === "none");
  const sections: SectionAccess = viewAllColumns ? ALL_SECTIONS : workSections;
  // The Stay band moves to the END only while a work-department user sees just their own columns. With the whole
  // table visible it keeps its normal place, like for everyone else.
  const stayAtEnd = stayLast && !viewAllColumns;

  // A department user (restricted view) never gets "Assign Task" on their OWN department's band —
  // that band is theirs to work, not to hand out. Everyone else sees it on every band.
  const ownSection = useMemo<SectionKey | null>(
    () => (stayLast && user ? sectionForDepartment(user.department) : null),
    [stayLast, user],
  );
  // Reservation works the requests Sales sends it — it never sends requests of its own.
  const isReservationView = ownSection === "stay";
  // Operation Team: while an Operation task for this booking is open they hand work on to Reservation, Transport,
  // Ticketing and Permit with "Assign Task" on those bands. Not on Guide / Activities / Suppliers, and not at all
  // once the task is closed (the API enforces the same rule). Everyone else is unchanged.
  const operationMayAssign = !operationAccess.isOperation || operationAccess.canWork;
  const showAssign = !readOnly && canAssignTasks && ready && !isReservationView && operationMayAssign;
  const assignFor = (section: Exclude<TaskSection, "operation">): ReactNode => {
    if (readOnly || !ready) return null;
    // A band this user can only VIEW (not one of their own / assigned bands) gets no task buttons.
    if (viewAllColumns && !workSections[accessKeyForTaskSection(section)]) return null;
    const bandAllowed = !operationAccess.isOperation || OPERATION_HANDOFF_SECTIONS.includes(section);
    if (showAssign && bandAllowed && ownSection !== accessKeyForTaskSection(section)) {
      // The dialog behind this button has a "New task" tab and an "Assigned tasks" tab (the tasks already
      // sent from this band, with their conversations).
      return (
        <AssignSectionTaskButton
          bookingId={bookingId}
          bookingNumber={booking?.bookingNumber ?? null}
          section={section}
          openCount={openTaskCount[section] ?? 0}
          itineraryScope={itineraryScope}
        />
      );
    }
    // Can't assign from this band (it is the user's own department's band, or they lack edit permission) —
    // but the task that was sent to them must still be visible right here, so show a "Tasks" button.
    if ((sectionTaskTotals[section] ?? 0) > 0) {
      return (
        <AssignSectionTaskButton
          bookingId={bookingId}
          bookingNumber={booking?.bookingNumber ?? null}
          section={section}
          openCount={openTaskCount[section] ?? 0}
          itineraryScope={itineraryScope}
          viewOnly
        />
      );
    }
    return null;
  };

  // "Email vendor" on the vendor-backed bands (Stay, Transport, Flight, Suppliers) — one email to ONE vendor
  // about THIS booking. Reservation (the Stay owner) and Operations may email every one of them; any other department only
  // its own band; the admin tier any. Sales cannot. Mirrors BookingVendorEmailService#canEmailSection — the
  // API enforces it too. Not blocked on confirmed bookings: vendor communication starts after confirmation.
  const canEmailVendors = (section: VendorEmailSection): boolean => {
    if (readOnly || !ready || !hasHydrated || !user) return false;
    // A band this user can only VIEW has no email button.
    if (viewAllColumns && !workSections[section === "suppliers" ? "activities" : section]) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    // Operations works with every vendor, like Reservation (mirrors the API).
    if (departmentHandlesAllVendors(user.department)) return true;
    const owned = sectionForDepartment(user.department);
    if (!owned) return false;
    if (owned === "stay") return true;
    return owned === (section === "suppliers" ? "activities" : section);
  };
  const emailFor = (section: VendorEmailSection): ReactNode => {
    if (!canEmailVendors(section)) return null;
    return (
      <SectionVendorEmailButton
        bookingId={bookingId}
        bookingNumber={booking?.bookingNumber ?? null}
        section={section}
        packages={booking?.packages ?? []}
      />
    );
  };
  // "Email guide" on the Guide band — same people as the vendor emails: admin tier, Reservation, or the Guide
  // department. Mirrors BookingGuideEmailService#canEmail (the API enforces it too).
  const canEmailGuides = (): boolean => {
    if (readOnly || !ready || !hasHydrated || !user) return false;
    if (viewAllColumns && !workSections.guide) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    if (departmentHandlesAllVendors(user.department)) return true;
    const owned = sectionForDepartment(user.department);
    return owned === "stay" || owned === "guide";
  };
  // A function (not a value) because `booking` is declared further down — it is only called while rendering.
  const emailGuideFor = (): ReactNode =>
    canEmailGuides() ? <SectionGuideEmailButton bookingId={bookingId} bookingNumber={booking?.bookingNumber ?? null} /> : null;
  const bandActions = (task: Exclude<TaskSection, "operation">, email?: VendorEmailSection): ReactNode => {
    const assign = assignFor(task);
    const mail = email ? emailFor(email) : null;
    if (!assign && !mail) return null;
    return (
      <>
        {assign}
        {mail}
      </>
    );
  };

  const { data: suppliers = [], isLoading, isError: suppliersError } = useQuery({
    queryKey: ["booking-suppliers", bookingId],
    queryFn: () => bookingApi.listSuppliers(bookingId),
  });

  // Same query the booking detail page already runs (shared cache entry), used
  // here only to know who created the booking.
  const { data: booking } = useQuery({
    queryKey: ["booking", bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
    staleTime: 60_000,
  });

  // Block booking: total rooms the block holds. Only used for the soft "hotel lists fewer rooms" notice in the Stay column.
  const blockHeldRooms =
    booking?.bookingType === "block"
      ? (Number(booking.blockSingleRooms) || 0) + (Number(booking.blockDoubleTwinRooms) || 0) + (Number(booking.blockTourLeaderRooms) || 0)
      : 0;

  // Tasks already assigned from each band (only the ones this user can see) — shown as a count on the button.
  const { data: allBookingTasks = [] } = useQuery({
    queryKey: ["booking-tasks", bookingId],
    queryFn: () => bookingTasksApi.list(bookingId),
    // Needed by everyone who sees the table now — not just people who can assign — so a department can
    // see the task that was sent to it (and an Admin / department head the ones they oversee).
    enabled: !readOnly && ready,
    staleTime: 30_000,
  });
  // The Main itinerary and the Additional booking itinerary keep their tasks apart: this table only ever
  // counts, lists, highlights and grants edit rights for the tasks assigned from ITS half of the tab.
  const bookingTasks = useMemo(
    () => allBookingTasks.filter((t) => taskScopeOf(t) === itineraryScope),
    [allBookingTasks, itineraryScope],
  );
  // A notification / My Tasks link opens the half the task belongs to (the panel switches the tab); here we make
  // sure only that half's table reacts to it (scroll + flash + task card).
  const linkedTask = linkedTaskParam ? allBookingTasks.find((t) => t.id === linkedTaskParam) : undefined;
  const linkedScope: ItineraryScope = linkedTask ? taskScopeOf(linkedTask) : (linkedScopeParam ?? "main");
  const linkedHere = linkedScope === itineraryScope;
  const linkedSection: TaskSection | null = linkedHere && isTaskSection(linkedSectionParam) ? linkedSectionParam : null;
  const linkedTaskId = linkedHere ? linkedTaskParam : null;
  const openTaskCount = useMemo(() => {
    const out: Partial<Record<TaskSection, number>> = {};
    for (const t of bookingTasks) {
      if (!t.section || t.status === "done" || t.status === "cancelled") continue;
      out[t.section] = (out[t.section] ?? 0) + 1;
    }
    return out;
  }, [bookingTasks]);
  // Every task per band, open or resolved — decides whether a "Tasks" button is worth showing there.
  const sectionTaskTotals = useMemo(() => {
    const out: Partial<Record<TaskSection, number>> = {};
    for (const t of bookingTasks) {
      if (!t.section) continue;
      out[t.section] = (out[t.section] ?? 0) + 1;
    }
    return out;
  }, [bookingTasks]);
  // A department user (restricted view) who opens the booking WITHOUT a notification link still sees the
  // request(s) sent to them above the table: open section tasks sent by someone else, newest first.
  const incomingTaskIds = useMemo(() => {
    if (access.mode !== "task") return [] as string[];
    return bookingTasks
      .filter((t) => !!t.section && t.status !== "done" && t.status !== "cancelled" && (!user || t.authorId !== user.id))
      .filter((t) => !!user?.department?.id && (t.departmentIds ?? []).includes(user.department.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3)
      .map((t) => t.id);
  }, [access.mode, bookingTasks, user]);

  // Edit rights that come from a TASK: the table bands this user was ASSIGNED a task for on this booking
  // (an open task sent by someone else that names them, or was routed to their department). While the task
  // is open they may work that band's editable fields — hotel status, vehicle / road captain / transport
  // status, flight PNR / TTL / ticket / status, guide / guide status — whatever their own department is.
  // Everyone who could edit before still can; this only ADDS rights. Mirrors useItineraryAccess and the API
  // (BookingSectionTaskAccessService) — keep the three in step.
  const taskGrantedSections = useMemo(() => {
    const out = new Set<SectionKey>();
    if (readOnly || !user?.id) return out;
    const departmentId = user.department?.id ?? null;
    for (const t of bookingTasks) {
      if (!t.section || !isTaskSection(t.section) || t.section === "operation") continue;
      if (t.status === "done" || t.status === "cancelled") continue;
      if (t.authorId === user.id) continue; // sent BY this user, not assigned TO them
      const routedToMyDepartment = !!departmentId && (t.departmentIds ?? []).includes(departmentId);
      const namedOnTask = (t.assignees ?? []).some((a) => a.id === user.id) || t.assigneeId === user.id;
      if (!routedToMyDepartment && !namedOnTask) continue;
      out.add(accessKeyForTaskSection(t.section));
    }
    return out;
  }, [readOnly, user, bookingTasks]);
  const taskGrants = (key: SectionKey): boolean => taskGrantedSections.has(key);

  // Every guide/staff member in the inventory.
  const {
    data: guides = [],
    isLoading: guidesQueryLoading,
    isError: guidesError,
  } = useQuery({
    queryKey: ["booking-itinerary-guide-staff"],
    queryFn: fetchGuideStaff,
    enabled: workSections.guide,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Tour leaders typed into the Guide column: when the booking's itinerary includes a tour leader, every day of the MAIN
  // itinerary gets one typeable field per tour leader (see TourLeaderFields). 0 = none → nothing is added to the column.
  const tourLeaders = useBookingTourLeaders(bookingId, sections.guide && itineraryScope === "main");
  const tourLeaderCount = sections.guide && itineraryScope === "main" ? tourLeaders.count : 0;

  // Every active road captain in the inventory (Transport → Road Captain dropdown).
  const {
    data: roadCaptains = [],
    isLoading: roadCaptainsQueryLoading,
    isError: roadCaptainsError,
  } = useQuery({
    queryKey: ["booking-itinerary-road-captains"],
    queryFn: fetchRoadCaptains,
    enabled: workSections.transport,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Guides whose role / assigned service is "Tour Officer" (International / Mountain "View more" panel → Tour Officer).
  // Failures are swallowed in the fetcher.
  const { data: tourOfficers = [], isLoading: tourOfficersQueryLoading } = useQuery({
    queryKey: ["booking-itinerary-tour-officers"],
    queryFn: fetchTourOfficers,
    enabled: workSections.transport,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const tourOfficersLoading = workSections.transport && tourOfficersQueryLoading;

  // Every active in-house vehicle (Transport → Vehicle Number dropdown). Failures are swallowed in the fetcher.
  const { data: inhouseVehicles = [], isLoading: inhouseQueryLoading } = useQuery({
    queryKey: ["booking-itinerary-inhouse-vehicles"],
    queryFn: fetchInhouseVehicles,
    enabled: workSections.transport,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Every transport vendor (Transport → Vehicle Number dropdown → "Vendors" section). Failures are swallowed in the fetcher.
  const { data: transportVendorList = [] } = useQuery({
    queryKey: ["booking-itinerary-transport-vendor-list"],
    queryFn: fetchTransportVendorList,
    enabled: workSections.transport,
    staleTime: 10 * 60_000,
    retry: false,
  });

  // Transport lines are drawn as one stack of slots per column. A line whose Transport cell is taller than the others
  // (a long name such as "International Airport Departure Transfer", the pickup-time editor) would push every later
  // line of that column out of line with the rest of the row. So the n-th slot of a day is given the height of the
  // tallest n-th slot across the transport columns (`data-tslot`), which keeps every line level. Display only.
  const tableRef = useRef<HTMLTableElement | null>(null);
  useIsoLayoutEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const sync = () => {
      const slots = Array.from(table.querySelectorAll<HTMLElement>("[data-tslot]"));
      for (const el of slots) el.style.minHeight = "";
      const tallest = new Map<string, number>();
      for (const el of slots) {
        const key = el.dataset.tslot ?? "";
        tallest.set(key, Math.max(tallest.get(key) ?? 0, el.offsetHeight));
      }
      for (const el of slots) {
        const h = tallest.get(el.dataset.tslot ?? "") ?? 0;
        if (h > el.offsetHeight) el.style.minHeight = `${h}px`;
      }
    };
    sync();
    // Column widths change with the window (names wrap differently) — line the slots up again.
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    window.addEventListener("resize", onResize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    observer?.observe(table);
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  // Every active vehicle type (International / Mountain "View more" panel → Vehicle Booked). Failures are swallowed in the fetcher.
  const { data: vehicleTypes = [], isLoading: vehicleTypesQueryLoading } = useQuery({
    queryKey: ["booking-itinerary-vehicle-types"],
    queryFn: fetchVehicleTypes,
    enabled: workSections.transport,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const vehicleTypesLoading = workSections.transport && vehicleTypesQueryLoading;

  // A disabled query can still report "loading" on some react-query versions — only count it while it's actually wanted.
  const guidesLoading = workSections.guide && guidesQueryLoading;
  const roadCaptainsLoading = workSections.transport && roadCaptainsQueryLoading;

  // Status changes: booking creator, any sales member of the booking's agent, Super Admin or Admin only. Stays false
  // until the auth store has hydrated so it never flashes editable → read-only.
  // A confirmed booking is locked for everyone — no status / PNR / TTL / guide
  // / vehicle / sync changes (the API enforces the same rule on every supplier
  // endpoint).
  const isLocked = readOnly || isBookingLocked(booking);

  const canEditStatus = useMemo(() => {
    if (!hasHydrated || !user) return false;
    if (isLocked) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    const createdBy = (booking as any)?.createdBy as string | null | undefined;
    if (!!createdBy && createdBy === user.id) return true;
    return !!(booking as any)?.isAgentTeamMember;
  }, [hasHydrated, user, isSuperAdmin, booking, isLocked]);

  // Super Admin / Admin, and staff of the Sales department. Sales may work the GUIDE column and the transport
  // PICKUP TIME (everyone else only views them); the admin tier edits everything.
  const isAdminTierUser = !!user && (isSuperAdmin || (user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r))));
  const isSalesDeptUser = !!user && isSalesDepartment(user.department);

  // The GUIDE column (which guide + the guide status): Sales department and the admin tier only; locked on a
  // confirmed booking and on old (read-only) versions like the other cells. The API enforces the same rule.
  const canEditGuide = hasHydrated && !!user && !isLocked && (isAdminTierUser || isSalesDeptUser);

  // The tour leader's NAME box: same people as the Guide column, but the admin tier can also type it on a confirmed
  // (locked) booking — the name is often only known after confirmation. Old read-only versions stay view-only for everyone.
  const canEditTourLeader = hasHydrated && !!user && !readOnly && (isAdminTierUser || (!isLocked && isSalesDeptUser));

  // STATUS changes (Pending / Confirmed / Cancelled) belong to the department that owns the section:
  // hotel lines → Reservation, transport lines → Transport, flight lines → Ticketing. GUIDE lines are the
  // exception: Sales (and the admin tier) change the guide status; the Guide department only views it.
  // Admin-tier roles keep an override; the booking's creator (Sales) can no longer change the others.
  // The API enforces the same rule (BookingSupplierStatusService#assertMayChangeStatus).
  const canEditStatusFor = (type: SupplierType): boolean => {
    if (!hasHydrated || !user || isLocked) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    if (type === ("guide" as SupplierType)) return isSalesDeptUser;
    const owned = sectionForDepartment(user.department);
    const sectionOfType: Record<string, SectionKey> = { hotel: "stay", transport: "transport", flight: "flight", guide: "guide" };
    // Every column is visible, but a band outside the user's work (own band / assigned task) stays view-only.
    if (!workSections[sectionOfType[type as string]]) return false;
    // Assigned a task from this band → may change its lines' status while the task is open.
    if (taskGrants(sectionOfType[type as string])) return true;
    return !!owned && owned === sectionOfType[type as string];
  };

  // PICK-UP TIME of a transport line: the Sales department and the admin tier only — everyone else (Transport
  // included) just sees it. It stays editable after the booking is confirmed — a pickup often moves late.
  // The API enforces the same rule (BookingSupplierStatusService#assertMayWorkPickupTime).
  // Vehicle Number / Road Captain / Tour Officer: view-only for Sales / Operation (unless assigned a Transport task) and
  // for anyone whose own work does not include the Transport band.
  const transportViewOnly = (salesView && !taskGrants("transport")) || !workSections.transport;
  const canEditPickupTime = !readOnly && hasHydrated && !!user && (isAdminTierUser || isSalesDeptUser);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["booking-suppliers", bookingId] });
    // A booking reopened by an additional booking confirms itself once every line is sorted — pick that up.
    qc.invalidateQueries({ queryKey: ["booking", bookingId] });
  };

  // `silent` = the automatic sync on open (no success toast).
  const seedMutation = useMutation({
    mutationFn: (_silent?: boolean) => bookingApi.autoSeedSuppliers(bookingId),
    onSuccess: (_rows, silent) => {
      if (!silent) toast({ title: "Statuses synced from itinerary" });
      invalidate();
    },
    onError: (e: any) =>
      toast({ title: "Could not sync statuses", description: e?.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupplierBookingStatusValue }) =>
      bookingApi.updateItineraryTableLine(bookingId, id, { status }),
    onSuccess: invalidate,
    onError: (e: any) =>
      toast({ title: "Could not update status", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  const pickupMutation = useMutation({
    mutationFn: (v: {
      id: string;
      pickupTime: string | null;
      previousPickupTime?: string | null;
      serviceId?: string | null;
      defaultPickupTime?: string | null;
    }) =>
      bookingApi.updateTransportPickupTime(bookingId, v.id, {
        pickupTime: v.pickupTime,
        previousPickupTime: v.previousPickupTime ?? null,
        serviceId: v.serviceId ?? null,
        defaultPickupTime: v.defaultPickupTime ?? null,
      }),
    onSuccess: (row) => {
      qc.setQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId], (old) =>
        (old ?? []).map((s) => (s.id === row.id ? { ...s, pickupTime: row.pickupTime, pickupTimeServiceId: row.pickupTimeServiceId } : s)),
      );
      qc.invalidateQueries({ queryKey: ["booking-suppliers", bookingId] });
      qc.invalidateQueries({ queryKey: ["booking-tasks"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      toast({ title: row.pickupTime ? "Transport pickup time updated" : "Pickup time reset to default" });
    },
    onError: (e: any) =>
      toast({ title: "Could not update pickup time", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  // Pickup time is NOT saved as it is edited: the picked time waits here (keyed by the transport line's id) until the
  // user presses Save. `null` = "reset to the service's own pickup time". Nothing here touches the server.
  const [pickupDrafts, setPickupDrafts] = useState<Record<string, string | null>>({});
  const setPickupDraft = (id: string, value: string | null) => setPickupDrafts((prev) => ({ ...prev, [id]: value }));
  const clearPickupDraft = (id: string) =>
    setPickupDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  // The task window that opens after a pickup time was saved (same window as the one after an amendment).
  const [pickupTask, setPickupTask] = useState<{ groups: AmendChangeGroup[]; label: string } | null>(null);
  const [pickupTaskBusy, setPickupTaskBusy] = useState(false);

  // Assigning a guide saves the chosen guide's name onto that slot's guide
  // supplier-status row. Updated optimistically so the other dropdowns on the
  // same date drop the guide immediately, and rolled back if the save fails.
  const assignGuideMutation = useMutation({
    mutationFn: ({ id, guideName }: { id: string; guideName: string }) =>
      bookingApi.updateItineraryTableLine(bookingId, id, { supplierName: guideName }),
    onMutate: async ({ id, guideName }) => {
      await qc.cancelQueries({ queryKey: ["booking-suppliers", bookingId] });
      const previous = qc.getQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId]);
      qc.setQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId], (old) =>
        (old ?? []).map((s) => (s.id === id ? { ...s, supplierName: guideName } : s)),
      );
      return { previous };
    },
    onError: (e: any, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(["booking-suppliers", bookingId], ctx.previous);
      toast({ title: "Could not assign guide", description: e?.message, variant: "destructive" });
    },
    onSettled: invalidate,
  });

  // Picking the guide on the FIRST guide row also pre-fills the same role's guide on the other days (see
  // guideFollowers). One batch: optimistic for every line, each line saved on its own; whatever failed is reported
  // and the refetch afterwards shows what was really saved.
  const assignGuidesBulkMutation = useMutation({
    mutationFn: async (items: { id: string; guideName: string }[]) => {
      const results = await Promise.allSettled(
        items.map((it) => bookingApi.updateItineraryTableLine(bookingId, it.id, { supplierName: it.guideName })),
      );
      return { failed: results.filter((r) => r.status === "rejected").length };
    },
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: ["booking-suppliers", bookingId] });
      const names = new Map(items.map((it) => [it.id, it.guideName]));
      qc.setQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId], (old) =>
        (old ?? []).map((sup) => (names.has(sup.id) ? { ...sup, supplierName: names.get(sup.id)! } : sup)),
      );
    },
    onSuccess: ({ failed }) => {
      if (failed > 0) {
        toast({
          title: "Some guides could not be assigned",
          description: `${failed} line${failed === 1 ? "" : "s"} could not be saved — please check and set them by hand.`,
          variant: "destructive",
        });
      }
    },
    onSettled: invalidate,
  });

  // ── Flights: PNR, TTL date, booking status (+ Sales' Arrival / Departure) ──────────────────────────────────────────────────────
  // Ticketing (and Admins) work these even after the booking is confirmed, so — unlike the other
  // bands — they are not switched off by the confirmed-booking lock. Old (read-only) versions stay read-only.
  const canWorkFlights = useMemo(() => {
    if (!hasHydrated || !user || readOnly) return false;
    // Every column is visible, but the Flight band is only workable by someone whose work includes it.
    if (!workSections.flight) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    if (taskGrantedSections.has("flight")) return true; // assigned a Flight task on this booking
    return sectionForDepartment(user.department) === "flight";
  }, [hasHydrated, user, isSuperAdmin, readOnly, taskGrantedSections, workSections]);

  // PNR / TTL live on the Ticketing record of each flight (same data as the Ticketing tab).
  const { data: ticketingData } = useQuery({
    queryKey: ["booking-ticketing", bookingId],
    queryFn: () => bookingTicketingApi.list(bookingId),
    enabled: sections.flight,
    staleTime: 30_000,
    retry: false,
  });
  const ticketingByKey = useMemo(() => {
    const m = new Map<string, TicketingLine>();
    (ticketingData?.lines ?? []).forEach((l) => m.set(l.lineKey, l));
    return m;
  }, [ticketingData]);
  const flightLine = (dayNumber: number, i: number) => ticketingByKey.get(`${dayNumber}:${i}`);

  const invalidateTicketing = () => {
    qc.invalidateQueries({ queryKey: ["booking-ticketing", bookingId] });
    qc.invalidateQueries({ queryKey: ["booking-ticketing-summary"] });
    qc.invalidateQueries({ queryKey: ["ticketing-ttl-due"] });
    qc.invalidateQueries({ queryKey: ["ticketing-line-states"] });
    invalidate();
  };

  const ticketingSave = useMutation({
    mutationFn: ({ lineKey, payload }: { lineKey: string; payload: Parameters<typeof bookingTicketingApi.save>[2] }) =>
      bookingTicketingApi.save(bookingId, lineKey, payload),
    onError: (e: any) =>
      toast({ title: "Could not save", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: invalidateTicketing,
  });

  const savePnr = (dayNumber: number, i: number, pnr: string) =>
    ticketingSave.mutate({ lineKey: `${dayNumber}:${i}`, payload: { pnr: pnr || null } });

  // Arrival / Departure columns: ONLY the Sales department — and the Operation Team member who holds an open
  // Operation task for this booking — fill these in (the API enforces the same rule).
  // Like the other flight fields they are not switched off by the confirmed-booking lock — arrival details
  // usually arrive late — but saved versions of a booking stay read-only. Nobody else can edit them,
  // admins who are not in the Sales department included.
  const canEditSalesFlightInfo = useMemo(() => {
    if (!hasHydrated || !user || readOnly) return false;
    if (!workSections.flight) return false;
    // Ticketing staff whose role holds "bookings.itinerary_update" work the whole Flight band, Arrival / Departure included.
    const ticketingWithTablePermission = hasItineraryTablePermission && sectionForDepartment(user.department) === "flight";
    return (
      isSalesDepartment(user.department) ||
      operationAccess.canWork ||
      taskGrantedSections.has("flight") ||
      ticketingWithTablePermission
    );
  }, [hasHydrated, user, readOnly, operationAccess.canWork, taskGrantedSections, hasItineraryTablePermission, workSections]);

  const salesFlightInfoSave = useMutation({
    mutationFn: ({ lineKey, payload }: { lineKey: string; payload: SaveSalesFlightInfoPayload }) =>
      bookingTicketingApi.saveSalesInfo(bookingId, lineKey, payload),
    onError: (e: any) =>
      toast({ title: "Could not save flight details", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["booking-ticketing", bookingId] }),
  });

  // Issued ticket file: Ticketing / Admin upload, replace and remove it; anyone who can see the flight downloads it.
  const ticketUpload = useMutation({
    mutationFn: ({ lineKey, files }: { lineKey: string; files: File[] }) => bookingTicketingApi.uploadTickets(bookingId, lineKey, files),
    onSuccess: (_d, v) => toast({ title: v.files.length > 1 ? `${v.files.length} tickets uploaded` : "Ticket uploaded" }),
    onError: (e: any) =>
      toast({ title: "Could not upload ticket", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: invalidateTicketing,
  });

  const ticketRemove = useMutation({
    mutationFn: ({ lineKey, fileId }: { lineKey: string; fileId: string }) => bookingTicketingApi.removeTicket(bookingId, lineKey, fileId),
    onSuccess: () => toast({ title: "Ticket removed" }),
    onError: (e: any) =>
      toast({ title: "Could not remove ticket", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: invalidateTicketing,
  });

  // ── Permit files: several uploads per permit line ──────────────────────────────────────────────────────────────
  // The Permit department, Admins and anyone assigned a Permit task on this booking upload / remove them (the API
  // enforces the same rule); anyone who can open the booking views and downloads them. Saved versions stay read-only.
  const canWorkPermits = useMemo(() => {
    if (!hasHydrated || !user || readOnly) return false;
    // Every column is visible, but the Permit band is only workable by someone whose work includes it.
    if (!workSections.permit) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    if (taskGrantedSections.has("permit")) return true; // assigned a Permit task on this booking
    return sectionForDepartment(user.department) === "permit";
  }, [hasHydrated, user, isSuperAdmin, readOnly, taskGrantedSections, workSections]);

  const { data: permitFilesData } = useQuery({
    queryKey: ["booking-permit-files", bookingId],
    queryFn: () => bookingPermitApi.list(bookingId),
    enabled: sections.permit,
    staleTime: 30_000,
    retry: false,
  });
  const permitFilesByKey = useMemo(() => {
    const m = new Map<string, PermitFile[]>();
    (permitFilesData?.lines ?? []).forEach((l) => m.set(l.lineKey, l.files));
    return m;
  }, [permitFilesData]);
  const permitFilesOf = (lineKey: string): PermitFile[] => permitFilesByKey.get(lineKey) ?? [];
  const invalidatePermitFiles = () => qc.invalidateQueries({ queryKey: ["booking-permit-files", bookingId] });

  const permitUpload = useMutation({
    mutationFn: ({ lineKey, files }: { lineKey: string; files: File[] }) => bookingPermitApi.upload(bookingId, lineKey, files),
    onSuccess: (_d, v) => toast({ title: v.files.length > 1 ? `${v.files.length} permit files uploaded` : "Permit file uploaded" }),
    onError: (e: any) =>
      toast({ title: "Could not upload permit file", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: invalidatePermitFiles,
  });

  const permitRemove = useMutation({
    mutationFn: ({ lineKey, fileId }: { lineKey: string; fileId: string }) => bookingPermitApi.remove(bookingId, lineKey, fileId),
    onSuccess: () => toast({ title: "Permit file removed" }),
    onError: (e: any) =>
      toast({ title: "Could not remove permit file", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: invalidatePermitFiles,
  });

  const downloadPermitFile = async (lineKey: string, file: PermitFile) => {
    try {
      await bookingPermitApi.download(bookingId, lineKey, file.id, file.name);
    } catch (e: any) {
      toast({ title: "Could not download permit file", description: e?.message, variant: "destructive" });
    }
  };

  // International / Mountain transport lines whose "View more" modal is open, keyed `dayNumber:transportIndex`.
  const [expandedTransport, setExpandedTransport] = useState<Set<string>>(() => new Set());
  const toggleTransportDetails = (key: string) =>
    setExpandedTransport((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const downloadTicket = async (lineKey: string, file: TicketFile) => {
    try {
      await bookingTicketingApi.downloadTicket(bookingId, lineKey, file.id, file.name);
    } catch (e: any) {
      toast({ title: "Could not download ticket", description: e?.message, variant: "destructive" });
    }
  };

  // The date picker only has a day: keep the time already saved for this flight, else end of day (Nepal time).
  const saveTtlDate = (dayNumber: number, i: number, ttlDate: string | null) => {
    const existing = flightLine(dayNumber, i)?.ticketingTimeLimit;
    const time = existing ? nptTime(existing) : "23:59";
    ticketingSave.mutate({
      lineKey: `${dayNumber}:${i}`,
      payload: { ticketingTimeLimit: ttlDate ? `${ttlDate}T${time}:00+05:45` : null },
    });
  };

  // Booking status of a flight — the same per-row status the Ticketing dashboard uses.
  const flightStatusMutation = useMutation({
    mutationFn: ({ lineKey, status }: { lineKey: string; status: DashboardLineStatus }) =>
      departmentDashboardApi.updateLineStatus(bookingId, lineKey, status),
    onError: (e: any) =>
      toast({ title: "Could not update status", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["booking", bookingId] });
      invalidateTicketing();
    },
  });

  /** Mirrors the dashboard's rule: a Confirmed / Cancelled itinerary row wins, then the row's own status, then the booking's. */
  const flightStatusOf = (dayNumber: number, i: number): DashboardLineStatus | "pending" | "" => {
    const sup = supplierFor("flight" as SupplierType, dayNumber, i);
    const stored = (booking as any)?.lineStatuses?.[`TICKETING:${dayNumber}:${i}`];
    // An Issued flight is Confirmed on its itinerary row too (that is what locks / amends the booking), so it shows
    // Issued only when "Issued" was picked; otherwise Confirmed.
    if (sup?.status === "confirmed") return stored === "issued" ? "issued" : "confirmed";
    if (sup?.status === "cancelled") return "cancelled";
    // An amendment sent this flight back to Pending — it must not fall back to the booking's own Confirmed below.
    if (stored === "pending") return "pending";
    if (stored && (FLIGHT_STATUS_ORDER as string[]).includes(stored)) return stored as DashboardLineStatus;
    const b = (booking as any)?.status as string | undefined;
    if (b && ["confirmed", "partially_paid", "fully_paid", "in_progress", "completed"].includes(b)) return "confirmed";
    if (b === "cancelled") return "cancelled";
    return "";
  };

  // Vehicle number / road captain for a booked vehicle → the transport row's
  // vehicleAssignments (whole array is sent). Optimistic, rolled back on failure.
  const vehicleMutation = useMutation({
    mutationFn: ({ id, assignments }: { id: string; assignments: VehicleAssignment[] }) =>
      bookingApi.updateItineraryTableLine(bookingId, id, { vehicleAssignments: assignments }),
    onMutate: async ({ id, assignments }) => {
      await qc.cancelQueries({ queryKey: ["booking-suppliers", bookingId] });
      const previous = qc.getQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId]);
      qc.setQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId], (old) =>
        (old ?? []).map((s) => (s.id === id ? { ...s, vehicleAssignments: assignments } : s)),
      );
      return { previous };
    },
    onError: (e: any, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(["booking-suppliers", bookingId], ctx.previous);
      toast({
        title: "Could not save vehicle details",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      });
    },
    onSettled: invalidate,
  });

  const rows = useMemo(() => buildRows(days, roomAssignments ?? []), [days, roomAssignments]);
  const suppliersByTypeDay = useMemo(() => groupSuppliersByTypeAndDay(suppliers), [suppliers]);

  // The vehicles registered under every transport vendor used on this itinerary.
  const transportVendors = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of rows) for (const t of r.transport) if (t.vendorId && !byId.has(t.vendorId)) byId.set(t.vendorId, t.name ?? "");
    return Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id));
  }, [rows]);
  const transportVendorIds = useMemo(() => transportVendors.map((v) => v.id), [transportVendors]);
  const { data: vehiclesByVendorData, isLoading: vehiclesQueryLoading } = useQuery({
    queryKey: ["booking-itinerary-transport-vehicles", transportVendors.map((v) => `${v.id}:${v.name}`).join("|")],
    queryFn: () => fetchTransportVehicles(transportVendors),
    enabled: workSections.transport && transportVendorIds.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const vehiclesByVendor: Record<string, TransportVehicle[] | null> = vehiclesByVendorData ?? {};

  // Pick-up time of every transport service on this itinerary (Service.pickupTime, "HH:mm"), shown under the
  // transport name. Read-only; a service that can't be read simply shows no time.
  const transportServiceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) for (const t of r.transport) if (t.pickupServiceId) ids.add(t.pickupServiceId);
    return Array.from(ids).sort();
  }, [rows]);
  const { data: pickupTimeByService = {} } = useQuery({
    queryKey: ["booking-itinerary-transport-pickup-times", transportServiceIds.join("|")],
    queryFn: async () => {
      const entries = await Promise.all(
        transportServiceIds.map(async (id) => {
          const svc = await serviceApi.get(id).catch(() => null);
          const time = String(svc?.pickupTime ?? "").trim();
          return [id, /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : ""] as const;
        }),
      );
      return Object.fromEntries(entries.filter(([, t]) => t)) as Record<string, string>;
    },
    enabled: sections.transport && transportServiceIds.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const vehiclesLoading =
    workSections.transport && ((transportVendorIds.length > 0 && vehiclesQueryLoading) || inhouseQueryLoading);

  // A supplier-status row has to exist for a hotel / transport / flight / guide
  // selection before its status, vehicle, PNR, TTL date or guide can be saved.
  // If any are missing (a brand-new booking, or a selection with no row yet),
  // create them once automatically when the booking is opened by someone who can
  // edit it — otherwise those cells just say "Not synced" and nothing can be picked.
  const autoSyncedRef = useRef(false);
  useEffect(() => {
    if (autoSyncedRef.current || isLoading || suppliersError || !canEditStatus || seedMutation.isPending) return;
    const missing = rows.some(
      (r) =>
        r.accommodation.some((_, i) => !suppliersByTypeDay.get(`hotel:${r.dayNumber}`)?.[i]) ||
        r.transport.some((_, i) => !suppliersByTypeDay.get(`transport:${r.dayNumber}`)?.[i]) ||
        r.airline.some((_, i) => !suppliersByTypeDay.get(`flight:${r.dayNumber}`)?.[i]) ||
        r.guide.some((_, i) => !suppliersByTypeDay.get(`guide:${r.dayNumber}`)?.[i]),
    );
    if (!missing) return;
    autoSyncedRef.current = true; // once per page visit — never loops
    seedMutation.mutate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, suppliersByTypeDay, isLoading, suppliersError, canEditStatus]);

  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;
  const lastDayNumber = rows.length > 0 ? rows[rows.length - 1].dayNumber : null;

  /**
   * The date the user chose for a day added with "Additional booking" (pre night, post night, airport transfer), or null
   * for every other day. Those days show EXACTLY that date — not the date of their place in the trip.
   */
  function chosenDateForDay(dayNumber: number): Date | null {
    const day = (days ?? []).find((d) => Number(d?.dayNumber) === dayNumber);
    const raw = typeof day?._additionalDate === "string" ? day._additionalDate.trim().slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
    const d = new Date(raw + "T00:00:00");
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function dateForDay(dayNumber: number): Date | null {
    const chosen = chosenDateForDay(dayNumber);
    if (chosen) return chosen;
    if (!dep) return null;
    const day = (days ?? []).find((d) => Number(d?.dayNumber) === dayNumber);
    if (ret && dayNumber === lastDayNumber && !isPostNight(day)) return ret;
    return addDays(dep, dayDateOffset(day, dayNumber));
  }

  function isPostNight(day: any): boolean {
    return day?._nightExtension === "post";
  }

  /**
   * The flight dates listed on a day. A post night shares its date with the trip's last day, so it leaves that date's
   * flights to that day, and also picks up its check-out date when no itinerary day falls on it (no flight is lost
   * or listed twice).
   */
  function flightDateKeys(dayNumber: number): string[] {
    const d = dateForDay(dayNumber);
    if (!d) return [];
    const key = format(d, "yyyy-MM-dd");
    const all = days ?? [];
    if (!isPostNight(all.find((x) => Number(x?.dayNumber) === dayNumber))) return [key];
    const next = format(addDays(d, 1), "yyyy-MM-dd");
    const taken = (k: string, list: any[]) => list.some((x) => dateKeyForDay(Number(x?.dayNumber)) === k);
    const keys: string[] = [];
    if (!taken(key, all.filter((x) => !isPostNight(x)))) keys.push(key);
    if (!taken(next, all)) keys.push(next);
    return keys;
  }

  /** Days that fall on the same calendar date share one key (falls back to the day number when there are no dates). */
  function dateKeyForDay(dayNumber: number): string {
    const d = dateForDay(dayNumber);
    return d ? format(d, "yyyy-MM-dd") : `day-${dayNumber}`;
  }

  /**
   * The pax whose flight is on THIS itinerary day's date (pax details → arrival / departure flight number, date and
   * time), ONE ROW PER PAX FLIGHT with the traveller's name and details. A pax's arrival flight counts on its arrival
   * date and its departure flight on its departure date, so a pax can appear twice on a day that has both. Days without
   * a date have nothing to match. Sorted by flight time, arrival before departure when the times are equal, then by pax.
   */
  function paxFlightsForDay(dayNumber: number): PaxFlightRow[] {
    const keys = flightDateKeys(dayNumber);
    if (!keys.length || !paxDetails?.length) return [];
    const rows: PaxFlightRow[] = [];
    paxDetails.forEach((p, idx) => {
      for (const kind of PAX_FLIGHT_KINDS) {
        const leg = paxFlightLeg(p, kind);
        if (!leg.date || !keys.includes(leg.date)) continue;
        rows.push({
          paxId: p.id || `pax-${idx}`,
          paxLabel: `Pax ${p.label || idx + 1}`,
          paxName: p.paxName?.trim() || "",
          kind,
          flightNumber: leg.number,
          flightDate: leg.date,
          flightTime: leg.time,
          nationality: p.nationality?.trim() || "",
          passportNo: p.passportNo?.trim() || "",
        });
      }
    });
    const order = new Map(rows.map((r, n) => [r, n]));
    return rows.sort(
      (a, b) =>
        (a.flightTime || "99:99").localeCompare(b.flightTime || "99:99") ||
        PAX_FLIGHT_KINDS.indexOf(a.kind) - PAX_FLIGHT_KINDS.indexOf(b.kind) ||
        (order.get(a) ?? 0) - (order.get(b) ?? 0),
    );
  }

  /**
   * The rows of the "View more" modal: ONE PER PAX FLIGHT on this day's date, in a stable order — arrivals first
   * (by time), then departures (by time), pax order when the times are equal. A pick-up at the airport and a
   * drop-off at the airport are different trips, and adding a departure never moves the rows already filled in
   * for the arrivals. Row `k` of the modal is vehicle slot `k` of the transport line.
   */
  function paxFlightSlotsForDay(dayNumber: number): PaxFlightRow[] {
    return paxFlightsForDay(dayNumber)
      .map((f, n) => ({ f, n }))
      .sort((a, b) => PAX_FLIGHT_KINDS.indexOf(a.f.kind) - PAX_FLIGHT_KINDS.indexOf(b.f.kind) || a.n - b.n)
      .map(({ f }) => f);
  }

  /**
   * How many vehicle slots one transport selection has on a day. Normal transport: the itinerary's quantity.
   * International / Mountain (flight-linked): one per pax flight on that date (so 3 pax flying that day = 3 rows),
   * never fewer than the vehicles already saved. With no pax flight on the date it falls back to the itinerary's
   * quantity, as before.
   */
  function slotCountFor(dayNumber: number, item: RowItem, index: number): number {
    const qty = item.vehicleQty ?? 1;
    if (!isFlightTransport(item)) return qty;
    const saved = supplierFor("transport" as SupplierType, dayNumber, index)?.vehicleAssignments?.length ?? 0;
    const flights = paxFlightSlotsForDay(dayNumber).length;
    return Math.min(MAX_FLIGHT_SLOTS, Math.max(flights > 0 ? flights : qty, saved));
  }

  /** Nth item of `type` on a given day <-> Nth seeded supplier-status row of that type/day. */
  function supplierFor(type: SupplierType, dayNumber: number, index: number): BookingSupplierStatus | undefined {
    return suppliersByTypeDay.get(`${type}:${dayNumber}`)?.[index];
  }

  // Guide currently chosen for a slot. The status row is seeded with the
  // itinerary's guide SERVICE name, which isn't a chosen person — so a saved
  // name only counts once it differs from that service name.
  function assignedGuide(dayNumber: number, index: number, serviceName: string): { name: string; staff?: GuideStaff } {
    const saved = (supplierFor("guide" as SupplierType, dayNumber, index)?.supplierName ?? "").trim();
    if (!saved || normName(saved) === normName(serviceName)) return { name: "" };
    return { name: saved, staff: guides.find((g) => normName(g.name) === normName(saved)) };
  }

  // date → (slot → guide key) for every guide slot that has a guide picked.
  const guidesTakenByDate = useMemo(() => {
    const byDate = new Map<string, Map<string, string>>();
    for (const row of rows) {
      const dk = dateKeyForDay(row.dayNumber);
      if (!byDate.has(dk)) byDate.set(dk, new Map());
      row.guide.forEach((item, i) => {
        if (item.isPorter) return;
        const { name, staff } = assignedGuide(row.dayNumber, i, item.name);
        if (name) byDate.get(dk)!.set(`${row.dayNumber}:${i}`, staff?.id ?? `name:${normName(name)}`);
      });
    }
    return byDate;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, suppliersByTypeDay, guides, departureDate, returnDate]);

  /**
   * Options for one guide slot: the inventory guides that belong to that slot's
   * guide (see staffMatchesGuideItem), minus guides already picked in OTHER
   * slots on the same date. If NO inventory guide is linked to this guide/role
   * at all, every guide is offered instead (`fallback`), so the dropdown is
   * never a dead end just because the inventory isn't linked up yet.
   */
  function guideOptionsFor(
    dayNumber: number,
    index: number,
    item: RowItem,
  ): { options: GuideStaff[]; fallback: boolean; allTaken: boolean } {
    const matched = guides.filter((g) => staffMatchesGuideItem(g, item));
    const fallback = matched.length === 0 && guides.length > 0;
    const pool = fallback ? guides : matched;

    const taken = guidesTakenByDate.get(dateKeyForDay(dayNumber));
    if (!taken) return { options: pool, fallback, allTaken: false };
    const slot = `${dayNumber}:${index}`;
    const usedElsewhere = new Set<string>();
    taken.forEach((key, s) => {
      if (s !== slot) usedElsewhere.add(key);
    });
    const options = pool.filter((g) => !usedElsewhere.has(g.id));
    return { options, fallback, allTaken: pool.length > 0 && options.length === 0 };
  }

  function handleSelectGuide(dayNumber: number, index: number, guide: GuideStaff) {
    if (!canEditGuide) return;
    const supplier = supplierFor("guide" as SupplierType, dayNumber, index);
    if (!supplier) {
      toast({
        title: "Sync statuses first",
        description: "Use “Sync statuses from itinerary” so this guide can be saved.",
        variant: "destructive",
      });
      return;
    }
    if (normName(supplier.supplierName) === normName(guide.name)) return;
    // Picking the guide on the first guide row also fills the other days (they stay editable one by one).
    const followers = guideFollowers(dayNumber, index, guide);
    if (followers.length > 0) {
      assignGuidesBulkMutation.mutate([{ id: supplier.id, guideName: guide.name }, ...followers]);
      return;
    }
    assignGuideMutation.mutate({ id: supplier.id, guideName: guide.name });
  }

  /**
   * Empties one guide slot. The line goes back to the value it was seeded with (the guide SERVICE name), which the
   * whole app already reads as "no guide selected". Only this line changes: other days keep their guide.
   */
  function handleClearGuide(dayNumber: number, index: number, serviceName: string) {
    if (!canEditGuide) return;
    const supplier = supplierFor("guide" as SupplierType, dayNumber, index);
    if (!supplier) return;
    assignGuideMutation.mutate({ id: supplier.id, guideName: serviceName ?? "" });
  }

  /**
   * "Same guide for the whole trip": when the guide is picked on the FIRST guide row (the first day that has a guide
   * line, its first non-porter guide), the same role's guide on every other day follows it — but only a line that is
   * still empty or still holds the guide this row had before (it was following). A line somebody set to another guide
   * keeps it, and a Confirmed line is never touched. The guide must also be pickable there (same rules as that line's
   * own dropdown). Any line can still be changed afterwards on its own: only a pick on the first row spreads.
   */
  function guideFollowers(dayNumber: number, index: number, guide: GuideStaff): { id: string; guideName: string }[] {
    const firstRow = rows.find((r) => shownGuides(r).length > 0);
    if (!firstRow || firstRow.dayNumber !== dayNumber) return [];
    const lead = shownGuides(firstRow)[0];
    if (lead.i !== index) return [];
    const roleKey = (it: RowItem) => normName(it.roleName || it.name);
    const previous = assignedGuide(dayNumber, index, lead.item.name).name;
    const out: { id: string; guideName: string }[] = [];
    for (const row of rows) {
      if (row.dayNumber === dayNumber) continue;
      const slot = shownGuides(row).find(({ item }) => roleKey(item) === roleKey(lead.item));
      if (!slot) continue;
      const sup = supplierFor("guide" as SupplierType, row.dayNumber, slot.i);
      if (!sup || sup.status === "confirmed") continue;
      const current = assignedGuide(row.dayNumber, slot.i, slot.item.name).name;
      if (current && !(previous && normName(current) === normName(previous))) continue; // set by hand — keep it
      if (normName(current) === normName(guide.name)) continue;
      if (!guideOptionsFor(row.dayNumber, slot.i, slot.item).options.some((o) => o.id === guide.id)) continue;
      out.push({ id: sup.id, guideName: guide.name });
    }
    return out;
  }

  // ── Transport: pickup time — Save, then the task window ──────────────────

  /**
   * Saves the pickup time the user picked (or the reset to the service's own time when `next` is null) and, once
   * it is saved, opens the task window with the transport date, pickup time, vehicle number(s) and road captain(s).
   */
  async function savePickupTime(args: {
    row: DayRow;
    item: RowItem;
    index: number;
    supplierId: string;
    /** Pickup time shown before this edit ("" when none). */
    previous: string;
    /** The time to save, or null to go back to the service's own time. */
    next: string | null;
    /** The service's own pickup time ("" when none). */
    serviceDefault: string;
  }) {
    const { row, item, index, supplierId, previous, next, serviceDefault } = args;
    try {
      await pickupMutation.mutateAsync({
        id: supplierId,
        pickupTime: next,
        previousPickupTime: previous || null,
        serviceId: item.pickupServiceId ?? null,
        defaultPickupTime: next === null ? serviceDefault || null : null,
      });
    } catch {
      // pickupMutation already shows the error toast; the draft stays so the user can try again.
      return;
    }
    clearPickupDraft(supplierId);

    const newTime = next ?? serviceDefault;
    const lines: AmendChangeGroup["lines"] = [
      { label: "Date", to: row.date ? format(row.date, "d MMM yyyy") : `Day ${row.dayNumber}` },
      previous && previous !== newTime
        ? { label: "Pickup time", from: previous, to: newTime || "—" }
        : { label: "Pickup time", to: newTime || "—" },
    ];
    const slotTotal = isFlightTransport(item) ? 1 : slotCountFor(row.dayNumber, item, index);
    for (let k = 0; k < slotTotal; k++) {
      const a = assignmentFor(row.dayNumber, index, k);
      const rcName = a.roadCaptainName || (a.roadCaptainId ? roadCaptains.find((r) => r.id === a.roadCaptainId)?.name ?? "" : "");
      const suffix = slotTotal > 1 ? ` (${k + 1} of ${slotTotal})` : "";
      lines.push({ label: `Vehicle number${suffix}`, to: a.vehicleNumber || "Not assigned yet" });
      lines.push({ label: `Road captain${suffix}`, to: rcName || "Not assigned yet" });
    }
    setPickupTask({
      groups: [{ title: `Transport — Day ${row.dayNumber}${item.name ? ` · ${item.name}` : ""}`, lines }],
      label: bookingRef(booking),
    });
  }

  // ── Transport: vehicle number + road captain ──────────────────────────────

  /** What's saved for vehicle slot `k` of the `index`th transport selection on a day. */
  function assignmentFor(dayNumber: number, index: number, k: number): VehicleAssignment {
    const a = supplierFor("transport" as SupplierType, dayNumber, index)?.vehicleAssignments?.[k];
    return {
      vehicleNumber: (a?.vehicleNumber ?? "").trim(),
      roadCaptainId: a?.roadCaptainId ?? null,
      roadCaptainName: a?.roadCaptainName ?? null,
      vehicleTypeId: a?.vehicleTypeId ?? null,
      vehicleTypeName: a?.vehicleTypeName ?? null,
      tourOfficerId: a?.tourOfficerId ?? null,
      tourOfficerName: a?.tourOfficerName ?? null,
      flightTime: a?.flightTime ?? null,
      vendorId: a?.vendorId ?? null,
      vendorName: a?.vendorName ?? null,
      serviceId: a?.serviceId ?? null,
      serviceName: a?.serviceName ?? null,
    };
  }

  /**
   * The vehicle type booked for slot `k`: the one picked in the View more panel, else the one on the itinerary.
   * Rows that never had a type picked there behave exactly as before.
   */
  function bookedTypeFor(dayNumber: number, index: number, k: number, item: RowItem): { id: string | null; name: string | null } {
    const a = assignmentFor(dayNumber, index, k);
    if (a.vehicleTypeId || a.vehicleTypeName) return { id: a.vehicleTypeId ?? null, name: a.vehicleTypeName ?? null };
    return { id: item.vehicleTypeId ?? null, name: item.vehicleTypeName ?? null };
  }

  /**
   * Why a transport line cannot be set to Confirmed yet: every booked vehicle needs a vehicle number OR a vendor.
   * null when all of them are picked.
   */
  function transportConfirmBlock(dayNumber: number, index: number, qty: number): string | null {
    const missing: number[] = [];
    for (let k = 0; k < qty; k++) {
      const a = assignmentFor(dayNumber, index, k);
      if (!a.vehicleNumber && !a.vendorId) missing.push(k + 1);
    }
    if (missing.length === 0) return null;
    return qty > 1
      ? `Select a vehicle number or vendor for vehicle ${missing.join(", ")} of ${qty} before confirming`
      : "Select a vehicle number or vendor before confirming";
  }

  // date → (slot → value) for every vehicle number / road captain already picked,
  // so one vehicle or one captain can't be put on two vehicles on the same date.
  // International / Mountain lines are left out on purpose: one vehicle (and one road captain) can serve several pax /
  // flights on the same date, so their rows neither hide a vehicle or captain from each other nor from anyone else.
  const assignmentsTakenByDate = useMemo(() => {
    const vehicles = new Map<string, Map<string, string>>();
    const captains = new Map<string, Map<string, string>>();
    // slot → its vehicle number: a road captain is only "taken" by a slot that runs a DIFFERENT vehicle.
    const slotVehicles = new Map<string, Map<string, string>>();
    for (const row of rows) {
      const dk = dateKeyForDay(row.dayNumber);
      if (!vehicles.has(dk)) vehicles.set(dk, new Map());
      if (!captains.has(dk)) captains.set(dk, new Map());
      if (!slotVehicles.has(dk)) slotVehicles.set(dk, new Map());
      row.transport.forEach((item, i) => {
        if (isFlightTransport(item)) return;
        const saved = supplierFor("transport" as SupplierType, row.dayNumber, i)?.vehicleAssignments ?? [];
        const slots = Math.max(slotCountFor(row.dayNumber, item, i), saved.length);
        for (let k = 0; k < slots; k++) {
          const a = assignmentFor(row.dayNumber, i, k);
          const slot = `${row.dayNumber}:${i}:${k}`;
          if (a.vehicleNumber) {
            vehicles.get(dk)!.set(slot, normName(a.vehicleNumber));
            slotVehicles.get(dk)!.set(slot, normName(a.vehicleNumber));
          }
          if (a.roadCaptainId) captains.get(dk)!.set(slot, a.roadCaptainId);
        }
      });
    }
    return { vehicles, captains, slotVehicles };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, suppliersByTypeDay, departureDate, returnDate, paxDetails]);

  /**
   * Values picked in OTHER slots on the same date. Always empty for International / Mountain lines — the same
   * vehicle and the same road captain may be picked on as many of their rows (pax) as needed.
   */
  function takenElsewhere(kind: "vehicles" | "captains", dayNumber: number, index: number, k: number, forVehicle?: string): Set<string> {
    const used = new Set<string>();
    const line = rows.find((r) => r.dayNumber === dayNumber)?.transport[index];
    if (line && isFlightTransport(line)) return used;
    const slot = `${dayNumber}:${index}:${k}`;
    const dk = dateKeyForDay(dayNumber);
    // The same vehicle number may serve several transport lines on a date (the server refuses two ITINERARIES at the
    // same date and time), so vehicle numbers are never hidden. A road captain, however, stays with their vehicle: a
    // slot running the SAME vehicle does not take them, only slots with a different vehicle do.
    if (kind === "vehicles") return used;
    const mine = normName(forVehicle ?? assignmentFor(dayNumber, index, k).vehicleNumber);
    assignmentsTakenByDate.captains.get(dk)?.forEach((val, s) => {
      if (s === slot) return;
      if (mine && assignmentsTakenByDate.slotVehicles.get(dk)?.get(s) === mine) return;
      used.add(val);
    });
    return used;
  }

  /**
   * Vehicle Number options for one slot: ONLY vehicles of the booked vehicle type (e.g. a booked 4WD Jeep lists
   * only 4WD Jeep numbers; a booked "Car / SUVs" lists the Car numbers AND the SUV numbers, whatever their case) — the
   * transport vendor's registered vehicles plus the in-house vehicles of that type —
   * minus numbers already picked in other slots on the same date. When no vehicle type is booked there is nothing
   * to match against, so every vehicle is listed as before. A number already saved on the slot stays selectable.
   */
  function vehicleOptionsFor(dayNumber: number, index: number, k: number, item: RowItem) {
    const registered = item.vendorId ? vehiclesByVendor[item.vendorId] : undefined;
    const failed = registered === null;
    const all = registered ?? [];
    const booked = bookedTypeFor(dayNumber, index, k, item);
    const wantsType = !!(booked.id || booked.name);
    const sameType = (typeId: string | null | undefined, ...typeNames: Array<string | null | undefined>) =>
      (!!booked.id && !!typeId && typeId === booked.id) ||
      (!!booked.name && typeNames.some((n) => !!n && vehicleTypeNameMatches(n, booked.name)));
    const pool = wantsType ? all.filter((v) => sameType(v.vehicleTypeId, v.vehicleTypeName)) : all;
    // In-house vehicles: matched by their vehicle type (legacy vehicles without one by their typed name).
    const inhousePool = wantsType
      ? inhouseVehicles.filter((v) => sameType(v.vehicleTypeId, v.vehicleTypeName, v.vehicleName))
      : inhouseVehicles;

    const used = takenElsewhere("vehicles", dayNumber, index, k); // always empty: the same number may be reused on a date
    const options: PickerOption[] = pool
      .filter((v) => !used.has(normName(v.vehicleNumber)))
      .map((v) => ({ id: v.vehicleNumber, label: v.vehicleNumber, sub: v.vehicleTypeName }));

    // In-house vehicles are offered after the vendor's own vehicles (a number already listed above isn't repeated).
    const listed = new Set(options.map((o) => normName(o.id)));
    const inhouseOptions: PickerOption[] = inhousePool
      .filter((v) => !used.has(normName(v.vehicleNumber)) && !listed.has(normName(v.vehicleNumber)))
      .map((v) => ({
        id: v.vehicleNumber,
        label: v.vehicleNumber,
        sub: ["In-house", v.vehicleTypeName ?? v.vehicleName, v.condition ? INHOUSE_CONDITION_LABEL[v.condition] : null]
          .filter(Boolean)
          .join(" · "),
      }));
    const hasPool = pool.length > 0 || inhousePool.length > 0;

    return {
      options: [...options, ...inhouseOptions],
      failed,
      notice: undefined as string | undefined,
      emptyText: hasPool
        ? "Every matching vehicle is already assigned on this date"
        : wantsType
          ? `No “${booked.name ?? "matching"}” vehicle numbers found${failed ? " (couldn’t load this vendor’s vehicles)" : ""}`
          : failed
            ? "Couldn’t load this vendor’s vehicles"
            : "No vehicles are registered under this transport vendor",
    };
  }

  /**
   * Vehicle Number options of the TABLE cell: the vehicle numbers (as in vehicleOptionsFor) followed by a "Vendors"
   * section with every transport vendor. Picking a vendor never sets a vehicle number.
   */
  function vehicleCellOptionsFor(dayNumber: number, index: number, k: number, item: RowItem) {
    const vo = vehicleOptionsFor(dayNumber, index, k, item);
    const vendorOptions: PickerOption[] = transportVendorList.map((v) => ({
      id: `${VENDOR_OPTION_PREFIX}${v.id}`,
      label: v.name,
      group: "Vendors",
    }));
    return { ...vo, options: [...vo.options, ...vendorOptions] };
  }

  /**
   * Vehicle Booked from a picked vendor route. On a normal transport line the vehicle type of the route picked in the
   * vendor window becomes the slot's Vehicle Booked (a route offered in several vehicle types keeps the itinerary's own
   * type if the route has it, otherwise the line falls back to the itinerary's type). International / Mountain lines
   * keep their own Vehicle Booked picker, so they are never touched here.
   */
  function routeVehicleTypePatch(line: RowItem, route: VendorRouteOpt): Partial<VehicleAssignment> {
    if (isFlightTransport(line)) return {};
    let pick = route.vehicleTypes.length === 1 ? route.vehicleTypes[0] : undefined;
    if (!pick && route.vehicleTypes.length > 1) {
      pick = route.vehicleTypes.find(
        (t) => (!!line.vehicleTypeId && t.id === line.vehicleTypeId) || (!!line.vehicleTypeName && looseKey(t.name) === looseKey(line.vehicleTypeName)),
      );
    }
    if (!pick) return { vehicleTypeId: null, vehicleTypeName: null };
    const id = pick.id ?? vehicleTypes.find((t) => looseKey(t.name) === looseKey(pick!.name))?.id ?? null;
    return { vehicleTypeId: id, vehicleTypeName: pick.name };
  }

  /** Undoes routeVehicleTypePatch when the vendor / route it came from is cleared or replaced (normal transport lines only). */
  function routeVehicleTypeReset(dayNumber: number, index: number): Partial<VehicleAssignment> {
    const line = rows.find((r) => r.dayNumber === dayNumber)?.transport[index];
    return line && isFlightTransport(line) ? {} : { vehicleTypeId: null, vehicleTypeName: null };
  }

  /** A pick in the Vehicle Number dropdown: a vendor (saved on the assignment only) or a vehicle number. */
  function handlePickVehicleOrVendor(dayNumber: number, index: number, k: number, item: RowItem, id: string) {
    if (!id.startsWith(VENDOR_OPTION_PREFIX)) {
      handlePickVehicle(dayNumber, index, k, item, id);
      return;
    }
    const vendorId = id.slice(VENDOR_OPTION_PREFIX.length);
    const vendor = transportVendorList.find((v) => v.id === vendorId);
    if (!vendor) return;
    const cur = assignmentFor(dayNumber, index, k);
    if (cur.vendorId === vendor.id && !cur.vehicleNumber) return;
    // The slot holds EITHER a vehicle number OR a vendor: picking a vendor drops the vehicle number, and the road
    // captain that came with it (it is typed in for a vendor). A different vendor has different routes too, so the
    // route picked for the old one is dropped.
    saveVehicleSlot(dayNumber, index, k, {
      vehicleNumber: "",
      vendorId: vendor.id,
      vendorName: vendor.name,
      serviceId: null,
      serviceName: null,
      roadCaptainId: null,
      roadCaptainName: null,
      ...routeVehicleTypeReset(dayNumber, index),
    });
  }

  /** Types a road captain (free text, no inventory id) onto a vehicle slot. */
  function saveTypedCaptain(dayNumber: number, index: number, k: number, name: string) {
    saveVehicleSlot(dayNumber, index, k, { roadCaptainId: null, roadCaptainName: name || null });
  }

  /**
   * The Vehicle Number dropdown (vehicle numbers, then a "Vendors" section) with the "View more" button that appears
   * once a vendor is picked. Used by the International / Mountain "View more" modal; the table cell uses the same logic.
   */
  function renderVehicleVendorPicker(dayNumber: number, index: number, k: number, item: RowItem, disabled: boolean) {
    const a = assignmentFor(dayNumber, index, k);
    const cellVo = vehicleCellOptionsFor(dayNumber, index, k, item);
    return (
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <PickerCell
            valueLabel={a.vehicleNumber || a.vendorName || ""}
            selectedId={a.vehicleNumber || (a.vendorId ? `${VENDOR_OPTION_PREFIX}${a.vendorId}` : null)}
            options={cellVo.options}
            placeholder="Select vehicle / vendor"
            searchPlaceholder="Search vehicle number or vendor…"
            notice={cellVo.notice}
            emptyText={cellVo.emptyText}
            onSelect={(id) => handlePickVehicleOrVendor(dayNumber, index, k, item, id)}
            onClear={() =>
              a.vehicleNumber
                ? saveVehicleSlot(dayNumber, index, k, { vehicleNumber: "", roadCaptainId: null, roadCaptainName: null })
                : saveVehicleSlot(dayNumber, index, k, { vendorId: null, vendorName: null, serviceId: null, serviceName: null, roadCaptainId: null, roadCaptainName: null })
            }
            loading={vehiclesLoading}
            disabled={disabled}
            allowCustom
            loadingText="Loading vehicles…"
          />
        </div>
      </div>
    );
  }

  /** What a selected road captain shows in the table: the name and their contact number, e.g. "Pemba Sherpa · 9841234567". */
  function captainLabelFor(a: VehicleAssignment): string {
    const rc = a.roadCaptainId ? roadCaptains.find((r) => r.id === a.roadCaptainId) : undefined;
    const name = a.roadCaptainName || rc?.name || "";
    if (!name) return "";
    return rc?.phone ? `${name} · ${rc.phone}` : name;
  }

  /** Road Captain options: every active captain in the inventory, minus those already picked on the same date. */
  function captainOptionsFor(dayNumber: number, index: number, k: number) {
    const used = takenElsewhere("captains", dayNumber, index, k);
    const options: PickerOption[] = roadCaptains
      .filter((r) => !used.has(r.id))
      .map((r) => ({ id: r.id, label: r.name, sub: r.phone }));
    return {
      options,
      emptyText:
        roadCaptains.length > 0
          ? "Every road captain is already assigned on this date"
          : "No road captains found in the inventory",
    };
  }

  /** Tour Officer options: every active guide whose role / assigned service is "Tour Officer". */
  function tourOfficerOptions(): { options: PickerOption[]; emptyText: string } {
    return {
      options: tourOfficers.map((t) => ({ id: t.id, label: t.name, sub: t.phone })),
      emptyText: "No guides with the Tour Officer role / service found in the inventory",
    };
  }

  /** Merge `patch` into vehicle slot `k` of a transport selection and save the whole assignments array. */
  function saveVehicleSlot(dayNumber: number, index: number, k: number, patch: Partial<VehicleAssignment>) {
    // Read the newest cached rows (not the render's copy) so two quick edits don't overwrite each other.
    const latest = qc.getQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId]) ?? suppliers;
    const supplier = groupSuppliersByTypeAndDay(latest).get(`transport:${dayNumber}`)?.[index];
    if (!supplier) {
      toast({
        title: "Sync statuses first",
        description: "Use “Sync statuses from itinerary” so this vehicle can be saved.",
        variant: "destructive",
      });
      return;
    }
    const next: VehicleAssignment[] = (supplier.vehicleAssignments ?? []).map((a) => ({
      vehicleNumber: a?.vehicleNumber ?? "",
      roadCaptainId: a?.roadCaptainId ?? null,
      roadCaptainName: a?.roadCaptainName ?? null,
      vehicleTypeId: a?.vehicleTypeId ?? null,
      vehicleTypeName: a?.vehicleTypeName ?? null,
      tourOfficerId: a?.tourOfficerId ?? null,
      tourOfficerName: a?.tourOfficerName ?? null,
      flightTime: a?.flightTime ?? null,
      vendorId: a?.vendorId ?? null,
      vendorName: a?.vendorName ?? null,
      serviceId: a?.serviceId ?? null,
      serviceName: a?.serviceName ?? null,
    }));
    while (next.length <= k) next.push({ ...EMPTY_ASSIGNMENT });
    next[k] = { ...next[k], ...patch };

    // International / Mountain: keep one entry per pax-flight row (so the confirm check knows every row's vehicle is
    // still needed) and remember which flight time each row was assigned for.
    const item = rows.find((r) => r.dayNumber === dayNumber)?.transport[index];
    if (item && isFlightTransport(item)) {
      const flights = paxFlightSlotsForDay(dayNumber);
      const total = slotCountFor(dayNumber, item, index);
      while (next.length < total) next.push({ ...EMPTY_ASSIGNMENT });
      // Drop leftover EMPTY entries beyond the slots still needed (e.g. a pax's flight was changed or removed).
      while (next.length > total && !next[next.length - 1].vehicleNumber && !next[next.length - 1].vendorId && !next[next.length - 1].roadCaptainId && !next[next.length - 1].roadCaptainName && !next[next.length - 1].tourOfficerId) next.pop();
      next.forEach((a, n) => {
        if (n === k || !a.flightTime) a.flightTime = flights[n]?.flightTime || a.flightTime || null;
      });
    }
    vehicleMutation.mutate({ id: supplier.id, assignments: next });
  }

  function handlePickVehicle(dayNumber: number, index: number, k: number, item: RowItem, vehicleNumber: string) {
    const patch: Partial<VehicleAssignment> = { vehicleNumber };

    // A cleared vehicle number takes its road captain with it.
    if (!vehicleNumber.trim()) {
      patch.vehicleNumber = "";
      patch.roadCaptainId = null;
      patch.roadCaptainName = null;
      saveVehicleSlot(dayNumber, index, k, patch);
      return;
    }

    // The slot holds EITHER a vehicle number OR a vendor: picking a vehicle number drops the vendor / route and the
    // road captain typed for it, so the captain below is filled in from the vehicle itself.
    const hadVendor = !!assignmentFor(dayNumber, index, k).vendorId;
    if (hadVendor) {
      Object.assign(patch, { vendorId: null, vendorName: null, serviceId: null, serviceName: null, roadCaptainId: null, roadCaptainName: null, ...routeVehicleTypeReset(dayNumber, index) });
    }

    const inhouse = inhouseVehicles.find((v) => looseKey(v.vehicleNumber) === looseKey(vehicleNumber));
    if (inhouse) {
      // In-house vehicle: its assigned road captain is filled in automatically
      // (replacing any captain already on this slot). The captain dropdown stays
      // editable, so it can still be changed afterwards.
      if (inhouse.roadCaptainId) {
        const rc = roadCaptains.find((r) => r.id === inhouse.roadCaptainId);
        const rcName = rc?.name ?? inhouse.roadCaptainName;
        if (rcName) {
          if (takenElsewhere("captains", dayNumber, index, k, vehicleNumber).has(inhouse.roadCaptainId)) {
            toast({
              title: "Road captain not filled in",
              description: `${rcName} is already assigned to another vehicle on this date. Pick a road captain manually.`,
            });
          } else {
            patch.roadCaptainId = inhouse.roadCaptainId;
            patch.roadCaptainName = rcName;
          }
        }
      }
    } else if (hadVendor || !assignmentFor(dayNumber, index, k).roadCaptainId) {
      // Convenience: if this slot has no road captain yet and the vendor's record
      // names one for this vehicle, pre-fill it (still changeable afterwards).
      const reg = item.vendorId ? vehiclesByVendor[item.vendorId] : null;
      const rcId = reg?.find((v) => v.vehicleNumber === vehicleNumber)?.roadCaptainId;
      const rc = rcId ? roadCaptains.find((r) => r.id === rcId) : undefined;
      if (rc && !takenElsewhere("captains", dayNumber, index, k, vehicleNumber).has(rc.id)) {
        patch.roadCaptainId = rc.id;
        patch.roadCaptainName = rc.name;
      }
    }
    saveVehicleSlot(dayNumber, index, k, patch);
  }

  // Roles present on this itinerary's guide slots — drives the filter above the table.
  const roleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    if (!sections.guide) return [];
    for (const r of rows) for (const g of r.guide) if (g.roleName) seen.set(normName(g.roleName), g.roleName);
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [rows, sections.guide]);

  const visibleRows = useMemo(
    () =>
      roleFilter === ALL_ROLES || !sections.guide
        ? rows
        : rows.filter((r) => r.guide.some((g) => normName(g.roleName) === normName(roleFilter))),
    [rows, roleFilter, sections.guide],
  );

  const hasAnyTrackableItems = rows.some(
    (r) =>
      (sections.stay && r.accommodation.length) ||
      (sections.transport && r.transport.length) ||
      (sections.flight && r.airline.length) ||
      (sections.guide && r.guide.some((g) => !g.isPorter)),
  );
  // Porter lines are not shown and have no status to work, so their (still existing) status rows are not counted.
  const porterStatusIds = new Set<string>();
  for (const r of rows) {
    r.guide.forEach((g, i) => {
      if (!g.isPorter) return;
      const id = suppliersByTypeDay.get(`guide:${r.dayNumber}`)?.[i]?.id;
      if (id) porterStatusIds.add(id);
    });
  }
  // Only count the supplier-status rows belonging to the sections this user can see.
  const shownSuppliers = suppliers.filter(
    (s) =>
      !porterStatusIds.has(s.id) &&
      ((s.supplierType === "hotel" && sections.stay) ||
      (s.supplierType === "transport" && sections.transport) ||
      (s.supplierType === "flight" && sections.flight) ||
      (s.supplierType === "guide" && sections.guide)),
  );
  const confirmedCount = shownSuppliers.filter((s) => s.status === "confirmed").length;
  const visibleColumnCount =
    2 +
    (sections.stay ? 5 : 0) +
    (sections.transport ? 6 : 0) +
    (sections.flight ? 9 : 0) +
    (sections.guide ? 3 : 0) +
    (sections.permit ? 2 : 0) +
    (sections.activities ? 2 : 0);
  const tableMinWidth = (Object.keys(SECTION_MIN_WIDTH) as Array<"day" | SectionKey>).reduce(
    (sum, k) => sum + (k === "day" || sections[k as SectionKey] ? SECTION_MIN_WIDTH[k] : 0),
    0,
  );

  const tableShown = ready && rows.length > 0;
  useEffect(() => {
    if (!tableShown || !linkedSection) return;
    // Once per arrival — never re-fire when the tasks / suppliers refetch.
    const arrivalKey = `${linkedSection}:${linkedTaskId ?? ""}`;
    if (flashedForRef.current === arrivalKey) return;

    let stopTimer: number | undefined;
    const startTimer = window.setTimeout(() => {
      // The band may not be on screen for a restricted user (e.g. Hotel staff opening a Transport task) — then there is nothing to flash.
      const el = document.querySelector<HTMLElement>(`[data-task-section="${linkedSection}"]`);
      if (!el) return;
      flashedForRef.current = arrivalKey;
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      setFlashSection(linkedSection);
      stopTimer = window.setTimeout(() => setFlashSection(null), 6200);
    }, 350);
    return () => {
      window.clearTimeout(startTimer);
      if (stopTimer) window.clearTimeout(stopTimer);
    };
  }, [tableShown, linkedSection, linkedTaskId]);

  if (!ready) {
    return <div className="py-10 text-center text-sm text-slate-400">Loading…</div>;
  }

  if (rows.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-400">No days found on this itinerary.</div>
    );
  }

  // The guide lines of a day that are shown — porters are left out. `i` is the line's ORIGINAL position in the day's
  // guide list (its status row, guide pick and slot key all use it), so hiding a porter never moves the others.
  const shownGuides = (row: DayRow) =>
    eachInOrder(row.guide, (item, i) => ({ item, i })).filter((g) => !g.item.isPorter);

  // `indexes` = only these line positions get a cell (guide lines: everything but the porters). Positions never shift,
  // because the status rows are paired with the itinerary's lines by position.
  function renderStatusCells(type: SupplierType, dayNumber: number, count: number, aligned = false, indexes?: number[]) {
    const slots = indexes ?? Array.from({ length: count }, (_, i) => i);
    return (
      <div className="flex flex-col gap-2">
        {slots.length === 0 ? (
          <span className="text-slate-300">—</span>
        ) : (
          slots.map((i) => {
            const cell = (
              <StatusCell
                key={i}
                supplier={supplierFor(type, dayNumber, i)}
                onChange={(id, status) => {
                  if (!canEditStatusFor(type)) return;
                  updateMutation.mutate({ id, status });
                }}
                disabled={updateMutation.isPending}
                canEdit={canEditStatusFor(type)}
                locked={isLocked}
              />
            );
            return aligned ? <div key={i} className={SLOT}>{cell}</div> : cell;
          })
        )}
      </div>
    );
  }

  // Accommodation header cells — rendered either in their original spot (full
  // table) or as the LAST columns (department view). See `stayLast`.
  const stayBannerTh = (
    <th colSpan={5} data-task-section="stay" className={`sec-stay px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.stay.banner}`}>
      <BannerContent label="Stay" action={bandActions("stay", hideStayVendorEmail ? undefined : "stay")} />
    </th>
  );
  const stayHeadThs = (
    <>
      <th className={thc("stay", true)}>Accommodation</th>
      <th className={thc("stay")}>No. of Rooms</th>
      <th className={thc("stay")}>Room Category</th>
      <th className={thc("stay")}>Meals &amp; Extras</th>
      <th className={thc("stay")}>Accommodation Status</th>
    </>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <CalendarClock className="w-3.5 h-3.5" />
          {rows.length} day{rows.length !== 1 ? "s" : ""}
          {shownSuppliers.length > 0 && <span>· {confirmedCount}/{shownSuppliers.length} confirmed</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {roleOptions.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs text-slate-500">Filter by guide role</span>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger size="sm" className="h-7 min-w-[140px] px-2 text-xs">
                  <SelectValue placeholder="All roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_ROLES} className="text-xs">All roles</SelectItem>
                  {roleOptions.map((r) => (
                    <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {hasAnyTrackableItems && !readOnly && !salesView && access.mode !== "none" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              disabled={seedMutation.isPending || isLocked}
              title={isLocked ? "Booking is confirmed and locked" : undefined}
              onClick={() => seedMutation.mutate(false)}
            >
              <RefreshCw className={`w-3 h-3 ${seedMutation.isPending ? "animate-spin" : ""}`} />
              {suppliers.length === 0 ? "Sync statuses from itinerary" : "Re-sync"}
            </Button>
          )}

          {toolbarExtra}
        </div>
      </div>

      {linkedTaskId && !readOnly && (
        <SectionTaskCallout bookingId={bookingId} bookingNumber={booking?.bookingNumber ?? null} taskId={linkedTaskId} />
      )}
      {!linkedTaskId && !readOnly &&
        incomingTaskIds.map((id) => (
          <SectionTaskCallout key={id} bookingId={bookingId} bookingNumber={booking?.bookingNumber ?? null} taskId={id} />
        ))}

      <style>{SECTION_FLASH_CSS}</style>
      <DualScrollbar>
        <table ref={tableRef} className={`w-full border-collapse${flashSection ? ` flash-${flashSection}` : ""}`} style={{ minWidth: tableMinWidth }}>
          <thead>
            <tr>
              <th className={`sticky left-0 z-[6] px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest ${THEME.day.banner}`} style={STICKY_DATE_STYLE}>Day</th>
              <th className={`sticky z-[6] px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest ${STICKY_PROGRAM_EDGE} ${THEME.day.banner}`} style={{ left: STICKY_DATE_WIDTH }} />
              {sections.stay && !stayAtEnd && stayBannerTh}
              {sections.transport && (
                <th colSpan={6} data-task-section="transport" className={`sec-transport px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.transport.banner}`}>
                  <BannerContent label="Transport" action={bandActions("transport", "transport")} />
                </th>
              )}
              {sections.flight && (
                <th colSpan={9} data-task-section="flight" className={`sec-flight px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.flight.banner}`}>
                  <BannerContent label="Flight" action={bandActions("flight", "flight")} />
                </th>
              )}
              {sections.guide && (
                <th colSpan={3} data-task-section="guide" className={`sec-guide px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.guide.banner}`}>
                  <BannerContent label="Guide" action={emailGuideFor()} />
                </th>
              )}
              {sections.permit && (
                <th colSpan={2} data-task-section="permit" className={`sec-permit px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.permit.banner}`}>
                  <BannerContent label="Permit" action={assignFor("permit")} />
                </th>
              )}
              {sections.activities && (
                <>
                <th data-task-section="activities" className={`sec-activities px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.activities.banner}`}>
                  <BannerContent label="Activities" />
                </th>
                <th data-task-section="suppliers" className={`sec-suppliers px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.suppliers.banner}`}>
                  <BannerContent label="Suppliers" action={emailFor("suppliers")} />
                </th>
                </>
              )}
              {sections.stay && stayAtEnd && stayBannerTh}
            </tr>
            <tr>
              <th className={`${thc("day")} sticky left-0 z-[6]`} style={STICKY_DATE_STYLE}>Date</th>
              <th className={`${thc("day")} ${STICKY_PROGRAM_EDGE} sticky z-[6]`} style={{ left: STICKY_DATE_WIDTH }}>Program / Activity of the Day</th>
              {sections.stay && !stayAtEnd && stayHeadThs}
              {sections.transport && (
                <>
              <th className={thc("transport", true)}>Transport</th>
              <th className={thc("transport")}>Vehicle Booked</th>
              <th className={thc("transport")}>Vehicle Number</th>
              <th className={thc("transport")}>Road Captain</th>
              <th className={thc("transport")}>Tour Officer</th>
              <th className={thc("transport")}>Transport Status</th>
                </>
              )}
              {sections.flight && (
                <>
              <th className={thc("flight", true)}>Ticket</th>
              <th className={thc("flight")}>Sector</th>
              <th className={thc("flight")}>PNR</th>
              <th className={thc("flight")}>Flight Date</th>
              <th className={thc("flight")}>TTL Date</th>
              <th className={thc("flight")}>Booking Status</th>
              <th className={thc("flight")}>Flight Number</th>
              <th className={thc("flight")}>
                Departure
                <span className="block text-[9px] font-medium normal-case tracking-normal text-amber-700/70">Flight no. · Time</span>
              </th>
              <th className={thc("flight")}>
                Arrival
                <span className="block text-[9px] font-medium normal-case tracking-normal text-amber-700/70">Flight no. · Time</span>
              </th>
                </>
              )}
              {sections.guide && (
                <>
              <th className={thc("guide", true)}>Guide Role</th>
              <th className={thc("guide")}>Guide</th>
              <th className={thc("guide")}>Guide Status</th>
                </>
              )}
              {sections.permit && (
                <>
              <th className={thc("permit", true)}>Permit</th>
              <th className={thc("permit")}>Permit Upload</th>
                </>
              )}
              {sections.activities && (
                <>
              <th className={thc("activities", true)}>Activities</th>
              <th className={thc("suppliers", true)}>Activity Suppliers</th>
                </>
              )}
              {sections.stay && stayAtEnd && stayHeadThs}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, idx) => {
              const date = dateForDay(row.dayNumber);
              const odd = idx % 2 === 1;
              // Accommodation cells — rendered either in their original spot (full
              // table) or as the LAST columns (department view). See `stayLast`.
              const stayCells = (
                <>
                  <td className={tdc("stay", odd, "min-w-[160px]", true)}><ItemCell items={inDisplayOrder(row.accommodation)} heldRooms={blockHeldRooms} /></td>
                  <td className={tdc("stay", odd, "min-w-[120px]")}><StayRoomCell items={inDisplayOrder(row.accommodation)} field="rooms" paxDetails={paxDetails ?? []} dayLabel={`Day ${row.dayNumber}`} bookingId={bookingId} readOnly={readOnly} /></td>
                  <td className={tdc("stay", odd, "min-w-[120px]")}><StayRoomCell items={inDisplayOrder(row.accommodation)} field="category" /></td>
                  <td className={tdc("stay", odd, "min-w-[160px]")}><StayMealsCell items={inDisplayOrder(row.accommodation)} /></td>
                  <td className={tdc("stay", odd)}>{renderStatusCells("hotel" as SupplierType, row.dayNumber, row.accommodation.length, false, displayIdx(row.accommodation))}</td>
                </>
              );
              const paxFlights = sections.flight ? paxFlightsForDay(row.dayNumber) : [];
              // Lines with entered flight details are taller; every flight column uses the same height so lines stay level.
              const flightSlot = row.airline.some((a) => a.flightDate || a.flightArrivalDate || a.flightTime)
                ? "flex min-h-[52px] items-center"
                : SLOT;
              // "View more" modals of International / Mountain transport lines: vehicles, flight number / date / time of
              // the pax flying on THIS day (matched on the pax's flight date). Opened from the Vehicle Number cell.
              const detailItems = sections.transport
                ? row.transport
                    .map((item, i) => ({ item, i }))
                    .filter(({ item, i }) => isFlightTransport(item) && expandedTransport.has(`${row.dayNumber}:${i}`))
                : [];
              return (
                <Fragment key={row.dayNumber}>
                <tr>
                  <td
                    className={tdc("day", odd, "font-medium text-slate-700 whitespace-nowrap sticky left-0 z-[5]")}
                    style={{ ...STICKY_DATE_STYLE, backgroundColor: odd ? "#f4f7fa" : "#f8fafc" }}
                  >
                    {date ? format(date, "d MMMM yyyy") : `Day ${row.dayNumber}`}
                  </td>
                  <td
                    className={tdc("day", odd, `min-w-[220px] text-slate-600 sticky z-[5] ${STICKY_PROGRAM_EDGE}`)}
                    style={{ left: STICKY_DATE_WIDTH, backgroundColor: odd ? "#f4f7fa" : "#f8fafc" }}
                  >
                    <div>{row.title}</div>
                    {row.programActivities.length > 0 && (
                      <div className="mt-1 text-[11px] leading-snug text-slate-500">
                        <span className="font-semibold text-slate-600">Activities:</span> {row.programActivities.join("; ")}
                      </div>
                    )}
                    {row.programSuppliers.length > 0 && (
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        <span className="font-semibold text-slate-600">Activity suppliers:</span> {row.programSuppliers.join("; ")}
                      </div>
                    )}
                  </td>

                  {sections.stay && !stayAtEnd && stayCells}

                  {sections.transport && (
                    <>
                  {/* Transport: Transport · Vehicle Booked · Vehicle Number · Road Captain · Tour Officer · Status.
                      One aligned line per booked vehicle (a selection with quantity 2 has two). */}
                  {(() => {
                    // International / Mountain transport: Vehicle Number · Road Captain stay behind "View more", which
                    // opens a modal — so in the table the line is always a single line (just the button + the Status).
                    const collapsedFor = (it: RowItem, _i: number) => isFlightTransport(it);
                    const slots = eachInOrder(row.transport, (item, i) =>
                      Array.from({ length: collapsedFor(item, i) ? 1 : slotCountFor(row.dayNumber, item, i) }, (_, k) => ({ item, i, k })),
                    ).flat();
                    const empty = <span className="text-slate-300">—</span>;
                    const viewMoreBtn = (i: number) => (
                      <button
                        type="button"
                        onClick={() => toggleTransportDetails(`${row.dayNumber}:${i}`)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-50"
                      >
                        View more
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    );
                    return (
                      <>
                        <td className={tdc("transport", odd, "min-w-[150px]", true)}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => {
                                const tRow = k === 0 ? supplierFor("transport" as SupplierType, row.dayNumber, i) : undefined;
                                const override =
                                  tRow?.pickupTime && (!tRow.pickupTimeServiceId || tRow.pickupTimeServiceId === (item.pickupServiceId ?? null))
                                    ? tRow.pickupTime
                                    : "";
                                const serviceDefault = k === 0 && item.pickupServiceId ? pickupTimeByService[item.pickupServiceId] ?? "" : "";
                                const pickupTime = k === 0 ? override || (item.pickupServiceId ? pickupTimeByService[item.pickupServiceId] ?? "" : "") : "";
                                return (
                                  <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={`${SLOT} font-medium text-slate-700`}>
                                    {k === 0 ? (
                                      <div>
                                        <div>{item.name || "—"}</div>
                                        {tRow && canEditPickupTime ? (
                                          (() => {
                                            const hasDraft = Object.prototype.hasOwnProperty.call(pickupDrafts, tRow.id);
                                            const draft = hasDraft ? pickupDrafts[tRow.id] : undefined;
                                            // What the picker shows: the pending pick, the service's own time (pending reset) or what is saved.
                                            const shown = draft === null ? serviceDefault : draft ?? pickupTime;
                                            const dirty = hasDraft && (draft === null || draft !== pickupTime);
                                            const busy = pickupMutation.isPending;
                                            return (
                                              <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-normal leading-tight text-slate-500">
                                                Pickup time:
                                                <Pickup24Field value={shown} disabled={busy} onChange={(v) => setPickupDraft(tRow.id, v)} />
                                                {dirty && (
                                                  <>
                                                    <button
                                                      type="button"
                                                      disabled={busy || !shown}
                                                      onClick={() =>
                                                        savePickupTime({
                                                          row,
                                                          item,
                                                          index: i,
                                                          supplierId: tRow.id,
                                                          previous: pickupTime,
                                                          next: draft === null ? null : (draft as string),
                                                          serviceDefault,
                                                        })
                                                      }
                                                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-1.5 text-[10px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                                                    >
                                                      {busy && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                                                      Save
                                                    </button>
                                                    <button
                                                      type="button"
                                                      disabled={busy}
                                                      onClick={() => clearPickupDraft(tRow.id)}
                                                      className="rounded border border-slate-200 bg-white px-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                                    >
                                                      Cancel
                                                    </button>
                                                  </>
                                                )}
                                                {override && !dirty && (
                                                  <button
                                                    type="button"
                                                    title={serviceDefault ? `Reset to the service's pickup time (${serviceDefault})` : "Remove the amended pickup time"}
                                                    disabled={busy}
                                                    onClick={() => setPickupDraft(tRow.id, null)}
                                                    className="rounded border border-slate-200 bg-white px-1 text-[10px] font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                                                  >
                                                    Reset
                                                  </button>
                                                )}
                                              </div>
                                            );
                                          })()
                                        ) : (
                                          pickupTime && (
                                            <div className="text-[10.5px] font-normal leading-tight text-slate-500">
                                              Pickup time: <span className="font-semibold tabular-nums text-slate-700">{pickupTime}</span>
                                            </div>
                                          )
                                        )}
                                      </div>
                                    ) : (
                                      ""
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className={tdc("transport", odd, "min-w-[140px]")}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => {
                                const bookedName = bookedTypeFor(row.dayNumber, i, k, item).name;
                                return (
                                  <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={`${SLOT} font-medium text-slate-700`}>
                                    {bookedName ? (
                                      <>
                                        {bookedName}
                                        {slotCountFor(row.dayNumber, item, i) > 1 && !collapsedFor(item, i) && (
                                          <span className="ml-1 text-sky-700">({k + 1} of {slotCountFor(row.dayNumber, item, i)})</span>
                                        )}
                                      </>
                                    ) : (
                                      "—"
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className={tdc("transport", odd, "min-w-[260px]")}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => {
                                const a = assignmentFor(row.dayNumber, i, k);
                                const vo = vehicleOptionsFor(row.dayNumber, i, k, item);
                                if (collapsedFor(item, i)) {
                                  return (
                                    <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT}>
                                      {k === 0 ? viewMoreBtn(i) : null}
                                    </div>
                                  );
                                }
                                // Expanded International / Mountain line: the vehicle is edited in the View more panel below.
                                if (isFlightTransport(item)) {
                                  return (
                                    <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={`${SLOT} font-medium text-slate-700`}>
                                      {a.vehicleNumber || <span className="text-slate-300">—</span>}
                                    </div>
                                  );
                                }
                                const cellVo = vehicleCellOptionsFor(row.dayNumber, i, k, item);
                                return (
                                  <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={`${SLOT} gap-1.5`}>
                                    <div className="min-w-0 flex-1">
                                      <PickerCell
                                        valueLabel={a.vehicleNumber || a.vendorName || ""}
                                        selectedId={a.vehicleNumber || (a.vendorId ? `${VENDOR_OPTION_PREFIX}${a.vendorId}` : null)}
                                        options={cellVo.options}
                                        placeholder="Select vehicle / vendor"
                                        searchPlaceholder="Search vehicle number or vendor…"
                                        notice={cellVo.notice}
                                        emptyText={cellVo.emptyText}
                                        onSelect={(id) => handlePickVehicleOrVendor(row.dayNumber, i, k, item, id)}
                                        onClear={() =>
                                          a.vehicleNumber
                                            ? saveVehicleSlot(row.dayNumber, i, k, { vehicleNumber: "", roadCaptainId: null, roadCaptainName: null })
                                            : saveVehicleSlot(row.dayNumber, i, k, { vendorId: null, vendorName: null, serviceId: null, serviceName: null, roadCaptainId: null, roadCaptainName: null, ...routeVehicleTypeReset(row.dayNumber, i) })
                                        }
                                        loading={vehiclesLoading}
                                        disabled={isLocked || transportViewOnly}
                                        allowCustom
                                        loadingText="Loading vehicles…"
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className={tdc("transport", odd, "min-w-[180px]")}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => {
                                if (collapsedFor(item, i)) return <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT} />;
                                const a = assignmentFor(row.dayNumber, i, k);
                                const co = captainOptionsFor(row.dayNumber, i, k);
                                const rcLabel = captainLabelFor(a);
                                // Expanded International / Mountain line: the road captain is edited in the View more panel below.
                                if (isFlightTransport(item)) {
                                  return (
                                    <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={`${SLOT} font-medium text-slate-700`}>
                                      {rcLabel || <span className="text-slate-300">—</span>}
                                    </div>
                                  );
                                }
                                // A vendor is picked: the road captain is TYPED in, not chosen from the inventory list.
                                if (a.vendorId) {
                                  return (
                                    <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT}>
                                      <TypedCaptainInput
                                        value={a.roadCaptainName || (a.roadCaptainId ? roadCaptains.find((r) => r.id === a.roadCaptainId)?.name ?? "" : "")}
                                        onCommit={(name) => saveTypedCaptain(row.dayNumber, i, k, name)}
                                        disabled={isLocked || transportViewOnly}
                                      />
                                    </div>
                                  );
                                }
                                return (
                                  <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT}>
                                    <PickerCell
                                      valueLabel={rcLabel}
                                      selectedId={a.roadCaptainId}
                                      options={co.options}
                                      placeholder="Select captain"
                                      searchPlaceholder="Search road captains…"
                                      emptyText={co.emptyText}
                                      onSelect={(id) => {
                                        const rc = roadCaptains.find((r) => r.id === id);
                                        if (!rc) return;
                                        saveVehicleSlot(row.dayNumber, i, k, { roadCaptainId: rc.id, roadCaptainName: rc.name });
                                      }}
                                      onClear={() =>
                                        saveVehicleSlot(row.dayNumber, i, k, { roadCaptainId: null, roadCaptainName: null })
                                      }
                                      loading={roadCaptainsLoading}
                                      disabled={isLocked || transportViewOnly}
                                      loadingText="Loading captains…"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className={tdc("transport", odd, "min-w-[180px]")}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => {
                                // International / Mountain lines: the tour officer is edited per pax in the View more modal.
                                if (collapsedFor(item, i)) return <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT} />;
                                const a = assignmentFor(row.dayNumber, i, k);
                                const to = tourOfficerOptions();
                                const toLabel =
                                  a.tourOfficerName ||
                                  (a.tourOfficerId ? tourOfficers.find((t) => t.id === a.tourOfficerId)?.name ?? "" : "");
                                return (
                                  <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT}>
                                    <PickerCell
                                      valueLabel={toLabel}
                                      selectedId={a.tourOfficerId ?? null}
                                      options={to.options}
                                      placeholder="Select tour officer"
                                      searchPlaceholder="Search tour officers…"
                                      emptyText={to.emptyText}
                                      onSelect={(id) => {
                                        const t = tourOfficers.find((x) => x.id === id);
                                        if (!t) return;
                                        saveVehicleSlot(row.dayNumber, i, k, { tourOfficerId: t.id, tourOfficerName: t.name });
                                      }}
                                      onClear={() => saveVehicleSlot(row.dayNumber, i, k, { tourOfficerId: null, tourOfficerName: null })}
                                      loading={tourOfficersLoading}
                                      disabled={isLocked || transportViewOnly}
                                      loadingText="Loading tour officers…"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className={tdc("transport", odd)}>
                          {slots.length === 0 ? empty : (
                            <div className="flex flex-col gap-2">
                              {slots.map(({ item, i, k }, n) => (
                                <div key={n} data-tslot={`${row.dayNumber}-${n}`} className={SLOT}>
                                  {k === 0 ? (
                                    <StatusCell
                                      supplier={supplierFor("transport" as SupplierType, row.dayNumber, i)}
                                      confirmBlockedReason={transportConfirmBlock(row.dayNumber, i, slotCountFor(row.dayNumber, item, i))}
                                      onChange={(id, status) => {
                                        if (!canEditStatusFor("transport" as SupplierType)) return;
                                        if (status === "confirmed") {
                                          const why = transportConfirmBlock(row.dayNumber, i, slotCountFor(row.dayNumber, item, i));
                                          if (why) {
                                            toast({ title: "Vehicle number or vendor needed", description: why, variant: "destructive" });
                                            return;
                                          }
                                        }
                                        updateMutation.mutate({ id, status });
                                      }}
                                      disabled={updateMutation.isPending}
                                      canEdit={canEditStatusFor("transport" as SupplierType)}
                                      locked={isLocked}
                                    />
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </>
                    );
                  })()}
                    </>
                  )}

                  {sections.flight && (
                    <>
                  {/* Flight: Ticket · Sector · PNR · Flight Date · TTL Date · Booking Status · Flight Number · Departure · Arrival (Arrival / Departure are Sales-only) */}
                  <td className={tdc("flight", odd, "min-w-[190px]", true)}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (_, i) => {
                          const lineKey = `${row.dayNumber}:${i}`;
                          const line = flightLine(row.dayNumber, i);
                          return (
                            <div key={i} className={flightSlot}>
                              <TicketCell
                                line={line}
                                title={[row.airline[i]?.sector, line?.flightNumber ?? row.airline[i]?.flightNumber].filter(Boolean).join(" · ") || `Day ${row.dayNumber}`}
                                canUpload={canWorkFlights}
                                uploading={ticketUpload.isPending && ticketUpload.variables?.lineKey === lineKey}
                                removingId={ticketRemove.isPending && ticketRemove.variables?.lineKey === lineKey ? ticketRemove.variables.fileId : null}
                                onUpload={(files) => ticketUpload.mutate({ lineKey, files })}
                                onRemove={(file) => ticketRemove.mutate({ lineKey, fileId: file.id })}
                                onDownload={(file) => downloadTicket(lineKey, file)}
                                fetchBlob={(file) => bookingTicketingApi.fetchTicketBlob(bookingId, lineKey, file.id)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[150px]")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (a, i) => (
                          <div key={i} className={flightSlot}>
                            <div className="leading-tight">
                              <div className="font-medium text-slate-700">{a.sector || "—"}</div>
                              {a.name && <div className="text-[11px] text-slate-400">{a.name}</div>}
                              <FlightPaxViewMore item={a} paxDetails={paxDetails ?? []} dayLabel={`Day ${row.dayNumber}`} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[150px]")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (_, i) => (
                          <div key={i} className={flightSlot}>
                            <PnrCell
                              saved={flightLine(row.dayNumber, i)?.pnr ?? supplierFor("flight" as SupplierType, row.dayNumber, i)?.confirmationNumber ?? ""}
                              canEdit={canWorkFlights}
                              saving={ticketingSave.isPending}
                              onSave={(pnr) => savePnr(row.dayNumber, i, pnr)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "whitespace-nowrap")}>
                    {row.airline.length === 0 ? (
                      paxFlights.length > 0 && date ? (
                        <span className="font-medium text-slate-700">{format(date, "d MMM yyyy")}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (a, i) => (
                          <div key={i} className={`${flightSlot} font-medium text-slate-700`}>
                            {flightDay(a.flightDate) || (date ? format(date, "d MMM yyyy") : `Day ${row.dayNumber}`)}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[150px]")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (_, i) => (
                          <div key={i} className={flightSlot}>
                            <TtlDateCell
                              saved={
                                flightLine(row.dayNumber, i)?.ticketingTimeLimit
                                  ? nptDay(flightLine(row.dayNumber, i)!.ticketingTimeLimit!)
                                  : (supplierFor("flight" as SupplierType, row.dayNumber, i)?.ttlDate ?? "").slice(0, 10)
                              }
                              time={flightLine(row.dayNumber, i)?.ticketingTimeLimit ? nptTime(flightLine(row.dayNumber, i)!.ticketingTimeLimit!) : null}
                              canEdit={canWorkFlights}
                              onSave={(ttlDate) => saveTtlDate(row.dayNumber, i, ttlDate)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[150px]")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (_, i) => (
                          <div key={i} className={flightSlot}>
                            <FlightStatusCell
                              status={flightStatusOf(row.dayNumber, i)}
                              canEdit={canWorkFlights}
                              disabled={flightStatusMutation.isPending}
                              onChange={(status) =>
                                flightStatusMutation.mutate({ lineKey: `TICKETING:${row.dayNumber}:${i}`, status })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[110px] whitespace-nowrap")}>
                    {row.airline.length === 0 ? (
                      paxFlights.some((f) => f.flightNumber) ? (
                        <div className="flex flex-col gap-1 font-mono font-semibold text-slate-700">
                          {uniqStrings(paxFlights.map((f) => f.flightNumber)).map((n) => (
                            <div key={n}>{n}</div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (a, i) => {
                          const flightNo = (a.flightNumber || flightLine(row.dayNumber, i)?.flightNumber || "").trim();
                          return (
                            <div key={i} className={`${flightSlot} font-medium text-slate-700`}>
                              {flightNo || <span className="text-slate-300">—</span>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[200px]")}>
                    {row.airline.length === 0 ? (
                      paxFlights.some((f) => f.kind === "departure") ? null : <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (a, i) => (
                          <div key={i} className={flightSlot}>
                            <div className="flex flex-col gap-0.5">
                            {[flightDay(a.flightDate), a.flightTime].filter(Boolean).join(" · ") && (
                              <div className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                                {[flightDay(a.flightDate), a.flightTime].filter(Boolean).join(" · ")}
                              </div>
                            )}
                            {(canEditSalesFlightInfo || ![flightDay(a.flightDate), a.flightTime].filter(Boolean).join(" · ") || flightLine(row.dayNumber, i)?.departureFlightNumber || flightLine(row.dayNumber, i)?.departureTime) && (
                            <SalesFlightInfoCell
                              savedFlightNumber={flightLine(row.dayNumber, i)?.departureFlightNumber ?? ""}
                              savedTime={flightLine(row.dayNumber, i)?.departureTime ?? ""}
                              canEdit={canEditSalesFlightInfo}
                              flightPlaceholder="Departure flight"
                              onSave={({ flightNumber, time }) =>
                                salesFlightInfoSave.mutateAsync({
                                  lineKey: `${row.dayNumber}:${i}`,
                                  payload: {
                                    ...(flightNumber !== undefined ? { departureFlightNumber: flightNumber } : {}),
                                    ...(time !== undefined ? { departureTime: time } : {}),
                                  },
                                })
                              }
                            />
                            )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {paxFlights.some((f) => f.kind === "departure") && (
                      <div className={row.airline.length ? "mt-2" : ""}>
                        <PaxFlightList flights={paxFlights} kind="departure" />
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[200px]")}>
                    {row.airline.length === 0 ? (
                      paxFlights.some((f) => f.kind === "arrival") ? null : <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.airline, (a, i) => (
                          <div key={i} className={flightSlot}>
                            <div className="flex flex-col gap-0.5">
                            {flightDay(a.flightArrivalDate) && (
                              <div className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                                {flightDay(a.flightArrivalDate)}
                              </div>
                            )}
                            {(canEditSalesFlightInfo || !flightDay(a.flightArrivalDate) || flightLine(row.dayNumber, i)?.arrivalFlightNumber || flightLine(row.dayNumber, i)?.arrivalTime) && (
                            <SalesFlightInfoCell
                              savedFlightNumber={flightLine(row.dayNumber, i)?.arrivalFlightNumber ?? ""}
                              savedTime={flightLine(row.dayNumber, i)?.arrivalTime ?? ""}
                              canEdit={canEditSalesFlightInfo}
                              flightPlaceholder="Arrival flight"
                              onSave={({ flightNumber, time }) =>
                                salesFlightInfoSave.mutateAsync({
                                  lineKey: `${row.dayNumber}:${i}`,
                                  payload: {
                                    ...(flightNumber !== undefined ? { arrivalFlightNumber: flightNumber } : {}),
                                    ...(time !== undefined ? { arrivalTime: time } : {}),
                                  },
                                })
                              }
                            />
                            )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {paxFlights.some((f) => f.kind === "arrival") && (
                      <div className={row.airline.length ? "mt-2" : ""}>
                        <PaxFlightList flights={paxFlights} kind="arrival" />
                      </div>
                    )}
                  </td>
                    </>
                  )}

                  {sections.guide && (
                    <>
                  {/* Guide: Guide Role · Guide · Guide Status */}
                  <td className={tdc("guide", odd, "min-w-[150px]", true)}>
                    {shownGuides(row).length === 0 && tourLeaderCount === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {shownGuides(row).map(({ item, i }) => (
                          <div key={i} className={SLOT}><GuideRoleCell item={item} /></div>
                        ))}
                        {Array.from({ length: tourLeaderCount }).map((_, t) => (
                          <div key={`tl-${t}`} className={SLOT}><TourLeaderRoleLabel slot={t} count={tourLeaderCount} /></div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("guide", odd, "min-w-[200px]")}>
                    {shownGuides(row).length === 0 && tourLeaderCount === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {shownGuides(row).map(({ item, i }) => {
                          const { name, staff } = assignedGuide(row.dayNumber, i, item.name);
                          const opts = guideOptionsFor(row.dayNumber, i, item);
                          return (
                            <div key={i} className={SLOT}>
                              <GuideCell
                                currentName={name}
                                currentStaff={staff}
                                options={opts.options}
                                notice={
                                  opts.fallback
                                    ? `No guide in the inventory is linked to “${item.roleName || item.name}” — showing all guides.`
                                    : undefined
                                }
                                emptyText={
                                  opts.allTaken
                                    ? "Every matching guide is already assigned on this date"
                                    : "No guides found in the inventory"
                                }
                                onSelect={(g) => handleSelectGuide(row.dayNumber, i, g)}
                                onClear={() => handleClearGuide(row.dayNumber, i, item.name)}
                                disabled={!canEditGuide}
                                loading={guidesLoading}
                              />
                            </div>
                          );
                        })}
                        {Array.from({ length: tourLeaderCount }).map((_, t) => (
                          <div key={`tl-${t}`} className={SLOT}>
                            <TourLeaderInput
                              bookingId={bookingId}
                              dayNumber={row.dayNumber}
                              slot={t}
                              savedName={tourLeaders.assignments[String(row.dayNumber)]?.[t] ?? ""}
                              canEdit={canEditTourLeader}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("guide", odd)}>{renderStatusCells("guide" as SupplierType, row.dayNumber, row.guide.length, true, shownGuides(row).map((g) => g.i))}</td>
                    </>
                  )}

                  {sections.permit && (
                    <>
                  <td className={tdc("permit", odd, "min-w-[140px]", true)}><ItemCell items={inDisplayOrder(row.permit)} /></td>
                  <td className={tdc("permit", odd, "min-w-[190px]")}>
                    {row.permit.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {eachInOrder(row.permit, (item, i) => {
                          const lineKey = `${row.dayNumber}:${i}`;
                          return (
                            <div key={i} className={SLOT}>
                              <PermitUploadCell
                                files={permitFilesOf(lineKey)}
                                title={[item.name, item.detail].filter(Boolean).join(" · ") || `Day ${row.dayNumber}`}
                                canUpload={canWorkPermits}
                                uploading={permitUpload.isPending && permitUpload.variables?.lineKey === lineKey}
                                removingId={permitRemove.isPending && permitRemove.variables?.lineKey === lineKey ? permitRemove.variables.fileId : null}
                                onUpload={(files) => permitUpload.mutate({ lineKey, files })}
                                onRemove={(file) => permitRemove.mutate({ lineKey, fileId: file.id })}
                                onDownload={(file) => downloadPermitFile(lineKey, file)}
                                fetchBlob={(file) => bookingPermitApi.fetchBlob(bookingId, lineKey, file.id)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                    </>
                  )}
                  {sections.activities && (
                    <>
                  <td className={tdc("activities", odd, "min-w-[150px]", true)}><ItemCell items={inDisplayOrder(row.activities)} /></td>
                  <td className={tdc("suppliers", odd, "min-w-[160px]", true)}><ItemCell items={inDisplayOrder(row.activitySuppliers)} /></td>
                    </>
                  )}
                  {sections.stay && stayAtEnd && stayCells}
                </tr>
                {detailItems.map(({ item, i }) => (
                  <Dialog
                    key={`${row.dayNumber}:${i}:flight`}
                    open
                    onOpenChange={(o) => {
                      if (!o) toggleTransportDetails(`${row.dayNumber}:${i}`);
                    }}
                  >
                    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
                      <DialogHeader>
                        <DialogTitle>
                          {item.name || "Transport"}
                          {item.serviceName ? ` · ${item.serviceName}` : ""}
                        </DialogTitle>
                        <DialogDescription>
                          Vehicle &amp; flight details
                          {dateForDay(row.dayNumber) ? ` · ${format(dateForDay(row.dayNumber)!, "d MMM yyyy")}` : ""}
                        </DialogDescription>
                      </DialogHeader>
                      <div className="min-w-0">
                        {/* One row per pax flight on this date (arrivals first, then departures), with that pax's details. */}
                        {(() => {
                          const count = slotCountFor(row.dayNumber, item, i);
                          const flights = paxFlightSlotsForDay(row.dayNumber);
                          const synced = !!supplierFor("transport" as SupplierType, row.dayNumber, i);
                          // Why the dropdowns are switched off (they are only ever off for one of these reasons).
                          const lockReason = readOnly
                            ? "This is a saved revision — it is view-only."
                            : isBookingLocked(booking)
                              ? "This booking is confirmed, so it is locked and vehicle details can’t be changed."
                              : salesView && !taskGrants("transport")
                                ? "Sales / Operation have view-only access here. Vehicle details are filled in by the Transport team (or an Admin)."
                                : !workSections.transport
                                  ? "You have view-only access to the Transport columns. Vehicle details are filled in by the Transport team (or an Admin)."
                                  : null;
                          const cannotEdit = !!lockReason || !synced;
                          const typeOptions: PickerOption[] = vehicleTypes.map((t) => ({ id: t.id, label: t.name }));
                          const dayDate = dateForDay(row.dayNumber);
                          return (
                            <>
                              {lockReason && (
                                <div className="mb-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                                  {lockReason}
                                </div>
                              )}
                              {!lockReason && !synced && (
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-700">
                                  <span>This transport line isn’t synced yet, so a vehicle can’t be saved.</span>
                                  <button
                                    type="button"
                                    onClick={() => seedMutation.mutate(false)}
                                    disabled={seedMutation.isPending}
                                    className="rounded-md border border-amber-300 bg-white px-2 py-0.5 font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                  >
                                    {seedMutation.isPending ? "Syncing…" : "Sync now"}
                                  </button>
                                </div>
                              )}
                              {flights.length > 0 ? (
                                <div className="mb-2 rounded-md border border-sky-100 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-800">
                                  {dayDate ? `${format(dayDate, "d MMM yyyy")} · ` : ""}
                                  {flights.length} pax flight{flights.length === 1 ? "" : "s"} on this date — one row per pax.
                                </div>
                              ) : (
                                <div className="mb-2 text-[11px] text-slate-400">
                                  {dayDate
                                    ? "No pax has an arrival or departure flight on this date."
                                    : "This day has no date yet, so pax flights can’t be matched."}
                                </div>
                              )}
                              <div className="mb-3 overflow-x-auto">
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                      <th className="py-1 pr-3">Vehicle</th>
                                      <th className="py-1 pr-3">Pax</th>
                                      <th className="py-1 pr-3">For flight</th>
                                      <th className="py-1 pr-3">Vehicle Booked</th>
                                      <th className="py-1 pr-3">Vehicle Number</th>
                                      <th className="py-1 pr-3">Road Captain</th>
                                      <th className="py-1">Tour Officer</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {Array.from({ length: count }, (_, k) => {
                                      const a = assignmentFor(row.dayNumber, i, k);
                                      const f = flights[k];
                                      const booked = bookedTypeFor(row.dayNumber, i, k, item);
                                      const co = captainOptionsFor(row.dayNumber, i, k);
                                      const to = tourOfficerOptions();
                                      const toLabel =
                                        a.tourOfficerName ||
                                        (a.tourOfficerId ? tourOfficers.find((t) => t.id === a.tourOfficerId)?.name ?? "" : "");
                                      const rcLabel = captainLabelFor(a);
                                      // The saved type is matched by id, or by name when only the name is known (older itinerary lines).
                                      const typeId =
                                        booked.id ?? (booked.name ? vehicleTypes.find((t) => looseKey(t.name) === looseKey(booked.name))?.id ?? null : null);
                                      const timeChanged = !!a.flightTime && !!f && a.flightTime !== f.flightTime;
                                      return (
                                        <tr key={k} className="border-t border-slate-100 align-middle">
                                          <td className="py-1.5 pr-3 whitespace-nowrap font-medium text-slate-600">
                                            {count > 1 ? `${k + 1} of ${count}` : "1"}
                                          </td>
                                          <td className="py-1.5 pr-3 min-w-[150px] align-top">
                                            {f ? (
                                              <>
                                                <div className="font-medium text-slate-700">
                                                  {f.paxLabel}
                                                  {f.paxName ? ` · ${f.paxName}` : ""}
                                                </div>
                                                <div className="text-[10px] leading-snug text-slate-500">
                                                  {[f.nationality, f.passportNo].filter(Boolean).join(" · ") || "No nationality / passport"}
                                                </div>
                                              </>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                          </td>
                                          <td className="py-1.5 pr-3 min-w-[150px] align-top">
                                            {f ? (
                                              <>
                                                <div className="flex items-center gap-1.5 font-medium text-slate-700">
                                                  <FlightKindBadge kind={f.kind} />
                                                  {f.flightNumber || "No flight no."}
                                                </div>
                                                <div className="text-[10px] leading-snug text-slate-500">
                                                  {format(new Date(f.flightDate + "T00:00:00"), "d MMM yyyy")} · {f.flightTime || "Time not set"}
                                                </div>
                                                {timeChanged && (
                                                  <div className="text-[10px] leading-snug text-amber-600">
                                                    Saved for the {a.flightTime} flight — please re-check.
                                                  </div>
                                                )}
                                              </>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                          </td>
                                          <td className="py-1.5 pr-3 min-w-[170px]">
                                            <PickerCell
                                              valueLabel={booked.name ?? ""}
                                              selectedId={typeId}
                                              options={typeOptions}
                                              placeholder="Select vehicle type"
                                              searchPlaceholder="Search vehicle types…"
                                              emptyText="No vehicle types found in the inventory"
                                              onSelect={(id) => {
                                                const t = vehicleTypes.find((x) => x.id === id);
                                                if (!t) return;
                                                saveVehicleSlot(row.dayNumber, i, k, { vehicleTypeId: t.id, vehicleTypeName: t.name });
                                              }}
                                              onClear={() => saveVehicleSlot(row.dayNumber, i, k, { vehicleTypeId: null, vehicleTypeName: null })}
                                              loading={vehicleTypesLoading}
                                              disabled={cannotEdit}
                                              loadingText="Loading vehicle types…"
                                            />
                                          </td>
                                          <td className="py-1.5 pr-3 min-w-[260px]">
                                            {renderVehicleVendorPicker(row.dayNumber, i, k, item, cannotEdit)}
                                          </td>
                                          <td className="py-1.5 pr-3 min-w-[180px]">
                                            {a.vendorId ? (
                                              // A vendor is picked: the road captain is TYPED in, not chosen from the inventory list.
                                              <TypedCaptainInput
                                                value={a.roadCaptainName || (a.roadCaptainId ? roadCaptains.find((r) => r.id === a.roadCaptainId)?.name ?? "" : "")}
                                                onCommit={(name) => saveTypedCaptain(row.dayNumber, i, k, name)}
                                                disabled={cannotEdit}
                                              />
                                            ) : (
                                              <PickerCell
                                                valueLabel={rcLabel}
                                                selectedId={a.roadCaptainId}
                                                options={co.options}
                                                placeholder="Select captain"
                                                searchPlaceholder="Search road captains…"
                                                emptyText={co.emptyText}
                                                onSelect={(id) => {
                                                  const rc = roadCaptains.find((r) => r.id === id);
                                                  if (!rc) return;
                                                  saveVehicleSlot(row.dayNumber, i, k, { roadCaptainId: rc.id, roadCaptainName: rc.name });
                                                }}
                                                onClear={() => saveVehicleSlot(row.dayNumber, i, k, { roadCaptainId: null, roadCaptainName: null })}
                                                loading={roadCaptainsLoading}
                                                disabled={cannotEdit}
                                                loadingText="Loading captains…"
                                              />
                                            )}
                                          </td>
                                          <td className="py-1.5 min-w-[180px]">
                                            <PickerCell
                                              valueLabel={toLabel}
                                              selectedId={a.tourOfficerId ?? null}
                                              options={to.options}
                                              placeholder="Select tour officer"
                                              searchPlaceholder="Search tour officers…"
                                              emptyText={to.emptyText}
                                              onSelect={(id) => {
                                                const t = tourOfficers.find((x) => x.id === id);
                                                if (!t) return;
                                                saveVehicleSlot(row.dayNumber, i, k, { tourOfficerId: t.id, tourOfficerName: t.name });
                                              }}
                                              onClear={() => saveVehicleSlot(row.dayNumber, i, k, { tourOfficerId: null, tourOfficerName: null })}
                                              loading={tourOfficersLoading}
                                              disabled={cannotEdit}
                                              loadingText="Loading tour officers…"
                                            />
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          );
                        })()}
                        <p className="mb-2 text-[11px] text-slate-500">Transport status is changed in the Status column of the table.</p>
                      </div>
                    </DialogContent>
                  </Dialog>
                ))}
                </Fragment>
              );
            })}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={visibleColumnCount} className="px-3 py-8 text-center text-xs text-slate-400">
                  No days have a guide with the role “{roleFilter}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </DualScrollbar>

      {tourLeaderCount > 0 && <TourLeaderDatalist bookingId={bookingId} guides={guides} />}

      {guidesError && (
        <div className="text-center text-xs text-rose-500 py-1">
          Couldn’t load guide/staff from the inventory, so the Guide dropdowns are empty. You may not have access to Inventory → Guide Staff.
        </div>
      )}

      {roadCaptainsError && (
        <div className="text-center text-xs text-rose-500 py-1">
          Couldn’t load road captains from the inventory, so the Road Captain dropdowns are empty. You may not have access to Inventory → Road Captains.
        </div>
      )}

      {(isLoading || guidesLoading || roadCaptainsLoading || vehiclesLoading) && (
        <div className="text-center text-xs text-slate-400 py-1">
          {isLoading
            ? "Loading statuses…"
            : guidesLoading
              ? "Loading guides…"
              : roadCaptainsLoading
                ? "Loading road captains…"
                : "Loading vehicles…"}
        </div>
      )}

      {/* After a pickup time is saved: the same "New task" window that opens after an amendment is saved. */}
      <Modal
        isOpen={!!pickupTask}
        onClose={(next) => {
          if (!next && !pickupTaskBusy) setPickupTask(null);
        }}
        size="lg"
        title="New task"
        description={`The pickup time of ${pickupTask?.label || "this booking"} is saved. Send the transport details to the teams who need to act on it.`}
      >
        {pickupTask && (
          <AmendTaskForm
            bookingId={bookingId}
            bookingLabel={pickupTask.label}
            groups={pickupTask.groups}
            defaultDetails={`${pickupTask.label ? `${pickupTask.label}: the` : "The"} transport pickup time was updated. Please review the details below and update your side.`}
            changesHeading="Pickup details"
            changesNote="sent with the task"
            descriptionHeading="TRANSPORT PICKUP DETAILS"
            onClose={() => setPickupTask(null)}
            onBusyChange={setPickupTaskBusy}
          />
        )}
      </Modal>
    </div>
  );
}