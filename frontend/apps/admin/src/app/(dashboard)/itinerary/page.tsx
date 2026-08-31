"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFiscalYear } from "@/hooks/use-fiscal-year";
import {
  MapPin, Hash, Users, UserCheck, UserCog,
  Loader2, ChevronRight, ChevronDown, AlertCircle, Check, X, Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi, CreateItineraryPayload, ItineraryTourLeaderRoom } from "@/lib/api/itineraryApi";
import { inventoryApi, InventoryAgentItem } from "@/lib/api/vendorApi";
import { buildOptimalTourLeaderRooms, sanitizeTourLeaderRooms } from "./components/types";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { PartyPicker, SelectedParty } from "@/components/party-picker";
import { customersApi } from "@/lib/api/customersApi";
import { leadsApi } from "@/lib/api/leadsApi";
import { customerFullName } from "@/app/types/customer";
import { leadFullName } from "@/app/types/lead";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FormValues {
  title: string;
  destination: string;
  // "Link to CRM" — same customer-or-lead picker used on the Quotation
  // form (see @/components/party-picker), generalized so this create/edit
  // form can reuse it rather than building a second one.
  party: SelectedParty | null;
  numberOfDays: string;
  groupSize: string;
  selectedAgentIds: string[];
  hasTourLeader: boolean;
  tourLeaderCount: string;
  tourLeaderRooms: ItineraryTourLeaderRoom[];
  hasMarkup: boolean;
  markupPercent: string;
}

interface FormErrors {
  title?: string;
  numberOfDays?: string;
  groupSize?: string;
  tourLeaderCount?: string;
  markupPercent?: string;
}

// GIT = group size > 6, FIT = group size <= 6
function deriveGitFit(groupSize: string): "GIT" | "FIT" | null {
  const pax = parseInt(groupSize, 10);
  if (isNaN(pax) || pax < 1) return null;
  return pax > 6 ? "GIT" : "FIT";
}

// ── Validation ────────────────────────────────────────────────────────────────

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (!values.title.trim()) {
    errors.title = "Title is required";
  } else if (values.title.trim().length < 3) {
    errors.title = "Title must be at least 3 characters";
  }

  const days = parseInt(values.numberOfDays, 10);
  if (!values.numberOfDays || isNaN(days)) {
    errors.numberOfDays = "Number of days is required";
  } else if (days < 1) {
    errors.numberOfDays = "Minimum 1 day required";
  } else if (days > 365) {
    errors.numberOfDays = "Maximum 365 days";
  }

  const pax = parseInt(values.groupSize, 10);
  if (!values.groupSize || isNaN(pax)) {
    errors.groupSize = "Group size is required";
  } else if (pax < 1) {
    errors.groupSize = "Minimum 1 person required";
  } else if (pax > 999) {
    errors.groupSize = "Maximum 999 persons";
  }

  if (values.hasTourLeader) {
    const tlCount = parseInt(values.tourLeaderCount, 10);
    if (!values.tourLeaderCount || isNaN(tlCount) || tlCount < 1) {
      errors.tourLeaderCount = "Enter at least 1 tour leader";
    }
  }

  if (values.hasMarkup) {
    const pct = parseFloat(values.markupPercent);
    if (!values.markupPercent || isNaN(pct) || pct <= 0) {
      errors.markupPercent = "Enter a markup % greater than 0";
    }
  }

  return errors;
}

// ── Field Wrapper ─────────────────────────────────────────────────────────────

