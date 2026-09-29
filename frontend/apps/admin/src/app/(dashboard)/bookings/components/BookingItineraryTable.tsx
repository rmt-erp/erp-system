"use client";

// ─────────────────────────────────────────────────────────────────────────────
// BookingItineraryTable
//
// Table view of the booking's itinerary for the booking DETAIL page — one row
// per day (Date / Program / Accommodation / Transport / Airline / Guide /
// Permit / Activities / Activity Suppliers), styled after the office's
// existing trip-sheet spreadsheet. Each of the four supplier-backed columns
// (Accommodation, Transport, Airline, Guide) gets its own status dropdown
// (Pending / Confirmed / Cancelled) — backed by the same booking-supplier-status
// API and cache key the "Supplier Booking Status" panel already uses elsewhere
// on this page (bookingApi.listSuppliers/updateSupplier, queryKey
// ['booking-suppliers', bookingId]), so both views always agree and a status
// changed here shows up there too, and vice versa.
//
// What's different from the previous version:
//
//  • Accommodation shows the hotel name + only the room type(s) actually
//    SELECTED for that stay (the itinerary's `_assignedRoomTypes` /
//    `_assignedRooms`) — not every room type the hotel offers.
//
//  • The status dropdowns are only editable by the booking's creator, a
//    Super Admin, or an Admin. Everyone else sees the same status as a
//    read-only badge.
//
//  • The flight columns are Airline · Sector · PNR · Flight Date · Flight
//    Status. Airline is the carrier, Sector is the route (with the flight
//    number underneath), Flight Date is the day's date, and PNR is typed in
//    right in the cell (saved as the flight's confirmation number, so it also
//    shows in the Supplier Booking Status panel; editable by the same people
//    who can change statuses).
//
//  • Columns are colour-coded by group (Day, Stay, Transport, Flight, Guide,
//    Permit, Activities, Suppliers) with a coloured group banner above the
//    column headings.
//
//  • Right after the flight columns there are three guide columns:
//      – Guide Role   the role chosen for that guide on the itinerary
//                     (Guide, Tour Leader, Porter, …) — read-only.
//      – Guide        a dropdown of the guide/staff members from the
//                     inventory (Inventory → Guide Staff, GET
//                     /inventory/guide-staff) who belong to that guide — linked
//                     to its Guide / Staff service, or holding its role. The
//                     choice is saved onto the guide's supplier-status row
//                     (its supplierName), so it also shows up in the
//                     Supplier Booking Status panel.
//      – Guide Status Pending / Confirmed / Cancelled (see above).
//    A guide already picked for a date is hidden from the other Guide
//    dropdowns on that same date, so one person can't be double-booked.
//    The "Filter by guide role" control above the table only shows the days
//    that have a guide slot of the chosen role.
//
// Permit / Activities / Activity Suppliers have no status field on the
// backend (BookingSupplierStatus only tracks hotel/transport/guide/flight),
// so those three columns are shown as plain read-only text — exactly the
// data already captured on the itinerary, just laid out as a column.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from "react";
import { addDays, format } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, CalendarClock, Filter, ChevronDown, Check, Search } from "lucide-react";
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
import { apiClient } from "@/lib/api/client";
import {
  bookingApi,
  type BookingSupplierStatus,
  type SupplierBookingStatusValue,
  type SupplierType,
} from "@/lib/api/bookingApi";

// ── Row item shape ──────────────────────────────────────────────────────────

interface RowItem {
  name: string;
  detail?: string;
  /** Key used to positionally pair this item with its seeded supplier-status row. */
  matchKey: string;
  /** Guide items only — the role picked for this guide on the itinerary. */
  roleId?: string | null;
  roleName?: string | null;
  /** Guide items only — the Guide / Staff service this guide was costed from, and every role id/name that service carries. */
  serviceId?: string | null;
  roleIds?: string[];
  roleNames?: string[];
  /** Airline items only — the route and flight number. */
  sector?: string | null;
  flightNumber?: string | null;
}