function Field({
  label,
  required,
  icon: Icon,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  icon?: React.ElementType;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 uppercase tracking-wide">
        {Icon && <Icon className="w-3.5 h-3.5 text-slate-400" />}
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[11px] text-slate-400">{hint}</p>
      )}
      {error && (
        <div className="flex items-center gap-1.5 text-[12px] text-red-500">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}

// ── GIT/FIT Display Badge ─────────────────────────────────────────────────────

function GitFitBadge({ type }: { type: "GIT" | "FIT" | null }) {
  if (!type) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50">
        <div className="w-4 h-4 rounded-full border-2 border-slate-300" />
        <span className="text-[13px] text-slate-400">Auto-assigned from group size</span>
      </div>
    );
  }

  const isGit = type === "GIT";
  return (
    <div className={cn(
      "flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all",
      isGit ? "border-green-500 bg-green-50" : "border-amber-500 bg-amber-50"
    )}>
      <div className={cn(
        "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0",
        isGit ? "border-green-500 bg-green-500" : "border-amber-500 bg-amber-500"
      )}>
        <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </div>
      <div className="flex-1">
        <p className={cn("text-[13px] font-bold", isGit ? "text-green-700" : "text-amber-700")}>
          {type}
          <span className={cn("ml-2 text-[11px] font-normal", isGit ? "text-green-600" : "text-amber-600")}>
            {isGit ? "Group > 6 pax — Group Inclusive Tour" : "Group ≤ 6 pax — Fully Independent Tour"}
          </span>
        </p>
      </div>
      <span className={cn(
        "text-[10px] font-bold px-2 py-0.5 rounded-full",
        isGit ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
      )}>
        AUTO
      </span>
    </div>
  );
}

// ── Agent Accordion ───────────────────────────────────────────────────────────

function AgentAccordion({
  agents,
  selectedIds,
  loading,
  onChange,
}: {
  agents: InventoryAgentItem[];
  selectedIds: string[];
  loading: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-1.5">
      {/* Header row — always visible, acts as toggle */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full flex items-center gap-2 px-4 py-3 rounded-xl border-2 transition-all text-left",
          open
            ? "border-blue-300 bg-blue-50"
            : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-slate-100"
        )}
      >
        <UserCheck className={cn("w-4 h-4 flex-shrink-0", open ? "text-blue-500" : "text-slate-400")} />
        <span className={cn("text-[12px] font-semibold uppercase tracking-wide flex-1", open ? "text-blue-700" : "text-slate-600")}>
          Agents
        </span>

        {/* Selected count badge */}
        {selectedIds.length > 0 && (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-600">
            {selectedIds.length} selected
          </span>
        )}

        <ChevronDown
          className={cn(
            "w-4 h-4 transition-transform duration-200 flex-shrink-0",
            open ? "rotate-180 text-blue-500" : "text-slate-400"
          )}
        />
      </button>

      {/* Collapsible body */}
      {open && (
        <div className="pt-1">
          <AgentMultiSelect
            agents={agents}
            selectedIds={selectedIds}
            loading={loading}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  );
}

// ── Agent Multi-Select ────────────────────────────────────────────────────────

function AgentMultiSelect({
  agents,
  selectedIds,
  loading,
  onChange,
}: {
  agents: InventoryAgentItem[];
  selectedIds: string[];
  loading: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");

  const filtered = agents.filter(
    (a) =>
      a.isActive &&
      a.name.toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (id: string) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id]
    );
  };

  const selectedAgents = agents.filter((a) => selectedIds.includes(a.id));

  return (
    <div className="space-y-2">
      {/* Selected agent chips */}
      {selectedAgents.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedAgents.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 text-[12px] font-semibold border border-blue-200"
            >
              {a.name}
              <button
                type="button"
                onClick={() => toggle(a.id)}
                className="text-blue-400 hover:text-blue-700 transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Search + list */}
      <div className="border-2 border-slate-200 rounded-xl overflow-hidden bg-white">
        {/* Search bar */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100">
          <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents…"
            className="flex-1 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
        </div>

        {/* Agent list */}
        <div className="max-h-48 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-5 text-center text-[12px] text-slate-400">
              {search ? "No agents match your search" : "No active agents found"}
            </div>
          ) : (
            filtered.map((agent) => {
              const isSelected = selectedIds.includes(agent.id);
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => toggle(agent.id)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors border-b border-slate-50 last:border-0",
                    isSelected
                      ? "bg-blue-50 hover:bg-blue-100"
                      : "hover:bg-slate-50"
                  )}
                >
                  <div
                    className={cn(
                      "w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all",
                      isSelected
                        ? "border-blue-500 bg-blue-500"
                        : "border-slate-300"
                    )}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={cn(
                      "text-[13px] font-semibold truncate",
                      isSelected ? "text-blue-700" : "text-slate-700"
                    )}>
                      {agent.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {agent.currency} · {agent.markupPct > 0 ? `+${agent.markupPct}% markup` : "No markup"}
                    </p>
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600">
                      SELECTED
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      <p className="text-[11px] text-slate-400">
        {selectedIds.length === 0
          ? "No agents selected — standard pricing will be used"
          : `${selectedIds.length} agent${selectedIds.length > 1 ? "s" : ""} selected — agent-specific pricing will be applied where available`}
      </p>
    </div>
  );
}

// ── Tour Leader Field ─────────────────────────────────────────────────────────

interface RoomTypeOption {
  id: string;
  name: string;
  capacity: number | null;
}

function TourLeaderField({
  enabled,
  count,
  countError,
  rooms,
  roomTypeOptions,
  roomTypesLoading,
  onToggle,
  onCountChange,
  onCountBlur,
  onRoomsChange,
}: {
  enabled: boolean;
  count: string;
  countError?: string;
  rooms: ItineraryTourLeaderRoom[];
  roomTypeOptions: RoomTypeOption[];
  roomTypesLoading: boolean;
  onToggle: (v: boolean) => void;
  onCountChange: (v: string) => void;
  onCountBlur: () => void;
  onRoomsChange: (rooms: ItineraryTourLeaderRoom[]) => void;
}) {
  // One chip per distinct capacity tier (Capacity 1, Capacity 2, Capacity 3…)
  const capacityTiers = roomTypeOptions.reduce<RoomTypeOption[]>((acc, rt) => {
    if (rt.capacity == null || rt.capacity <= 0) return acc;
    if (!acc.some((r) => r.capacity === rt.capacity)) acc.push(rt);
    return acc;
  }, []).sort((a, b) => (a.capacity ?? 0) - (b.capacity ?? 0));

  const capacityToRoomTypeName = capacityTiers.reduce((m, rt) => {
    m.set(rt.capacity ?? 1, rt.name);
    return m;
  }, new Map<number, string>());

  const tlCount = parseInt(count, 10) || 0;
  const isSelected = (cap: number) => rooms.some((r) => r.capacity === cap);
  const getQty = (cap: number) => rooms.find((r) => r.capacity === cap)?.quantity ?? 0;

  // Quantities are ALWAYS auto-derived from the selected capacity tier(s) +
  // tour leader count (largest tier filled first, remainder rounded up on
  // the smallest selected tier) — no manual quantity entry, no risk of
  // over/under-counting rooms.
  const toggleTier = (rt: RoomTypeOption) => {
    const cap = rt.capacity ?? 1;
    const currentCaps = rooms.map((r) => r.capacity);
    const nextCaps = currentCaps.includes(cap)
      ? currentCaps.filter((c) => c !== cap)
      : [...currentCaps, cap];
    onRoomsChange(buildOptimalTourLeaderRooms(nextCaps, tlCount, capacityToRoomTypeName));
  };

  // Keep quantities in sync if the tour leader count changes while tiers are
  // already selected (e.g. user bumps "No. of Tour Leaders" from 2 to 3) —
  // the selection stays the same, the room counts recompute automatically.
  useEffect(() => {
    if (!enabled || rooms.length === 0) return;
    const currentCaps = rooms.map((r) => r.capacity);
    const recomputed = buildOptimalTourLeaderRooms(currentCaps, tlCount, capacityToRoomTypeName);
    const isSame =
      recomputed.length === rooms.length &&
      recomputed.every((r) => rooms.find((existing) => existing.capacity === r.capacity)?.quantity === r.quantity);
    if (!isSame) onRoomsChange(recomputed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tlCount, enabled]);

  const totalCovered = rooms.reduce((sum, r) => sum + r.quantity * r.capacity, 0);

  return (
    <div className="space-y-3">
      {/* Toggle row */}
      <div className="flex items-center justify-between px-4 py-3 rounded-xl border-2 border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2.5">
          <UserCog className="w-4 h-4 text-slate-400 flex-shrink-0" />
          <div>
            <p className="text-[13px] font-semibold text-slate-700">Tour Leader</p>
            <p className="text-[11px] text-slate-400">Adds tour leader hotel &amp; transport costing</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onToggle(!enabled)}
          className={cn(
            "relative w-11 h-6 rounded-full transition-colors flex-shrink-0",
            enabled ? "bg-indigo-600" : "bg-slate-300"
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform",
              enabled ? "translate-x-5" : "translate-x-0"
            )}
          />
        </button>
      </div>

      {/* Count + room capacity (only when enabled) */}
      {enabled && (
        <div className="pl-1 space-y-3">
          <Field label="No. of Tour Leaders" required icon={Hash} error={countError}>
            <input
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(e) => onCountChange(e.target.value)}
              onBlur={onCountBlur}
              placeholder="e.g. 1"
              className={cn(
                "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                countError
                  ? "border-red-300 bg-red-50 focus:border-red-400"
                  : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
              )}
            />
          </Field>

          <Field label="Room Type for Tour Leader" hint="Pick the room capacity tier(s) that will cover the tour leader(s)">
            {roomTypesLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              </div>
            ) : capacityTiers.length === 0 ? (
              <p className="text-[12px] text-slate-400 py-2">No room types found in inventory.</p>
            ) : (
              <div className="space-y-1.5">
                {capacityTiers.map((rt) => {
                  const cap = rt.capacity ?? 1;
                  const sel = isSelected(cap);
                  const qty = getQty(cap);
                  return (
                    <div
                      key={cap}
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleTier(rt)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleTier(rt);
                        }
                      }}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 transition-all text-left cursor-pointer",
                         sel ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"
                       )}
                     >
                      <div
                        className={cn(
                          "w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0",
                          sel ? "border-blue-500 bg-blue-500" : "border-slate-300"
                        )}
                      >
                        {sel && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                      </div>
                      <span className={cn("flex-1 text-[13px] font-semibold", sel ? "text-blue-700" : "text-slate-700")}>
                        Capacity {cap}
                        <span className="font-normal text-slate-400 ml-1.5">({rt.name})</span>
                      </span>
                      {sel && (
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[11px] font-bold text-blue-700 bg-white border border-indigo-200 rounded-md px-2 py-0.5"
                            title="Quantity is auto-calculated from the tour leader count"
                          >
                            {qty}× room{qty !== 1 ? "s" : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Field>

          <p className={cn("text-[11px] font-semibold", totalCovered >= tlCount && rooms.length > 0 ? "text-green-600" : "text-amber-600")}>
            {rooms.length > 0
              ? rooms
                  .filter((r) => r && typeof r.capacity === "number" && typeof r.quantity === "number")
                  .map((r) => `${r.quantity}× Capacity ${r.capacity}`)
                  .join(" + ") || "No rooms selected"
              : "No rooms selected"}
            {" = "}
            {totalCovered} covered
            {totalCovered < tlCount && (
              <span className="text-red-500 ml-1">(need {tlCount - totalCovered} more)</span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Markup Field ──────────────────────────────────────────────────────────────

function MarkupField({
  enabled,
  percent,
  percentError,
  onToggle,
  onPercentChange,
  onPercentBlur,
}: {
  enabled: boolean;
  percent: string;
  percentError?: string;
  onToggle: (v: boolean) => void;
  onPercentChange: (v: string) => void;
  onPercentBlur: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-4 py-3 rounded-xl border-2 border-slate-200 bg-slate-50">
        <div>
          <p className="text-[13px] font-semibold text-slate-700">Apply Markup to Quote</p>
          <p className="text-[11px] text-slate-400">Adds a % on top of the Quote to get the Selling Price</p>
        </div>
        <button
          type="button"
          onClick={() => onToggle(!enabled)}
          className={cn(
            "relative w-11 h-6 rounded-full transition-colors flex-shrink-0",
            enabled ? "bg-indigo-600" : "bg-slate-300"
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform",
              enabled ? "translate-x-5" : "translate-x-0"
            )}
          />
        </button>
      </div>

      {enabled && (
        <div className="pl-1">
          <Field label="Markup %" required error={percentError}>
            <div className="relative">
              <input
                type="number"
                min={0}
                step={0.01}
                value={percent}
                onChange={(e) => onPercentChange(e.target.value)}
                onBlur={onPercentBlur}
                placeholder="e.g. 10"
                className={cn(
                  "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                  percentError
                    ? "border-red-300 bg-red-50 focus:border-red-400"
                    : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                )}
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-slate-400">%</span>
            </div>
          </Field>
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function ItineraryCreatePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  const { selectedFyId } = useFiscalYear();

  const [values, setValues] = useState<FormValues>({
    title: "",
    destination: "",
    party: null,
    numberOfDays: "",
    groupSize: "",
    selectedAgentIds: [],
    hasTourLeader: false,
    tourLeaderCount: "1",
    tourLeaderRooms: [],
    hasMarkup: false,
    markupPercent: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(!!editId);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Agents
  const [agents, setAgents] = useState<InventoryAgentItem[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);

  // Room types (for Tour Leader capacity selection)
  const [roomTypeOptions, setRoomTypeOptions] = useState<RoomTypeOption[]>([]);
  const [roomTypesLoading, setRoomTypesLoading] = useState(true);

  // Load agents
  useEffect(() => {
    inventoryApi.getAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
      .finally(() => setAgentsLoading(false));
  }, []);

  // Load room types
  useEffect(() => {
    inventoryApi.getRoomTypes()
      .then((data: any) => {
        const list = Array.isArray(data) ? data : (data?.items ?? data?.data ?? []);
        setRoomTypeOptions(
          list.map((rt: any) => ({
            id: rt.id,
            name: rt.name,
            capacity: rt.capacity != null ? Number(rt.capacity) : null,
          }))
        );
      })
      .catch(() => setRoomTypeOptions([]))
      .finally(() => setRoomTypesLoading(false));
  }, []);

  // Load existing itinerary for edit mode
  useEffect(() => {
    if (!editId) return;
    itineraryApi.get(editId)
      .then(async (it) => {
        // Resolve the linked customer/lead (if any) into a SelectedParty for
        // the picker — same pattern as crm/quotations/[id]/page.tsx.
        let party: SelectedParty | null = null;
        try {
          if (it.customerId) {
            const c = await customersApi.get(it.customerId);
            party = { type: "customer", id: c.id, label: customerFullName(c), subLabel: c.customerNumber };
          } else if (it.leadId) {
            const l = await leadsApi.get(it.leadId);
            party = { type: "lead", id: l.id, label: leadFullName(l), subLabel: l.leadNumber };
          }
        } catch {
          // Best-effort — a stale/deleted CRM link shouldn't block editing.
        }

        setValues({
          title: it.title,
          destination: it.destination ?? "",
          party,
          numberOfDays: String(it.numberOfDays ?? it.totalDays ?? 1),
          groupSize: String(it.groupSize ?? 1),
          selectedAgentIds: it.selectedAgentIds ?? [],
          hasTourLeader: it.hasTourLeader ?? false,
          tourLeaderCount: String(it.tourLeaderCount ?? 1),
          tourLeaderRooms: sanitizeTourLeaderRooms(it.tourLeaderRooms),
          hasMarkup: it.hasMarkup ?? false,
          markupPercent: it.markupPercent != null ? String(it.markupPercent) : "",
        });
      })
      .catch(() => setSubmitError("Failed to load itinerary"))
      .finally(() => setInitialLoading(false));
  }, [editId]);

  // Validate on change (only for touched fields)
  useEffect(() => {
    const errs = validate(values);
    const visibleErrs: FormErrors = {};
    Object.keys(touched).forEach((k) => {
      if (errs[k as keyof FormErrors]) {
        visibleErrs[k as keyof FormErrors] = errs[k as keyof FormErrors];
      }
    });
    setErrors(visibleErrs);
  }, [values, touched]);

  const set = (key: keyof FormValues) => (val: any) => {
    setValues((p) => ({ ...p, [key]: val }));
    setTouched((p) => ({ ...p, [key]: true }));
  };

  const handleInputChange = (key: keyof FormValues) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => set(key)(e.target.value);

  const handleSubmit = async () => {
    const allTouched = Object.keys(values).reduce(
      (a, k) => ({ ...a, [k]: true }),
      {} as Record<string, boolean>
    );
    setTouched(allTouched);

    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    setSubmitError(null);

    const gitFit = deriveGitFit(values.groupSize);
    const hasAgents = values.selectedAgentIds.length > 0;

    const payload: CreateItineraryPayload = {
      title: values.title.trim(),
      destination: values.destination.trim() || undefined,
      customerId: values.party?.type === "customer" ? values.party.id : undefined,
      leadId: values.party?.type === "lead" ? values.party.id : undefined,
      customerName: values.party?.label || undefined,
      numberOfDays: parseInt(values.numberOfDays, 10),
      groupSize: parseInt(values.groupSize, 10),
      hasGitFitPricing: true,
      gitFitType: gitFit?.toLowerCase() as "git" | "fit" | "nett",
      hasAgentPricing: hasAgents,
      selectedAgentIds: values.selectedAgentIds,
      fiscalYearId: selectedFyId ?? undefined,
      hasTourLeader: values.hasTourLeader,
      tourLeaderCount: values.hasTourLeader ? (parseInt(values.tourLeaderCount, 10) || 1) : 0,
      tourLeaderRooms: values.hasTourLeader ? values.tourLeaderRooms : [],
      hasMarkup: values.hasMarkup,
      markupPercent: values.hasMarkup ? (parseFloat(values.markupPercent) || 0) : null,
    };

    try {
      if (editId) {
        await itineraryApi.update(editId, payload);
        router.push(`/itinerary/plan/${editId}`);
      } else {
        const created = await itineraryApi.create(payload);
        router.push(`/itinerary/plan/${created.id}`);
      }
    } catch (err: any) {
      setSubmitError(err?.message ?? "Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  if (initialLoading) {
    return (
      <div className="min-h-screen bg-[#f7f8fc] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const isEdit = !!editId;
  const formIsValid = Object.keys(validate(values)).length === 0;
  const gitFit = deriveGitFit(values.groupSize);

  return (
    <Can
      permission={isEdit ? "itinerary.edit" : "itinerary.create"}
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-[#f7f8fc]">
          <AccessDeniedFallback
            mode="inline"
            action={isEdit ? "edit this itinerary" : "create a new itinerary"}
          />
        </div>
      }
    >
    <div className="min-h-screen bg-[#f7f8fc]">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-6 py-5">
          <div className="flex items-center gap-2 text-[12px] text-slate-400 mb-1">
            <button
              onClick={() => router.push("/itinerary/all")}
              className="hover:text-slate-700 transition-colors"
            >
              Itineraries
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-700 font-medium">
              {isEdit ? "Edit Itinerary" : "New Itinerary"}
            </span>
          </div>
          <h1 className="text-[22px] font-bold text-slate-900 tracking-tight">
            {isEdit ? "Edit Itinerary" : "Create New Itinerary"}
          </h1>
          <p className="text-[13px] text-slate-400 mt-0.5">
            {isEdit
              ? "Update the itinerary details below"
              : "Fill in the details to start planning your trip"}
          </p>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-2xl mx-auto px-6 py-8">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-8 space-y-8">

            {/* Title */}
            <Field label="Dossier" required icon={MapPin} error={errors.title}>
              <input
                type="text"
                value={values.title}
                onChange={handleInputChange("title")}
                onBlur={() => setTouched((p) => ({ ...p, title: true }))}
                placeholder="e.g. Annapurna Base Camp Trek, 12 Days"
                className={cn(
                  "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                  errors.title
                    ? "border-red-300 bg-red-50 focus:border-red-400"
                    : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                )}
              />
            </Field>

            {/* Destination */}
            <Field label="Destination" icon={MapPin}>
              <input
                type="text"
                value={values.destination}
                onChange={handleInputChange("destination")}
                placeholder="e.g. Kathmandu, Nepal (optional)"
                className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-slate-50 text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
              />
            </Field>

            {/* Link to CRM — same customer/lead picker as the Quotation form */}
            <Field
              label="Link to CRM"
              icon={UserCheck}
              hint="Optional — link this itinerary to the customer or lead it's for, so bookings created from it stay traceable."
            >
              <PartyPicker value={values.party} onChange={(p) => set("party")(p)} />
            </Field>

            {/* Number of Days + Group Size */}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Number of Days" required icon={Hash} error={errors.numberOfDays}>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={values.numberOfDays}
                  onChange={handleInputChange("numberOfDays")}
                  onBlur={() => setTouched((p) => ({ ...p, numberOfDays: true }))}
                  placeholder="e.g. 7"
                  className={cn(
                    "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                    errors.numberOfDays
                      ? "border-red-300 bg-red-50 focus:border-red-400"
                      : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                  )}
                />
              </Field>

              <Field label="Group Size (PAX)" required icon={Users} error={errors.groupSize}>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={values.groupSize}
                  onChange={handleInputChange("groupSize")}
                  onBlur={() => setTouched((p) => ({ ...p, groupSize: true }))}
                  placeholder="e.g. 10"
                  className={cn(
                    "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                    errors.groupSize
                      ? "border-red-300 bg-red-50 focus:border-red-400"
                      : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                  )}
                />
              </Field>
            </div>

            {/* GIT / FIT — auto-assigned display */}
            <Field
              label="GIT / FIT Type"
              hint={
                !gitFit
                  ? "Enter a valid group size — GIT or FIT will be auto-assigned"
                  : `Auto-assigned: ${parseInt(values.groupSize, 10)} pax ${gitFit === "GIT" ? "> 6 → GIT" : "≤ 6 → FIT"}`
              }
            >
              <GitFitBadge type={gitFit} />
            </Field>

            {/* Agent Selection — collapsible */}
            <AgentAccordion
              agents={agents}
              selectedIds={values.selectedAgentIds}
              loading={agentsLoading}
              onChange={(ids) => set("selectedAgentIds")(ids)}
            />

            {/* Tour Leader */}
            <TourLeaderField
              enabled={values.hasTourLeader}
              count={values.tourLeaderCount}
              countError={errors.tourLeaderCount}
              rooms={values.tourLeaderRooms}
              roomTypeOptions={roomTypeOptions}
              roomTypesLoading={roomTypesLoading}
              onToggle={(v) => set("hasTourLeader")(v)}
              onCountChange={(v) => set("tourLeaderCount")(v)}
              onCountBlur={() => setTouched((p) => ({ ...p, tourLeaderCount: true }))}
              onRoomsChange={(rooms) => set("tourLeaderRooms")(rooms)}
            />

            {/* Markup */}
            <MarkupField
              enabled={values.hasMarkup}
              percent={values.markupPercent}
              percentError={errors.markupPercent}
              onToggle={(v) => set("hasMarkup")(v)}
              onPercentChange={(v) => set("markupPercent")(v)}
              onPercentBlur={() => setTouched((p) => ({ ...p, markupPercent: true }))}
            />

            {/* Submit error */}
            {submitError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200">
                <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-[13px] text-red-700">{submitError}</p>
              </div>
            )}

            {/* Submit */}
            <div className="pt-2">
              <button
                onClick={handleSubmit}
                disabled={loading}
                className={cn(
                  "w-full h-12 rounded-xl text-[14px] font-bold transition-all flex items-center justify-center gap-2",
                  formIsValid
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-sm hover:shadow-md"
                    : "bg-slate-200 text-slate-400 cursor-not-allowed"
                )}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isEdit ? "Saving…" : "Creating…"}
                  </>
                ) : (
                  <>
                    {isEdit ? "Save Changes" : "Create & Start Planning"}
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {isEdit && (
                <button
                  onClick={() => router.push(`/itinerary/plan/${editId}`)}
                  className="w-full mt-3 h-10 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-[12px] text-slate-400 text-center mt-4">
          You can edit these settings at any time from the plan page.
        </p>
      </div>
    </div>
    </Can>
  );
}