interface DayRow {
  dayNumber: number;
  title: string;
  date: Date | null;
  accommodation: RowItem[];
  transport: RowItem[];
  airline: RowItem[];
  guide: RowItem[];
  permit: RowItem[];
  activities: RowItem[];
  activitySuppliers: RowItem[];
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
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

const STATUS_CLASS: Record<SupplierBookingStatusValue, string> = {
  pending: "bg-amber-50 text-amber-600 border-amber-200",
  confirmed: "bg-emerald-50 text-emerald-600 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
};

// Roles that count as "admin" for editing statuses. Mirrors ADMIN_TIER_ROLE_KEYS
// in store/auth.store.ts (names are normalised so "Super Admin", "super_admin"
// and "SuperAdmin" all match).
const ADMIN_ROLE_KEYS = new Set(["superadmin", "superadministrator", "admin", "administrator"]);
const normalizeRoleName = (role: string) => (role ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const ALL_ROLES = "__all_roles__";
const SLOT = "flex min-h-8 items-center";
/** Comparison key for role / service names: "Trekking Guide", "trekking-guide" and "TREKKING  GUIDE" all match. */
const looseKey = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const uniqStrings = (vals: Array<string | null | undefined>): string[] =>
  Array.from(new Set(vals.filter((v): v is string => typeof v === "string" && v.trim() !== "")));
const normName = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * Room type(s) actually SELECTED for a hotel stay — same source the itinerary
 * and cost breakdown use (`_assignedRoomTypes` / `_assignedRooms`), never the
 * hotel's full list of room types. Falls back to the hotel's only room line
 * when nothing was ever assigned and there's just one to choose from; for
 * package stays with no rooms, shows the selected package name(s).
 */
function selectedRoomLabel(h: any): string | undefined {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;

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

/** Build the flattened per-day rows this table renders, from the raw itinerary days. */
function buildRows(days: any[]): DayRow[] {
  const sorted = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);

  return sorted.map((day) => {
    const custom = (day?.activities ?? [])
      .filter((a: any) => a.type === "custom")
      .map((a: any) => a.title)
      .filter(Boolean);

    return {
      dayNumber: day.dayNumber,
      title: [day.title || `Day ${day.dayNumber}`, ...custom].filter(Boolean).join(" — "),
      date: null, // resolved later once departure date is known
      accommodation: (day?.hotelSelections ?? []).map((h: any, i: number) => ({
        name: h.vendorName,
        detail: selectedRoomLabel(h),
        matchKey: `hotel:${day.dayNumber}:${i}`,
      })),
      transport: (day?.transportSelections ?? []).map((t: any, i: number) => ({
        name: t.vendorName,
        detail: t.vehicleTypeName ?? undefined,
        matchKey: `transport:${day.dayNumber}:${i}`,
      })),
      airline: (day?.airlineSelections ?? []).map((a: any, i: number) => ({
        name: a.vendorName,
        matchKey: `flight:${day.dayNumber}:${i}`,
        sector: a.sectorName ?? null,
        flightNumber: a.flightNumber ?? null,
      })),
      guide: (day?.guideSelections ?? []).map((g: any, i: number) => ({
        name: g.serviceName,
        detail: g.roleName ?? undefined,
        matchKey: `guide:${day.dayNumber}:${i}`,
        roleId: g.roleId ?? null,
        roleName: g.roleName ?? null,
        serviceId: g.serviceId ?? null,
        roleIds: uniqStrings([g.roleId, g._guideRole?.id, ...(g.guideStaffRates ?? []).map((r: any) => r?.roleId)]),
        roleNames: uniqStrings([g.roleName, g._guideRole?.name, ...(g.guideStaffRates ?? []).map((r: any) => r?.roleName)]),
      })),
      permit: (day?.permitSelections ?? []).map((p: any) => ({
        name: p.serviceName,
        detail: p.permitName ?? undefined,
        matchKey: "",
      })),
      activities: (day?.activitySelections ?? []).map((ac: any) => ({
        name: ac.activityName,
        detail: ac.productName ?? undefined,
        matchKey: "",
      })),
      activitySuppliers: (day?.activitySupplierSelections ?? []).map((s: any) => ({
        name: s.vendorName,
        detail: s.activityName ?? undefined,
        matchKey: "",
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

const TH_BASE = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap border-b";
const TD_BASE = "px-3 py-3 text-xs align-top border-b";

/** Column-heading cell classes; `first` puts a coloured divider on the group's left edge. */
const thc = (g: GroupKey, first = false) =>
  `${TH_BASE} ${THEME[g].th}${first ? ` border-l-2 ${THEME[g].edge}` : ""}`;

/** Body cell classes for a group (alternating tint per row); `extra` adds sizing/typography. */
const tdc = (g: GroupKey, odd: boolean, extra = "", first = false) =>
  `${TD_BASE} ${odd ? THEME[g].tdOdd : THEME[g].tdEven}${extra ? ` ${extra}` : ""}${
    first ? ` border-l-2 ${THEME[g].edge}` : ""
  }`;

/**
 * PNR cell — type it in, it saves on blur / Enter (Esc reverts). Stored as the
 * flight's confirmation number on its supplier-status row. Read-only text for
 * anyone who can't change statuses.
 */
function PnrCell({
  supplier,
  canEdit,
  onSave,
}: {
  supplier: BookingSupplierStatus | undefined;
  canEdit: boolean;
  onSave: (id: string, pnr: string) => void;
}) {
  const saved = supplier?.confirmationNumber ?? "";
  const [value, setValue] = useState(saved);
  useEffect(() => {
    setValue(saved);
  }, [saved]);

  if (!supplier) return <span className="text-[10px] text-slate-300 italic">Not synced</span>;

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
    if (next !== saved) onSave(supplier.id, next);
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
      maxLength={20}
      placeholder="Enter PNR"
      spellCheck={false}
      className="h-8 w-full min-w-[120px] max-w-[150px] rounded-md border border-amber-200 bg-white px-2 font-mono text-xs font-semibold uppercase tracking-widest text-slate-700 shadow-xs outline-none placeholder:font-sans placeholder:text-[11px] placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-200"
    />
  );
}

function StatusCell({
  supplier,
  onChange,
  disabled,
  canEdit,
}: {
  supplier: BookingSupplierStatus | undefined;
  onChange: (id: string, status: SupplierBookingStatusValue) => void;
  disabled: boolean;
  /** Only the booking's creator, a Super Admin or an Admin may change a status. */
  canEdit: boolean;
}) {
  if (!supplier) {
    return <span className="text-[10px] text-slate-300 italic">Not synced</span>;
  }

  if (!canEdit) {
    return (
      <span
        title="Only the booking creator, an Admin or a Super Admin can change this status"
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
        className={`h-7 px-2 text-[11px] font-semibold rounded-full border ${STATUS_CLASS[supplier.status]}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(STATUS_LABEL) as SupplierBookingStatusValue[]).map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {STATUS_LABEL[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ItemCell({ items }: { items: RowItem[] }) {
  if (items.length === 0) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={i} className="leading-tight">
          <div className="font-medium text-slate-700">{it.name}</div>
          {it.detail && <div className="text-[11px] text-slate-400">{it.detail}</div>}
        </div>
      ))}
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

interface BookingItineraryTableProps {
  bookingId: string;
  days: any[];
  departureDate: string | null;
  returnDate: string | null;
}

export function BookingItineraryTable({ bookingId, days, departureDate, returnDate }: BookingItineraryTableProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { user, hasHydrated, isSuperAdmin } = useAuth();
  const [roleFilter, setRoleFilter] = useState<string>(ALL_ROLES);

  const { data: suppliers = [], isLoading } = useQuery({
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

  // Every guide/staff member in the inventory.
  const {
    data: guides = [],
    isLoading: guidesLoading,
    isError: guidesError,
  } = useQuery({
    queryKey: ["booking-itinerary-guide-staff"],
    queryFn: fetchGuideStaff,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Status changes: booking creator, Super Admin or Admin only. Stays false
  // until the auth store has hydrated so it never flashes editable → read-only.
  const canEditStatus = useMemo(() => {
    if (!hasHydrated || !user) return false;
    if (isSuperAdmin) return true;
    if ((user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
    const createdBy = (booking as any)?.createdBy as string | null | undefined;
    return !!createdBy && createdBy === user.id;
  }, [hasHydrated, user, isSuperAdmin, booking]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["booking-suppliers", bookingId] });

  const seedMutation = useMutation({
    mutationFn: () => bookingApi.autoSeedSuppliers(bookingId),
    onSuccess: () => {
      toast({ title: "Statuses synced from itinerary" });
      invalidate();
    },
    onError: (e: any) =>
      toast({ title: "Could not sync statuses", description: e?.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupplierBookingStatusValue }) =>
      bookingApi.updateSupplier(bookingId, id, { status }),
    onSuccess: invalidate,
    onError: (e: any) =>
      toast({ title: "Could not update status", description: e?.message, variant: "destructive" }),
  });

  // Assigning a guide saves the chosen guide's name onto that slot's guide
  // supplier-status row. Updated optimistically so the other dropdowns on the
  // same date drop the guide immediately, and rolled back if the save fails.
  const assignGuideMutation = useMutation({
    mutationFn: ({ id, guideName }: { id: string; guideName: string }) =>
      bookingApi.updateSupplier(bookingId, id, { supplierName: guideName }),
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

  // PNR → the flight's confirmation number. Optimistic, rolled back on failure.
  const pnrMutation = useMutation({
    mutationFn: ({ id, pnr }: { id: string; pnr: string }) =>
      bookingApi.updateSupplier(bookingId, id, { confirmationNumber: pnr }),
    onMutate: async ({ id, pnr }) => {
      await qc.cancelQueries({ queryKey: ["booking-suppliers", bookingId] });
      const previous = qc.getQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId]);
      qc.setQueryData<BookingSupplierStatus[]>(["booking-suppliers", bookingId], (old) =>
        (old ?? []).map((s) => (s.id === id ? { ...s, confirmationNumber: pnr } : s)),
      );
      return { previous };
    },
    onError: (e: any, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(["booking-suppliers", bookingId], ctx.previous);
      toast({ title: "Could not save PNR", description: e?.message, variant: "destructive" });
    },
    onSettled: invalidate,
  });

  const rows = useMemo(() => buildRows(days), [days]);
  const suppliersByTypeDay = useMemo(() => groupSuppliersByTypeAndDay(suppliers), [suppliers]);

  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;
  const lastDayNumber = rows.length > 0 ? rows[rows.length - 1].dayNumber : null;

  function dateForDay(dayNumber: number): Date | null {
    if (!dep) return null;
    if (ret && dayNumber === lastDayNumber) return ret;
    return addDays(dep, dayNumber - 1);
  }

  /** Days that fall on the same calendar date share one key (falls back to the day number when there are no dates). */
  function dateKeyForDay(dayNumber: number): string {
    const d = dateForDay(dayNumber);
    return d ? format(d, "yyyy-MM-dd") : `day-${dayNumber}`;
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
    assignGuideMutation.mutate({ id: supplier.id, guideName: guide.name });
  }

  // Roles present on this itinerary's guide slots — drives the filter above the table.
  const roleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) for (const g of r.guide) if (g.roleName) seen.set(normName(g.roleName), g.roleName);
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const visibleRows = useMemo(
    () =>
      roleFilter === ALL_ROLES
        ? rows
        : rows.filter((r) => r.guide.some((g) => normName(g.roleName) === normName(roleFilter))),
    [rows, roleFilter],
  );

  const hasAnyTrackableItems = rows.some(
    (r) => r.accommodation.length || r.transport.length || r.airline.length || r.guide.length,
  );
  const confirmedCount = suppliers.filter((s) => s.status === "confirmed").length;

  if (rows.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-400">No days found on this itinerary.</div>
    );
  }

  function renderStatusCells(type: SupplierType, dayNumber: number, count: number, aligned = false) {
    return (
      <div className="flex flex-col gap-2">
        {count === 0 ? (
          <span className="text-slate-300">—</span>
        ) : (
          Array.from({ length: count }).map((_, i) => {
            const cell = (
              <StatusCell
                key={i}
                supplier={supplierFor(type, dayNumber, i)}
                onChange={(id, status) => {
                  if (!canEditStatus) return;
                  updateMutation.mutate({ id, status });
                }}
                disabled={updateMutation.isPending}
                canEdit={canEditStatus}
              />
            );
            return aligned ? <div key={i} className={SLOT}>{cell}</div> : cell;
          })
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <CalendarClock className="w-3.5 h-3.5" />
          {rows.length} day{rows.length !== 1 ? "s" : ""}
          {suppliers.length > 0 && <span>· {confirmedCount}/{suppliers.length} confirmed</span>}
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

          {hasAnyTrackableItems && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              disabled={seedMutation.isPending}
              onClick={() => seedMutation.mutate()}
            >
              <RefreshCw className={`w-3 h-3 ${seedMutation.isPending ? "animate-spin" : ""}`} />
              {suppliers.length === 0 ? "Sync statuses from itinerary" : "Re-sync"}
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse min-w-[2100px]">
          <thead>
            <tr>
              <th colSpan={2} className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest ${THEME.day.banner}`}>Day</th>
              <th colSpan={2} className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.stay.banner}`}>Stay</th>
              <th colSpan={2} className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.transport.banner}`}>Transport</th>
              <th colSpan={5} className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.flight.banner}`}>Flight</th>
              <th colSpan={3} className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.guide.banner}`}>Guide</th>
              <th className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.permit.banner}`}>Permit</th>
              <th className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.activities.banner}`}>Activities</th>
              <th className={`px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest border-l-2 border-l-white/40 ${THEME.suppliers.banner}`}>Suppliers</th>
            </tr>
            <tr>
              <th className={thc("day")}>Date</th>
              <th className={thc("day")}>Program / Activity of the Day</th>
              <th className={thc("stay", true)}>Accommodation</th>
              <th className={thc("stay")}>Accommodation Status</th>
              <th className={thc("transport", true)}>Transport</th>
              <th className={thc("transport")}>Transport Status</th>
              <th className={thc("flight", true)}>Airline</th>
              <th className={thc("flight")}>Sector</th>
              <th className={thc("flight")}>PNR</th>
              <th className={thc("flight")}>Flight Date</th>
              <th className={thc("flight")}>Flight Status</th>
              <th className={thc("guide", true)}>Guide Role</th>
              <th className={thc("guide")}>Guide</th>
              <th className={thc("guide")}>Guide Status</th>
              <th className={thc("permit", true)}>Permit</th>
              <th className={thc("activities", true)}>Activities</th>
              <th className={thc("suppliers", true)}>Activity Suppliers</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, idx) => {
              const date = dateForDay(row.dayNumber);
              const odd = idx % 2 === 1;
              return (
                <tr key={row.dayNumber}>
                  <td className={tdc("day", odd, "font-medium text-slate-700 whitespace-nowrap")}>
                    {date ? format(date, "d MMMM yyyy") : `Day ${row.dayNumber}`}
                  </td>
                  <td className={tdc("day", odd, "min-w-[220px] text-slate-600")}>{row.title}</td>

                  <td className={tdc("stay", odd, "min-w-[160px]", true)}><ItemCell items={row.accommodation} /></td>
                  <td className={tdc("stay", odd)}>{renderStatusCells("hotel" as SupplierType, row.dayNumber, row.accommodation.length)}</td>

                  <td className={tdc("transport", odd, "min-w-[150px]", true)}><ItemCell items={row.transport} /></td>
                  <td className={tdc("transport", odd)}>{renderStatusCells("transport" as SupplierType, row.dayNumber, row.transport.length)}</td>

                  {/* Flight: Airline · Sector · PNR · Flight Date · Flight Status */}
                  <td className={tdc("flight", odd, "min-w-[140px]", true)}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {row.airline.map((a, i) => (
                          <div key={i} className={`${SLOT} font-medium text-slate-700`}>{a.name || "—"}</div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "min-w-[150px]")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {row.airline.map((a, i) => (
                          <div key={i} className={SLOT}>
                            <div className="leading-tight">
                              <div className="font-medium text-slate-700">{a.sector || "—"}</div>
                              {a.flightNumber && <div className="text-[11px] text-slate-400">{a.flightNumber}</div>}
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
                        {row.airline.map((_, i) => (
                          <div key={i} className={SLOT}>
                            <PnrCell
                              supplier={supplierFor("flight" as SupplierType, row.dayNumber, i)}
                              canEdit={canEditStatus}
                              onSave={(id, pnr) => pnrMutation.mutate({ id, pnr })}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd, "whitespace-nowrap")}>
                    {row.airline.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {row.airline.map((_, i) => (
                          <div key={i} className={`${SLOT} font-medium text-slate-700`}>
                            {date ? format(date, "d MMM yyyy") : `Day ${row.dayNumber}`}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("flight", odd)}>{renderStatusCells("flight" as SupplierType, row.dayNumber, row.airline.length, true)}</td>

                  {/* Guide: Guide Role · Guide · Guide Status */}
                  <td className={tdc("guide", odd, "min-w-[150px]", true)}>
                    {row.guide.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {row.guide.map((item, i) => (
                          <div key={i} className={SLOT}><GuideRoleCell item={item} /></div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={tdc("guide", odd, "min-w-[200px]")}>
                    {row.guide.length === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {row.guide.map((item, i) => {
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
                                disabled={assignGuideMutation.isPending}
                                loading={guidesLoading}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className={tdc("guide", odd)}>{renderStatusCells("guide" as SupplierType, row.dayNumber, row.guide.length, true)}</td>

                  <td className={tdc("permit", odd, "min-w-[140px]", true)}><ItemCell items={row.permit} /></td>
                  <td className={tdc("activities", odd, "min-w-[150px]", true)}><ItemCell items={row.activities} /></td>
                  <td className={tdc("suppliers", odd, "min-w-[160px]", true)}><ItemCell items={row.activitySuppliers} /></td>
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={17} className="px-3 py-8 text-center text-xs text-slate-400">
                  No days have a guide with the role “{roleFilter}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {guidesError && (
        <div className="text-center text-xs text-rose-500 py-1">
          Couldn’t load guide/staff from the inventory, so the Guide dropdowns are empty. You may not have access to Inventory → Guide Staff.
        </div>
      )}

      {(isLoading || guidesLoading) && (
        <div className="text-center text-xs text-slate-400 py-1">
          {isLoading ? "Loading statuses…" : "Loading guides…"}
        </div>
      )}
    </div>
  );
}