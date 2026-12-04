"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Globe, LayoutList,
  CheckCircle, ChevronDown, ChevronRight,
  Users, BarChart2, Edit3, X, Check, Plus,
  Search, Calendar, FileEdit,
  MapPin, ArrowRight, UserCog,
  Mail, Send, AlertTriangle,
  Lock, Unlock, ShieldCheck,
} from "lucide-react";
import { itineraryApi, Itinerary, ItineraryDay, ItineraryTourLeaderRoom } from "@/lib/api/itineraryApi";
import { itineraryCommentApi } from "@/lib/api/itineraryCommentApi";
import { InventoryAgentItem, inventoryApi } from "@/lib/api/vendorApi";
import { DayAccordion } from "./components/DayAccordion";
import { RightPanel } from "./components/RightPanel";
import { TourLeaderRoomModal } from "./components/TourLeaderRoomModal";
import { SendEmailModal } from "../../components/SendEmailModal";
import { getHotelCapacityTiers } from "./components/types";
import { sanitizeTourLeaderRooms } from "../../components/types";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";
import {
  fetchInventoryRoomTypes,
  fetchInventoryVehicleTypes,
  fetchInventoryGuideRoles,
} from "./components/planHelpers";
import {
  SectionKey, StatusKey, AddItemType,
  InventoryRoomType,
  STATUS_META,
  fieldInputStyle, stepperStyle,
  sidebarLabelStyle, sidebarInputStyle,
  sidebarStepperWrap, sidebarStepBtn,
  DAY_COLORS,
} from "./components/types";
import { materializeDaysPricing } from "../../components/ResolvePricing";
import { expandHotelPackageDays } from "@/lib/package-days";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const NAV_SECTIONS = [
  { id: "overview"  as SectionKey, label: "Overview",  icon: Globe      },
  { id: "itinerary" as SectionKey, label: "Itinerary", icon: LayoutList },
  { id: "edit-pdf"  as SectionKey, label: "PDF",  icon: FileEdit   },
];

// ─────────────────────────────────────────────────────────────────────────────
// StatusPill
// ─────────────────────────────────────────────────────────────────────────────

function StatusPill({ status }: { status: StatusKey }) {
  const m = STATUS_META[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: m.bg, color: m.text, padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: m.dot, display: "inline-block" }} />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SaveBtn
// ─────────────────────────────────────────────────────────────────────────────

function SaveBtn({ saving, isDirty, lastSaved, saveError, onSave }: {
  saving: boolean; isDirty: boolean; lastSaved: Date | null; saveError: string | null; onSave: () => void;
}) {
  return (
    <button
      onClick={onSave}
      disabled={saving || !isDirty}
      style={{ width: "100%", height: 38, borderRadius: 10, border: "none", background: isDirty ? "#0F172A" : "#F1F5F9", color: isDirty ? "#fff" : "#94A3B8", fontSize: 12, fontWeight: 700, cursor: isDirty ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
    >
      {saving
        ? <><Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Saving…</>
        : isDirty
        ? <><Save size={14} /> Save Changes</>
        : lastSaved
        ? <><CheckCircle size={14} /> All Saved</>
        : <><Save size={14} /> Save</>}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LockedBanner — shown across the top of the workspace whenever the
// itinerary is finalized/locked. `canUnlock` gates whether the Unlock
// button renders at all (admin / sales manager / super admin only — the
// same "HOD" roles who verified & locked it — mirrors the itinerary.unlock
// permission check on the backend).
// ─────────────────────────────────────────────────────────────────────────────

function LockedBanner({ itinerary, canUnlock, unlocking, onUnlock }: {
  itinerary: Itinerary; canUnlock: boolean; unlocking: boolean; onUnlock: () => void;
}) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
      padding: "10px 16px", background: "#FFFBEB", borderBottom: "1px solid #FDE68A", flexShrink: 0,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Lock size={15} color="#B45309" />
        <span style={{ fontSize: 12.5, fontWeight: 600, color: "#92400E" }}>
          This itinerary has been verified & locked as the final version — Sales/Travel Consultant can no longer edit it.
          {itinerary.lockedByName && (
            <span style={{ fontWeight: 500 }}>
              {" "}Verified by {itinerary.lockedByName}
              {itinerary.lockedAt ? ` on ${new Date(itinerary.lockedAt).toLocaleDateString()}` : ""}.
            </span>
          )}
          {!canUnlock && (
            <span style={{ fontWeight: 500 }}> Ask an admin, sales manager or super admin to unlock it for changes.</span>
          )}
        </span>
      </div>
      {canUnlock && (
        <button
          onClick={onUnlock}
          disabled={unlocking}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "1px solid #F59E0B", background: "#fff", color: "#B45309", fontSize: 12, fontWeight: 700, cursor: unlocking ? "not-allowed" : "pointer", flexShrink: 0 }}
        >
          {unlocking ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Unlock size={13} />}
          Unlock for Changes
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LockControlBtn — sits in the sidebar next to Save. "Verify & Lock" is the
// sign-off step (Super Admin / Admin / Sales Manager only — same
// itinerary.unlock permission as unlocking), so Sales/the Travel
// Consultant never sees an actionable Lock button here. Instead they get
// "Request Verify & Lock", which pings every reviewer — Super Admin, Admin,
// or any manager role (in-app + email —
// see ItineraryService#requestLock) to come review and lock it themselves.
// Unlocking a previously-verified itinerary needs the same itinerary.unlock
// permission, enforced again server-side.
// ─────────────────────────────────────────────────────────────────────────────

function LockControlBtn({
  isLocked, canUnlock, busy, onLock, onUnlock,
  requestBusy, requested, onRequestLock,
}: {
  isLocked: boolean; canUnlock: boolean; busy: boolean; onLock: () => void; onUnlock: () => void;
  /** "Request Verify & Lock" — the button shown instead, to users without itinerary.unlock. */
  requestBusy: boolean; requested: boolean; onRequestLock: () => void;
}) {
  if (isLocked) {
    if (!canUnlock) return null; // locked + no permission → nothing to do here, banner covers messaging
    return (
      <button
        onClick={onUnlock}
        disabled={busy}
        style={{
          width: "100%", height: 38, marginTop: 8, borderRadius: 10, border: "none",
          background: "#FFFBEB", color: "#B45309",
          fontSize: 12, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}
      >
        {busy ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Unlock size={13} />}
        Unlock for Changes
      </button>
    );
  }

  if (!canUnlock) {
    // Sales / Travel Consultant: no verify permission — instead of an
    // inert status note, this actually notifies every Super Admin so one
    // of them can come review and lock it.
    return (
      <button
        onClick={onRequestLock}
        disabled={requestBusy || requested}
        style={{
          width: "100%", marginTop: 8, borderRadius: 10, border: "none",
          background: requested ? "#F0FDF4" : "#EFF6FF",
          color: requested ? "#16A34A" : "#1D4ED8",
          padding: "8px 10px", fontSize: 12, fontWeight: 700,
          cursor: requestBusy || requested ? "not-allowed" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}
      >
        {requestBusy ? (
          <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
        ) : requested ? (
          <CheckCircle size={13} />
        ) : (
          <ShieldCheck size={13} />
        )}
        {requestBusy ? "Sending request…" : requested ? "Verify & Lock Requested" : "Request Verify & Lock"}
      </button>
    );
  }

  return (
    <button
      onClick={onLock}
      disabled={busy}
      style={{
        width: "100%", height: 38, marginTop: 8, borderRadius: 10, border: "none",
        background: "#F1F5F9", color: "#334155",
        fontSize: 12, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
      }}
    >
      {busy ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Lock size={13} />}
      Verify &amp; Lock
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SendEmailButton — opens SendEmailModal (compose screen) rather than
// sending immediately. Recipients default to whichever agent(s) are
// selected on the Overview tab, but the modal lets the office add/edit
// recipients directly, so this button no longer needs an agent to already
// be selected to be usable.
// ─────────────────────────────────────────────────────────────────────────────

function SendEmailButton({ sending, onOpen, compact }: {
  sending: boolean; onOpen: () => void; compact?: boolean;
}) {
  const title = "Compose and send the Client Itinerary PDF by email";

  if (compact) {
    return (
      <button
        onClick={onOpen}
        disabled={sending}
        title={title}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: "none", cursor: sending ? "not-allowed" : "pointer", fontSize: 12, fontWeight: 500, color: sending ? "#CBD5E1" : "#64748B" }}
      >
        {sending ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={14} />}
        Email
      </button>
    );
  }

  return (
    <button
      onClick={onOpen}
      disabled={sending}
      title={title}
      style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: 8, border: "none", background: "none", cursor: sending ? "not-allowed" : "pointer", fontSize: 13, fontWeight: 500, color: sending ? "#CBD5E1" : "#64748B", marginBottom: 1, textAlign: "left" }}
    >
      {sending ? <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> : <Mail size={15} />}
      Email
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// OverviewField
// ─────────────────────────────────────────────────────────────────────────────

function OverviewField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "#fff", borderRadius: 14, padding: "14px 16px", border: "1px solid #F1F5F9" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
        {label}
      </div>
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TourLeaderToggle — inline pill switch, matches the Overview tab's design
// language (no Tailwind dependency, since this page is fully inline-styled).
// ─────────────────────────────────────────────────────────────────────────────

function TourLeaderToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      style={{
        width: 44, height: 24, borderRadius: 12, border: "none", cursor: "pointer",
        background: checked ? "#4F46E5" : "#E2E8F0",
        position: "relative", transition: "background 0.15s", flexShrink: 0, padding: 0,
      }}
    >
      <span
        style={{
          position: "absolute", top: 2, left: checked ? 22 : 2,
          width: 20, height: 20, borderRadius: "50%", background: "#fff",
          boxShadow: "0 1px 3px rgba(0,0,0,0.25)", transition: "left 0.15s",
        }}
      />
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Agent selectors
// ─────────────────────────────────────────────────────────────────────────────

function OverviewAgentSelect({ agents, loading, selectedIds, onChange }: {
  agents: InventoryAgentItem[]; loading: boolean; selectedIds: string[]; onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const sorted = [...agents].sort((a, b) => {
    if (a.isActive === b.isActive) return a.name.localeCompare(b.name);
    return a.isActive ? -1 : 1;
  });
  const filtered = sorted.filter(a => a.name.toLowerCase().includes(search.toLowerCase()));
  const selectedAgents = agents.filter(a => selectedIds.includes(a.id));
  const toggle = (id: string) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);

  return (
    <div>
      {selectedAgents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          {selectedAgents.map(a => (
            <span key={a.id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 20, background: "#F0FDF4", border: "1px solid #86EFAC", color: "#16A34A", fontSize: 11, fontWeight: 600 }}>
              {a.name}
              <button onClick={() => toggle(a.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "#4ADE80", display: "flex", padding: 0, lineHeight: 1 }}>
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen(v => !v)}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, border: open ? "1.5px solid #94A3B8" : "1.5px solid #E2E8F0", background: "#F8FAFC", color: selectedAgents.length === 0 ? "#94A3B8" : "#0F172A", fontSize: 13, cursor: "pointer", boxSizing: "border-box" }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Search size={12} color="#94A3B8" />
          {loading ? "Loading agents…" : selectedAgents.length === 0 ? "Select agents…" : `${selectedAgents.length} agent${selectedAgents.length > 1 ? "s" : ""} selected`}
        </span>
        <ChevronDown size={13} color="#94A3B8" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>
      {open && (
        <div style={{ marginTop: 4, borderRadius: 10, overflow: "hidden", border: "1.5px solid #E2E8F0", background: "#fff", boxShadow: "0 4px 16px rgba(0,0,0,0.08)", zIndex: 50, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderBottom: "1px solid #F1F5F9" }}>
            <Search size={11} color="#94A3B8" />
            <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search agents…" style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#0F172A", fontSize: 12 }} />
          </div>
          <div style={{ maxHeight: 180, overflowY: "auto" }}>
            {loading && <div style={{ padding: "12px 0", textAlign: "center" }}><Loader2 size={14} color="#94A3B8" style={{ animation: "spin 1s linear infinite" }} /></div>}
            {!loading && filtered.length === 0 && <div style={{ padding: "12px 10px", fontSize: 12, color: "#94A3B8", textAlign: "center" }}>{search ? "No agents match" : "No agents found"}</div>}
            {!loading && filtered.map(agent => {
              const isSel = selectedIds.includes(agent.id);
              return (
                <button key={agent.id} onClick={() => toggle(agent.id)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", border: "none", borderBottom: "1px solid #F8FAFC", background: isSel ? "#F0FDF4" : "#fff", cursor: "pointer", textAlign: "left", opacity: !agent.isActive ? 0.5 : 1 }}>
                  <div style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0, border: isSel ? "none" : "1.5px solid #CBD5E1", background: isSel ? "#22C55E" : "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {isSel && <Check size={9} color="#fff" />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: isSel ? 700 : 500, color: isSel ? "#16A34A" : "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{agent.name}</div>
                    <div style={{ fontSize: 10, color: "#94A3B8" }}>{agent.currency}{agent.markupPct > 0 ? ` · +${agent.markupPct}%` : ""}{!agent.isActive ? " · inactive" : ""}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarAgentSelect({ agents, loading, selectedIds, onChange }: {
  agents: InventoryAgentItem[]; loading: boolean; selectedIds: string[]; onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const sorted = [...agents].sort((a, b) => {
    if (a.isActive === b.isActive) return a.name.localeCompare(b.name);
    return a.isActive ? -1 : 1;
  });
  const filtered = sorted.filter(a => a.name.toLowerCase().includes(search.toLowerCase()));
  const selectedAgents = agents.filter(a => selectedIds.includes(a.id));
  const toggle = (id: string) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);

  return (
    <div>
      {selectedAgents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          {selectedAgents.map(a => (
            <span key={a.id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 20, background: "rgba(34,197,94,0.2)", color: "#86EFAC", fontSize: 10, fontWeight: 600 }}>
              {a.name}
              <button onClick={() => toggle(a.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "#86EFAC", display: "flex", padding: 0, lineHeight: 1 }}>
                <X size={9} />
              </button>
            </span>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen(v => !v)}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 8px", borderRadius: 7, border: "1px solid rgba(255,255,255,0.15)", background: open ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)", fontSize: 11, cursor: "pointer" }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Search size={10} />
          {selectedAgents.length === 0 ? "Select agents…" : `${selectedAgents.length} selected`}
        </span>
        <ChevronDown size={11} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>
      {open && (
        <div style={{ marginTop: 4, borderRadius: 9, overflow: "hidden", border: "1px solid rgba(255,255,255,0.15)", background: "#0f172a" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <Search size={10} color="rgba(255,255,255,0.35)" />
            <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#fff", fontSize: 11 }} />
          </div>
          <div style={{ maxHeight: 160, overflowY: "auto" }}>
            {loading && <div style={{ padding: "10px 0", textAlign: "center" }}><Loader2 size={13} color="rgba(255,255,255,0.4)" style={{ animation: "spin 1s linear infinite" }} /></div>}
            {!loading && filtered.length === 0 && <div style={{ padding: "10px 8px", fontSize: 11, color: "rgba(255,255,255,0.35)", textAlign: "center" }}>{search ? "No agents match" : "No agents found"}</div>}
            {!loading && filtered.map(agent => {
              const isSel = selectedIds.includes(agent.id);
              return (
                <button key={agent.id} onClick={() => toggle(agent.id)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "7px 8px", border: "none", borderBottom: "1px solid rgba(255,255,255,0.04)", background: isSel ? "rgba(34,197,94,0.1)" : "none", cursor: "pointer", textAlign: "left", opacity: !agent.isActive ? 0.5 : 1 }}>
                  <div style={{ width: 13, height: 13, borderRadius: 3, flexShrink: 0, border: isSel ? "none" : "1.5px solid rgba(255,255,255,0.25)", background: isSel ? "#22C55E" : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {isSel && <Check size={8} color="#fff" />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: isSel ? 700 : 500, color: isSel ? "#86EFAC" : "rgba(255,255,255,0.8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{agent.name}</div>
                    <div style={{ fontSize: 9, color: "rgba(255,255,255,0.35)" }}>{agent.currency}{agent.markupPct > 0 ? ` · +${agent.markupPct}%` : ""}{!agent.isActive ? " · inactive" : ""}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function PlanItineraryPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isDirty, setIsDirty]     = useState(false);
  const [section, setSection]     = useState<SectionKey>("itinerary");
  const [activeDay, setActiveDay] = useState(1);
  const [openDays, setOpenDays]   = useState<Record<number, boolean>>({ 1: true });
  const [vehicleTypes, setVehicleTypes]             = useState<any[]>([]);

  // "Edit PDF" needs the full page (cover editor + rich-text + live preview
  // side by side), so it opens as its own route instead of an in-page tab —
  // every other nav item just switches the local `section` state.
  const goToSection = (sid: SectionKey) => {
    if (sid === "edit-pdf") {
      router.push(`/itinerary/plan/${id}/edit-pdf`);
    } else {
      setSection(sid);
    }
  };
  const [guideRoles, setGuideRoles]                 = useState<any[]>([]);
  const [nprPerUsd, setNprPerUsd] = useState<number>(134);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<InventoryRoomType[]>([]);
  const [agents, setAgents]           = useState<InventoryAgentItem[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [sidebarEditing, setSidebarEditing] = useState(false);
  const [tourLeaderModalOpen, setTourLeaderModalOpen] = useState(false);
  const [sendEmailNotice, setSendEmailNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [sendEmailModalOpen, setSendEmailModalOpen] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [requestLockBusy, setRequestLockBusy] = useState(false);
  const [lockRequested, setLockRequested] = useState(false);
  const [deletingDay, setDeletingDay] = useState<number | null>(null);
  const [deleteDayError, setDeleteDayError] = useState<string | null>(null);

  const canUnlock = usePermission("itinerary.unlock");
  // Deleting a specific day (not just trimming the last one via the
  // numberOfDays stepper) is Super Admin / Admin / Administrator only —
  // see ADMIN_TIER_IMPLIED_PERMISSIONS in store/auth.store.ts and
  // ItineraryService#canDeleteDay on the backend, which enforces the same
  // rule again server-side.
  const canDeleteDay = usePermission("itinerary.deleteDay");

  const pendingRef    = useRef<Itinerary | null>(null);
  const dayRefs       = useRef<Record<number, HTMLDivElement | null>>({});
  const dragDayRef    = useRef<number | null>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when a hotel package (e.g. 2N/3D) added days to the plan, so the next
  // save also updates the trip length / end date on the server.
  const syncDayCountRef = useRef(false);

  const gitFitType: "GIT" | "FIT" = itinerary
    ? ((itinerary as any).gitFitType?.toUpperCase() === "GIT" || itinerary.groupSize > 6 ? "GIT" : "FIT")
    : "FIT";

  // Real capacity tiers (e.g. Capacity 1 / Capacity 2) sourced from the
  // hotels actually booked on this itinerary's days — these are the exact
  // rooms/prices already chosen in the costing hotel section, so the Tour
  // Leader room picker stays in sync with real costing instead of an
  // unrelated global "Settings → Room Types" list.
  const tourLeaderHotelCapacityTiers = React.useMemo(
    () => (itinerary ? getHotelCapacityTiers(itinerary.days) : []),
    [itinerary?.days],
  );

  useEffect(() => {
    Promise.all([
      itineraryApi.get(id as string),
      fetchInventoryVehicleTypes(),
      fetchInventoryGuideRoles(),
      fetchInventoryRoomTypes(),
      inventoryApi.getUSDRate(),
      inventoryApi.getAgents(),
    ])
      .then(([it, vTypes, gRoles, rtypes, usdRate, agts]) => {
        // Defensive: strip any malformed tour-leader room entries (missing
        // capacity/quantity from legacy or partially-failed saves) so the
        // Overview summary never renders "undefined× Capacity undefined".
        const cleanedRooms = sanitizeTourLeaderRooms(it.tourLeaderRooms);
        setItinerary({ ...it, tourLeaderRooms: cleanedRooms });
        setVehicleTypes(vTypes);
        setGuideRoles(gRoles);
        setInventoryRoomTypes(rtypes);
        setNprPerUsd(usdRate ?? 134);
        setOpenDays({ 1: true });
        setAgents(agts);
      })
      .catch(() => {})
      .finally(() => { setLoading(false); setAgentsLoading(false); });
  }, [id]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); saveNow(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const saveNow = useCallback(async () => {
    const target = pendingRef.current ?? itinerary;
    if (!target || target.isLocked) return;
    setSaving(true); setSaveError(null);
    try {
      // Bake the ACTUAL computed price (same functions the on-screen pricing
      // breakdown/sheet use) onto every selection before it's persisted —
      // otherwise totalPrice/sellingPrice/totalNpr+totalUsd/room.nettPayable
      // stay at their placeholder 0 (or a stale value) and every downstream
      // consumer that reads them directly (Booking snapshot, Department
      // Dashboard, PDF fallback) drifts from what this itinerary actually
      // costs. See ResolvePricing#materializeDaysPricing.
      const selectedAgentNames = agents
        .filter(a => (target.selectedAgentIds ?? []).includes(a.id))
        .map(a => a.name);
      const materializedDays = materializeDaysPricing(target.days, target.groupSize, nprPerUsd, selectedAgentNames);

      const syncDayCount = syncDayCountRef.current;
      const updated = await itineraryApi.savePlan(target.id, {
        days: materializedDays,
        agentOverride: target.agentOverride ?? undefined,
        ...(syncDayCount ? { syncDayCount: true } : {}),
      });
      if (syncDayCount) syncDayCountRef.current = false;
      setItinerary(prev => prev
        ? {
            ...prev,
            days: updated.days,
            ...(syncDayCount
              ? {
                  numberOfDays: updated.numberOfDays,
                  totalDays: updated.totalDays,
                  totalNights: updated.totalNights,
                  endDate: updated.endDate,
                }
              : {}),
          }
        : prev);
      setIsDirty(false);
      setLastSaved(new Date());
      pendingRef.current = null;
    } catch (e: any) {
      setSaveError(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }, [itinerary, agents, nprPerUsd]);

  const handleLock = useCallback(async () => {
    if (!itinerary || !canUnlock) return;
    setLockBusy(true); setLockError(null);
    try {
      const updated = await itineraryApi.lock(itinerary.id);
      setItinerary(prev => prev ? { ...prev, ...updated } : prev);
    } catch (e: any) {
      setLockError(e?.response?.data?.message ?? e?.message ?? "Failed to verify & lock itinerary");
    } finally {
      setLockBusy(false);
    }
  }, [itinerary, canUnlock]);

  const handleUnlock = useCallback(async () => {
    if (!itinerary) return;
    setLockBusy(true); setLockError(null);
    try {
      const updated = await itineraryApi.unlock(itinerary.id);
      setItinerary(prev => prev ? { ...prev, ...updated } : prev);
    } catch (e: any) {
      setLockError(e?.response?.data?.message ?? e?.message ?? "Failed to unlock itinerary");
    } finally {
      setLockBusy(false);
    }
  }, [itinerary]);

  // "Request Verify & Lock" — the button Sales/the Travel Consultant sees
  // instead of an actionable Lock button (see LockControlBtn). Notifies
  // every Super Admin in-app + email; doesn't lock anything itself, so
  // `lockRequested` is purely a local "request sent" flag for this page
  // visit — it resets on reload since the backend doesn't persist it.
  const handleRequestLock = useCallback(async () => {
    if (!itinerary || canUnlock) return;
    setRequestLockBusy(true); setLockError(null);
    try {
      const result = await itineraryCommentApi.requestLock(itinerary.id);
      setLockRequested(true);
      setSendEmailNotice({
        type: "success",
        text: result.openIssueCount > 0
          ? `Verify & Lock requested — ${result.notifiedCount} reviewer${result.notifiedCount === 1 ? "" : "s"} notified. Note: ${result.openIssueCount} unresolved comment${result.openIssueCount === 1 ? "" : "s"} must be resolved before it can be locked.`
          : `Verify & Lock requested — ${result.notifiedCount} reviewer${result.notifiedCount === 1 ? "" : "s"} notified.`,
      });
    } catch (e: any) {
      setSendEmailNotice({ type: "error", text: e?.response?.data?.message ?? e?.message ?? "Failed to send Verify & Lock request" });
    } finally {
      setRequestLockBusy(false);
    }
  }, [itinerary, canUnlock]);

  // Reset the transient "request sent" flag whenever we land on a
  // different itinerary or it gets locked/unlocked from under us.
  useEffect(() => {
    setLockRequested(false);
  }, [itinerary?.id, itinerary?.isLocked]);

  // Auto-dismiss the send-email notice after a few seconds so it doesn't
  // linger indefinitely, without needing a full toast system on this page.
  useEffect(() => {
    if (!sendEmailNotice) return;
    const t = setTimeout(() => setSendEmailNotice(null), 5000);
    return () => clearTimeout(t);
  }, [sendEmailNotice]);

  const handleEmailSent = useCallback((sentTo: string[]) => {
    setSendEmailModalOpen(false);
    setSendEmailNotice({ type: "success", text: `Itinerary emailed to ${sentTo.join(", ")}` });
  }, []);

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary(prev => {
      if (!prev || prev.isLocked) return prev;
      const next = updater(prev);
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => saveNow(), 800);
  }, [saveNow]);

  const handleDayUpdate = useCallback((updatedDay: ItineraryDay) => {
    mutate(prev => {
      const replaced = prev.days.map(d => d.dayNumber === updatedDay.dayNumber ? updatedDay : d);

      // A hotel item on this day may just have been given a multi-day package
      // (e.g. 2N/3D). Package Day 1 stays on this day; the other package days
      // are added right after it, the later days move down, and the trip
      // length follows (lib/package-days.ts). Only this day is checked and an
      // already-expanded package is stamped, so nothing is added twice.
      const r = expandHotelPackageDays(replaced, { onlyDayNumbers: [updatedDay.dayNumber] });
      if (!r.changed) return { ...prev, days: replaced };
      if (r.added <= 0) return { ...prev, days: r.days as ItineraryDay[] };

      const count = r.days.length;
      syncDayCountRef.current = true;
      let endDate = prev.endDate;
      if (prev.startDate) {
        const start = new Date(`${prev.startDate}T00:00:00Z`);
        if (!isNaN(start.getTime())) {
          endDate = new Date(start.getTime() + Math.max(0, count - 1) * 86400000).toISOString().slice(0, 10);
        }
      }
      return {
        ...prev,
        days: r.days as ItineraryDay[],
        numberOfDays: count,
        totalDays: count,
        totalNights: count > 0 ? count - 1 : 0,
        endDate,
      };
    });
  }, [mutate]);

  const handleDayReorder = useCallback((fromDayNumber: number, toDayNumber: number) => {
    if (fromDayNumber === toDayNumber) return;
    mutate(prev => {
      const days = [...prev.days];
      const fi = days.findIndex(d => d.dayNumber === fromDayNumber);
      const ti = days.findIndex(d => d.dayNumber === toDayNumber);
      if (fi < 0 || ti < 0) return prev;
      const [moved] = days.splice(fi, 1);
      days.splice(ti, 0, moved);
      return { ...prev, days: days.map((d, i) => ({ ...d, dayNumber: i + 1 })) };
    });
  }, [mutate]);

  // Deletes one specific day (as opposed to the numberOfDays stepper, which
  // only ever trims/adds at the END of the list). Goes straight to the
  // dedicated /days/:dayNumber endpoint and replaces the whole itinerary
  // with what the backend returns (it already has the days renumbered and
  // numberOfDays/totalDays/totalNights/endDate recalculated) rather than
  // going through mutate()/mutateHeader() — those two share one debounce
  // timer and would race each other here, since a delete touches both the
  // days array and several header fields at once.
  const handleDeleteDay = useCallback(async (dayNumber: number) => {
    if (!itinerary || itinerary.isLocked || deletingDay !== null) return;
    setDeletingDay(dayNumber);
    setDeleteDayError(null);
    try {
      const updated = await itineraryApi.deleteDay(itinerary.id, dayNumber);
      // Any pending auto-save from an edit made just before the delete is
      // now stale (it still refers to the old day numbering) — drop it so
      // it can't clobber the fresh, already-saved state a moment later.
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      pendingRef.current = null;
      setIsDirty(false);
      setItinerary(updated);
      setOpenDays({ 1: true });
      setActiveDay(1);
    } catch (e: any) {
      setDeleteDayError(e?.response?.data?.message ?? e?.message ?? `Failed to delete Day ${dayNumber}`);
    } finally {
      setDeletingDay(null);
    }
  }, [itinerary, deletingDay]);

  const mutateHeader = useCallback((patch: Partial<Itinerary>) => {
    setItinerary(prev => {
      if (!prev || prev.isLocked) return prev;
      const next = { ...prev, ...patch };
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      const target = pendingRef.current;
      if (!target) return;
      setSaving(true); setSaveError(null);
      try {
        await itineraryApi.update(target.id, {
          title:            target.title,
          destination:      target.destination ?? undefined,
          numberOfDays:     target.numberOfDays,
          groupSize:        target.groupSize,
          status:           target.status,
          hasAgentPricing:  target.hasAgentPricing,
          selectedAgentIds: target.selectedAgentIds ?? [],
          startDate:        target.startDate ?? undefined,
          endDate:          target.endDate ?? undefined,
          notes:            target.notes ?? undefined,
          hasTourLeader:    target.hasTourLeader ?? false,
          tourLeaderCount:  target.tourLeaderCount ?? 0,
          tourLeaderRooms:  target.tourLeaderRooms ?? [],
          hasMarkup:        target.hasMarkup ?? false,
          markupPercent:    target.markupPercent ?? null,
        });
        setIsDirty(false);
        setLastSaved(new Date());
        pendingRef.current = null;
      } catch (e: any) {
        setSaveError(e?.message ?? "Save failed");
      } finally {
        setSaving(false);
      }
    }, 800);
  }, []);

  const scrollToDay = useCallback((num: number) => {
    setActiveDay(num);
    setOpenDays(prev => ({ ...prev, [num]: true }));
    setTimeout(() => dayRefs.current[num]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);

  // Deep link from a notification / My Tasks, e.g. a Partner Inbound margin request:
  //   /itinerary/plan/<id>?day=3&item=<instanceKey>&marginRequest=<requestId>
  // Opens that day's accordion and expands + outlines the item. Read once, after the
  // itinerary has loaded (window.location, so no Suspense boundary is needed).
  const [deepLink, setDeepLink] = useState<{ day: number; item: string | null } | null>(null);
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (deepLinkHandled.current || loading || !itinerary) return;
    deepLinkHandled.current = true;
    try {
      const q = new URLSearchParams(window.location.search);
      const day = Number(q.get("day"));
      if (!Number.isInteger(day) || day < 1) return;
      setSection("itinerary");
      setDeepLink({ day, item: q.get("item") });
      scrollToDay(day);
    } catch { /* a malformed link just opens the itinerary normally */ }
  }, [loading, itinerary, scrollToDay]);

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={32} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading itinerary…</p>
      </div>
    </div>
  );

  if (!itinerary) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#64748B", fontSize: 14, marginBottom: 12 }}>Itinerary not found.</p>
        <button onClick={() => router.push("/itinerary/all")} style={{ color: "#3B82F6", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  const days = itinerary.days ?? [];

  return (
    <Can
      permission="itinerary.edit"
      fallback={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
          <AccessDeniedFallback mode="inline" action="edit this itinerary plan" />
        </div>
      }
    >
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", background: "#F8FAFC", color: "#0F172A" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>

      {itinerary.isLocked && (
        <LockedBanner itinerary={itinerary} canUnlock={canUnlock} unlocking={lockBusy} onUnlock={handleUnlock} />
      )}
      {lockError && (
        <div style={{ padding: "8px 16px", background: "#FEF2F2", borderBottom: "1px solid #FECACA", color: "#991B1B", fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
          {lockError}
        </div>
      )}
      {deleteDayError && (
        <div style={{ padding: "8px 16px", background: "#FEF2F2", borderBottom: "1px solid #FECACA", color: "#991B1B", fontSize: 12, fontWeight: 600, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span>{deleteDayError}</span>
          <button onClick={() => setDeleteDayError(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#991B1B", display: "flex", padding: 0 }}>
            <X size={13} />
          </button>
        </div>
      )}

    <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>

      {sendEmailNotice && (
        <div
          role="status"
          style={{
            position: "fixed", top: 16, right: 16, zIndex: 200,
            display: "flex", alignItems: "flex-start", gap: 8,
            maxWidth: 360, padding: "10px 12px", borderRadius: 10,
            background: sendEmailNotice.type === "success" ? "#F0FDF4" : "#FEF2F2",
            border: `1px solid ${sendEmailNotice.type === "success" ? "#86EFAC" : "#FECACA"}`,
            boxShadow: "0 4px 16px rgba(0,0,0,0.08)",
          }}
        >
          {sendEmailNotice.type === "success"
            ? <CheckCircle size={15} color="#16A34A" style={{ flexShrink: 0, marginTop: 1 }} />
            : <AlertTriangle size={15} color="#DC2626" style={{ flexShrink: 0, marginTop: 1 }} />}
          <span style={{ fontSize: 12, fontWeight: 500, color: sendEmailNotice.type === "success" ? "#166534" : "#991B1B", lineHeight: 1.4 }}>
            {sendEmailNotice.text}
          </span>
          <button
            onClick={() => setSendEmailNotice(null)}
            style={{ background: "none", border: "none", cursor: "pointer", color: sendEmailNotice.type === "success" ? "#16A34A" : "#DC2626", padding: 0, marginLeft: 2, flexShrink: 0 }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {sendEmailModalOpen && itinerary && (
        <SendEmailModal
          itineraryId={itinerary.id}
          itineraryTitle={itinerary.title}
          onClose={() => setSendEmailModalOpen(false)}
          onSent={handleEmailSent}
        />
      )}

      {/* ─── LEFT SIDEBAR ─── */}
      <aside style={{ width: 240, flexShrink: 0, background: "#fff", borderRight: "1px solid #F1F5F9", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
        <div style={{ padding: "16px 16px 12px", borderBottom: "1px solid #F8FAFC" }}>
          <button onClick={() => router.push("/itinerary/all")} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontSize: 12, fontWeight: 500, marginBottom: 14, padding: 0 }}>
            <ArrowLeft size={14} /> All Itineraries
          </button>

          {/* Info card */}
          <div style={{ background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%)", borderRadius: 14, padding: 14, color: "#fff", position: "relative" }}>
            {!itinerary.isLocked && (
              <button
                onClick={() => setSidebarEditing(v => !v)}
                style={{ position: "absolute", top: 10, right: 10, background: sidebarEditing ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.08)", border: "none", borderRadius: 7, cursor: "pointer", color: "#fff", width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", transition: "background 0.15s" }}
                title={sidebarEditing ? "Done editing" : "Edit details"}
              >
                {sidebarEditing ? <Check size={12} /> : <Edit3 size={12} />}
              </button>
            )}
            {itinerary.isLocked && (
              <div style={{ position: "absolute", top: 10, right: 10, background: "rgba(255,255,255,0.1)", borderRadius: 7, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center" }} title="Verified & Locked">
                <Lock size={12} color="#FCD34D" />
              </div>
            )}

            {!sidebarEditing || itinerary.isLocked ? (
              <>
                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8, lineHeight: 1.3, wordBreak: "break-word", paddingRight: 28 }}>{itinerary.title}</div>
                {itinerary.destination && (
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", marginBottom: 6, display: "flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={10} /> {itinerary.destination}
                  </div>
                )}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                  <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <BarChart2 size={9} /> {itinerary.numberOfDays}D
                  </span>
                  <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <Users size={9} /> {itinerary.groupSize} PAX
                  </span>
                  <span style={{ fontSize: 10, background: gitFitType === "GIT" ? "rgba(34,197,94,0.2)" : "rgba(251,191,36,0.2)", color: gitFitType === "GIT" ? "#86EFAC" : "#FCD34D", borderRadius: 6, padding: "3px 7px" }}>
                    {gitFitType}
                  </span>
                  {(itinerary.selectedAgentIds ?? []).length > 0 && (
                    <span style={{ fontSize: 10, background: "rgba(34,197,94,0.2)", color: "#86EFAC", borderRadius: 6, padding: "3px 7px" }}>
                      {(itinerary.selectedAgentIds ?? []).length} Agent{(itinerary.selectedAgentIds ?? []).length > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
                <StatusPill status={(itinerary.status ?? "draft") as StatusKey} />
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingRight: 28 }}>
                <div>
                  <div style={sidebarLabelStyle}>Trip Name</div>
                  <input value={itinerary.title} onChange={e => mutateHeader({ title: e.target.value })} style={sidebarInputStyle} placeholder="Trip name…" />
                </div>
                <div>
                  <div style={sidebarLabelStyle}>Destination</div>
                  <input value={itinerary.destination ?? ""} onChange={e => mutateHeader({ destination: e.target.value || null })} style={sidebarInputStyle} placeholder="e.g. Nepal…" />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div>
                    <div style={sidebarLabelStyle}>Days</div>
                    <div style={sidebarStepperWrap}>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ numberOfDays: Math.max(1, itinerary.numberOfDays - 1) })}>−</button>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#fff", minWidth: 20, textAlign: "center" }}>{itinerary.numberOfDays}</span>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ numberOfDays: itinerary.numberOfDays + 1 })}>+</button>
                    </div>
                  </div>
                  <div>
                    <div style={sidebarLabelStyle}>PAX</div>
                    <div style={sidebarStepperWrap}>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ groupSize: Math.max(1, itinerary.groupSize - 1) })}>−</button>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#fff", minWidth: 20, textAlign: "center" }}>{itinerary.groupSize}</span>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ groupSize: itinerary.groupSize + 1 })}>+</button>
                    </div>
                  </div>
                </div>
                <div>
                  <div style={sidebarLabelStyle}>Status</div>
                  <div style={{ display: "flex", gap: 5 }}>
                    {(["draft", "confirmed", "cancelled"] as StatusKey[]).map(s => {
                      const m = STATUS_META[s];
                      const active = itinerary.status === s;
                      return (
                        <button key={s} onClick={() => mutateHeader({ status: s })} style={{ flex: 1, padding: "5px 0", borderRadius: 7, border: "none", background: active ? m.bg : "rgba(255,255,255,0.08)", color: active ? m.text : "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: active ? 700 : 500, cursor: "pointer", transition: "all 0.15s" }}>
                          {s.charAt(0).toUpperCase() + s.slice(1)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div style={sidebarLabelStyle}>Agents</div>
                  <SidebarAgentSelect agents={agents} loading={agentsLoading} selectedIds={itinerary.selectedAgentIds ?? []} onChange={ids => mutateHeader({ selectedAgentIds: ids, hasAgentPricing: ids.length > 0 })} />
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: "10px 12px", borderBottom: "1px solid #F8FAFC" }}>
          {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
            <button key={sid} onClick={() => goToSection(sid)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: 8, border: "none", background: section === sid ? "#EFF6FF" : "none", cursor: "pointer", fontSize: 13, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#1D4ED8" : "#64748B", marginBottom: 1, textAlign: "left" }}>
              <Icon size={15} /> {label}
            </button>
          ))}
          <SendEmailButton
            sending={false}
            onOpen={() => setSendEmailModalOpen(true)}
          />
        </div>

        {/* Day nav */}
        <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px" }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#CBD5E1", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>Day Navigation</div>
          {days.map(day => (
            <button
              key={day.dayNumber}
              onClick={() => { setSection("itinerary"); scrollToDay(day.dayNumber); }}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 10, border: "none", background: activeDay === day.dayNumber ? "#EFF6FF" : "none", cursor: "pointer", textAlign: "left", marginBottom: 1 }}
              onMouseEnter={e => { if (activeDay !== day.dayNumber) e.currentTarget.style.background = "#F8FAFC"; }}
              onMouseLeave={e => { if (activeDay !== day.dayNumber) e.currentTarget.style.background = "none"; }}
            >
              <div style={{ width: 26, height: 26, borderRadius: 8, background: activeDay === day.dayNumber ? DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length].accent : "#F1F5F9", color: activeDay === day.dayNumber ? "#fff" : "#64748B", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>
                {day.dayNumber}
              </div>
              <span style={{ fontSize: 12, fontWeight: activeDay === day.dayNumber ? 700 : 500, color: activeDay === day.dayNumber ? "#1D4ED8" : "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {day.title || `Day ${day.dayNumber}`}
              </span>
            </button>
          ))}
        </div>

        {/* Save + Proceed */}
        <div style={{ padding: "12px 14px", borderTop: "1px solid #F1F5F9" }}>
          <SaveBtn saving={saving} isDirty={isDirty} lastSaved={lastSaved} saveError={saveError} onSave={saveNow} />
          <LockControlBtn
            isLocked={!!itinerary.isLocked}
            canUnlock={canUnlock}
            busy={lockBusy}
            onLock={handleLock}
            onUnlock={handleUnlock}
            requestBusy={requestLockBusy}
            requested={lockRequested}
            onRequestLock={handleRequestLock}
          />
          <button
            onClick={() => router.push(`/itinerary/pricing/${itinerary.id}`)}
            style={{ width: "100%", height: 38, marginTop: 8, borderRadius: 10, border: "none", background: "#EFF6FF", color: "#1D4ED8", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            onMouseEnter={e => { e.currentTarget.style.background = "#DBEAFE"; }}
            onMouseLeave={e => { e.currentTarget.style.background = "#EFF6FF"; }}
          >
            Proceed to Pricing <ArrowRight size={13} />
          </button>
          {/* Proceed to Booking is only meaningful once an HOD has reviewed
              and "Verified & Locked" this itinerary (itinerary.isLocked) —
              a booking must never be started from a draft that could still
              change under it. Disabled (not hidden) so it's clear the
              action exists but isn't available yet, with a tooltip
              explaining why; the backend also rejects the create call
              server-side (see BookingsService#createFromItinerary) so this
              is UI convenience, not the only guard. */}
          <button
            onClick={() => itinerary.isLocked && router.push(`/bookings/new/${itinerary.id}`)}
            disabled={!itinerary.isLocked}
            title={itinerary.isLocked ? undefined : "Ask an admin, sales manager or super admin to Verify & Lock this itinerary before proceeding to booking"}
            style={{
              width: "100%", height: 38, marginTop: 8, borderRadius: 10, border: "none",
              background: itinerary.isLocked ? "#16A34A" : "#F1F5F9",
              color: itinerary.isLocked ? "#fff" : "#94A3B8",
              fontSize: 12, fontWeight: 700,
              cursor: itinerary.isLocked ? "pointer" : "not-allowed",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            }}
            onMouseEnter={e => { if (itinerary.isLocked) e.currentTarget.style.background = "#15803D"; }}
            onMouseLeave={e => { if (itinerary.isLocked) e.currentTarget.style.background = "#16A34A"; }}
          >
            {itinerary.isLocked ? (
              <>Proceed to Booking <ArrowRight size={13} /></>
            ) : (
              <><Lock size={12} /> Verify &amp; Lock to Book</>
            )}
          </button>
          {!itinerary.isLocked && (
            <p style={{ fontSize: 10, color: "#94A3B8", textAlign: "center", marginTop: 6 }}>
              Booking unlocks once this itinerary is Verified &amp; Locked
            </p>
          )}
          {saveError && <p style={{ fontSize: 11, color: "#EF4444", textAlign: "center", marginTop: 6 }}>{saveError}</p>}
          {isDirty && !saving && <p style={{ fontSize: 10, color: "#F59E0B", textAlign: "center", marginTop: 6, fontWeight: 600 }}>Unsaved changes · ⌘S</p>}
          {lastSaved && !isDirty && <p style={{ fontSize: 10, color: "#94A3B8", textAlign: "center", marginTop: 6 }}>Saved {lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
        </div>
      </aside>

      {/* ─── CENTER ─── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <header style={{ height: 56, flexShrink: 0, background: "#fff", borderBottom: "1px solid #F1F5F9", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px" }}>
          <nav style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#94A3B8" }}>
            <button onClick={() => router.push("/itinerary/all")} style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontWeight: 500, fontSize: 12 }}>Itineraries</button>
            <ChevronRight size={13} />
            <span style={{ fontWeight: 600, color: "#475569", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{itinerary.title}</span>
            <ChevronRight size={13} />
            <span style={{ fontWeight: 700, color: "#0F172A", textTransform: "capitalize" }}>{section}</span>
          </nav>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", background: "#F8FAFC", borderRadius: 10, padding: 3, gap: 2 }}>
              {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
                <button key={sid} onClick={() => goToSection(sid)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: section === sid ? "#fff" : "none", boxShadow: section === sid ? "0 1px 4px rgba(0,0,0,0.08)" : "none", cursor: "pointer", fontSize: 12, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#0F172A" : "#64748B" }}>
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            <div style={{ width: 1, height: 20, background: "#F1F5F9" }} />
            <SendEmailButton
              sending={false}
              onOpen={() => setSendEmailModalOpen(true)}
              compact
            />
          </div>
        </header>

        <div style={{ flex: 1, overflowY: "auto" }}>
          <div
            style={{
              maxWidth: 800, margin: "0 auto", padding: "28px 32px",
              // Locked itineraries are read-only in the UI as a visual/UX
              // guard — the server still enforces this independently via
              // assertNotLocked() on every mutating endpoint, so this is
              // belt-and-suspenders rather than the actual security boundary.
              pointerEvents: itinerary.isLocked ? "none" : "auto",
              opacity: itinerary.isLocked ? 0.6 : 1,
            }}
          >

            {/* ── ITINERARY ── */}
            {section === "itinerary" && (
              <>
                <div style={{ marginBottom: 24 }}>
                  <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Itinerary Plan</h1>
                  <div style={{ fontSize: 13, color: "#64748B", display: "flex", alignItems: "center", gap: 10 }}>
                    <span>{itinerary.numberOfDays} day{itinerary.numberOfDays !== 1 ? "s" : ""}</span>
                    <span>·</span><span>{itinerary.groupSize} travelers</span>
                    <span>·</span>
                    <span style={{ fontWeight: 700, color: gitFitType === "GIT" ? "#16A34A" : "#D97706" }}>{gitFitType}</span>
                    {itinerary.hasAgentPricing && <><span>·</span><span>Agent pricing</span></>}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
                  {[
                    { label: "Total Days",   value: String(itinerary.numberOfDays), Icon: Calendar,  color: "#3B82F6" },
                    { label: "PAX",          value: String(itinerary.groupSize),    Icon: Users,     color: "#8B5CF6" },
                    { label: "Days Planned", value: String(days.filter(d =>
                      ((d.hotelSelections?.filter(h => h.vendorId)?.length ?? 0)
                        + (d.transportSelections?.filter(t => t.vendorId)?.length ?? 0)
                        + (d.airlineSelections?.filter(a => a.vendorId)?.length ?? 0)
                        + (d.guideSelections?.filter(g => g.serviceId)?.length ?? 0)
                        + (d.permitSelections?.filter(p => p.serviceId)?.length ?? 0)
                        + (d.activitySelections?.filter(a => a.activityId)?.length ?? 0)) > 0
                    ).length), Icon: MapPin, color: "#10B981" },
                  ].map(({ label, value, Icon, color }) => (
                    <div key={label} style={{ background: "#fff", borderRadius: 14, padding: "14px 16px", border: "1px solid #F1F5F9" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
                        <div style={{ width: 28, height: 28, borderRadius: 8, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Icon size={13} color={color} />
                        </div>
                      </div>
                      <div style={{ fontSize: 20, fontWeight: 800, color: "#0F172A" }}>{value}</div>
                    </div>
                  ))}
                </div>

                {days.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16 }}>
                    <LayoutList size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
                    <div style={{ fontSize: 15, fontWeight: 600, color: "#64748B" }}>No days yet</div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>Go back and set the number of days first.</div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {days.map(day => (
                      <DayAccordion
                        key={day.dayNumber}
                        day={day}
                        itinerary={itinerary}
                        isOpen={!!openDays[day.dayNumber]}
                        isActive={activeDay === day.dayNumber}
                        onToggle={() => setOpenDays(prev => ({ ...prev, [day.dayNumber]: !prev[day.dayNumber] }))}
                        onActivate={() => setActiveDay(day.dayNumber)}
                        onUpdateDay={handleDayUpdate}
                        onReorderDay={handleDayReorder}
                        vehicleTypes={vehicleTypes}
                        guideRoles={guideRoles}
                        gitFitType={gitFitType}
                        inventoryRoomTypes={inventoryRoomTypes}
                        dragDayRef={dragDayRef}
                        dayWrapRef={dayRefs}
                        nprPerUsd={nprPerUsd}
                        selectedAgentNames={agents
                          .filter(a => (itinerary.selectedAgentIds ?? []).includes(a.id))
                          .map(a => a.name)}
                        canDelete={canDeleteDay && !itinerary.isLocked && days.length > 1 && deletingDay === null}
                        onDeleteDay={handleDeleteDay}
                        enableItemSearch
                        focusItemKey={deepLink?.day === day.dayNumber ? deepLink.item : null}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── OVERVIEW ── */}
            {section === "overview" && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Overview</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>Edit trip details — changes save automatically.</p>

                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <OverviewField label="Trip Name">
                    <input value={itinerary.title} onChange={e => mutateHeader({ title: e.target.value })} style={fieldInputStyle} placeholder="Enter trip name…" />
                  </OverviewField>

                  <OverviewField label="Destination">
                    <input value={itinerary.destination ?? ""} onChange={e => mutateHeader({ destination: e.target.value || null })} style={fieldInputStyle} placeholder="e.g. Nepal, Tibet…" />
                  </OverviewField>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <OverviewField label="Start Date">
                      <input type="date" value={itinerary.startDate ?? ""} onChange={e => mutateHeader({ startDate: e.target.value || null })} style={fieldInputStyle} />
                    </OverviewField>
                    <OverviewField label="End Date">
                      <input type="date" value={itinerary.endDate ?? ""} onChange={e => mutateHeader({ endDate: e.target.value || null })} style={fieldInputStyle} />
                    </OverviewField>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <OverviewField label="Group Size (PAX)">
                      <div style={stepperStyle.wrap}>
                        <button style={stepperStyle.btn} onClick={() => mutateHeader({ groupSize: Math.max(1, itinerary.groupSize - 1) })}>−</button>
                        <input type="number" min={1} value={itinerary.groupSize} onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v >= 1) mutateHeader({ groupSize: v }); }} style={{ ...fieldInputStyle, textAlign: "center", width: 60, fontWeight: 700, fontSize: 16 }} />
                        <button style={stepperStyle.btn} onClick={() => mutateHeader({ groupSize: itinerary.groupSize + 1 })}>+</button>
                      </div>
                    </OverviewField>
                    <OverviewField label="Number of Days">
                      <div style={stepperStyle.wrap}>
                        <button style={stepperStyle.btn} onClick={() => mutateHeader({ numberOfDays: Math.max(1, itinerary.numberOfDays - 1) })}>−</button>
                        <input type="number" min={1} value={itinerary.numberOfDays} onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v >= 1) mutateHeader({ numberOfDays: v }); }} style={{ ...fieldInputStyle, textAlign: "center", width: 60, fontWeight: 700, fontSize: 16 }} />
                        <button style={stepperStyle.btn} onClick={() => mutateHeader({ numberOfDays: itinerary.numberOfDays + 1 })}>+</button>
                      </div>
                    </OverviewField>
                  </div>

                  <OverviewField label="Status">
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["draft", "confirmed", "cancelled"] as StatusKey[]).map(s => {
                        const m = STATUS_META[s];
                        const active = itinerary.status === s;
                        return (
                          <button key={s} onClick={() => mutateHeader({ status: s })} style={{ flex: 1, padding: "8px 0", borderRadius: 10, border: active ? `2px solid ${m.dot}` : "1.5px solid #F1F5F9", background: active ? m.bg : "#FAFAFA", color: active ? m.text : "#94A3B8", fontSize: 12, fontWeight: active ? 700 : 500, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, transition: "all 0.15s" }}>
                            <span style={{ width: 7, height: 7, borderRadius: "50%", background: active ? m.dot : "#CBD5E1", display: "inline-block" }} />
                            {s.charAt(0).toUpperCase() + s.slice(1)}
                          </button>
                        );
                      })}
                    </div>
                  </OverviewField>

                  <OverviewField label="Pricing Type">
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["fit", "git"] as const).map(t => {
                        const active = (itinerary.gitFitType ?? "fit") === t;
                        const colors = t === "git"
                          ? { bg: "#F0FDF4", border: "#22C55E", text: "#16A34A" }
                          : { bg: "#FFF7ED", border: "#F97316", text: "#EA580C" };
                        return (
                          <button key={t} onClick={() => mutateHeader({ gitFitType: t })} style={{ flex: 1, padding: "8px 0", borderRadius: 10, border: active ? `2px solid ${colors.border}` : "1.5px solid #F1F5F9", background: active ? colors.bg : "#FAFAFA", color: active ? colors.text : "#94A3B8", fontSize: 13, fontWeight: active ? 700 : 500, cursor: "pointer", transition: "all 0.15s" }}>
                            {t.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  </OverviewField>

                  <OverviewField label="Tour Leader">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ width: 30, height: 30, borderRadius: 9, background: "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <UserCog size={15} color="#4F46E5" />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>Include Tour Leader</div>
                          <div style={{ fontSize: 11, color: "#94A3B8" }}>Adds tour leader hotel &amp; transport costing</div>
                        </div>
                      </div>
                      <TourLeaderToggle
                        checked={!!itinerary.hasTourLeader}
                        onChange={(v) => {
                          if (v) {
                            mutateHeader({
                              hasTourLeader: true,
                              tourLeaderCount: itinerary.tourLeaderCount && itinerary.tourLeaderCount > 0 ? itinerary.tourLeaderCount : 1,
                            });
                            // Prompt for room config right away if none is set yet
                            if (!itinerary.tourLeaderRooms?.length) setTourLeaderModalOpen(true);
                          } else {
                            mutateHeader({ hasTourLeader: false });
                          }
                        }}
                      />
                    </div>

                    {itinerary.hasTourLeader && (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #F1F5F9" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: "#64748B" }}>No. of Tour Leaders</div>
                          <div style={stepperStyle.wrap}>
                            <button
                              style={stepperStyle.btn}
                              onClick={() => mutateHeader({ tourLeaderCount: Math.max(1, (itinerary.tourLeaderCount ?? 1) - 1) })}
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={itinerary.tourLeaderCount ?? 1}
                              onChange={(e) => {
                                const v = parseInt(e.target.value, 10);
                                if (!isNaN(v) && v >= 1) mutateHeader({ tourLeaderCount: v });
                              }}
                              style={{ ...fieldInputStyle, textAlign: "center", width: 56, fontWeight: 700, fontSize: 15 }}
                            />
                            <button
                              style={stepperStyle.btn}
                              onClick={() => mutateHeader({ tourLeaderCount: (itinerary.tourLeaderCount ?? 1) + 1 })}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <button
                          onClick={() => setTourLeaderModalOpen(true)}
                          style={{
                            marginTop: 10, width: "100%", textAlign: "left", padding: "9px 12px",
                            borderRadius: 9, border: "1px solid #E2E8F0", background: "#F8FAFC",
                            cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between",
                          }}
                        >
                          <span style={{ fontSize: 12, color: (itinerary.tourLeaderRooms?.length ?? 0) > 0 ? "#334155" : "#94A3B8", fontWeight: 500 }}>
                            {sanitizeTourLeaderRooms(itinerary.tourLeaderRooms).length > 0
                              ? sanitizeTourLeaderRooms(itinerary.tourLeaderRooms)
                                  .map(r => `${r.quantity}× ${r.roomTypeName || `Capacity ${r.capacity}`}`)
                                  .join(" + ")
                              : "Set room type for tour leader…"}
                          </span>
                          <Edit3 size={12} color="#94A3B8" />
                        </button>
                      </div>
                    )}
                  </OverviewField>

                  <OverviewField label="Markup">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>Apply Markup to Quote</div>
                        <div style={{ fontSize: 11, color: "#94A3B8" }}>Adds a % on top of the Quote to get the Selling Price</div>
                      </div>
                      <TourLeaderToggle
                        checked={!!itinerary.hasMarkup}
                        onChange={(v) => mutateHeader({ hasMarkup: v })}
                      />
                    </div>

                    {itinerary.hasMarkup && (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #F1F5F9", display: "flex", alignItems: "center", gap: 8 }}>
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          value={itinerary.markupPercent ?? ""}
                          onChange={e => {
                            const raw = e.target.value;
                            const v = raw === "" ? null : parseFloat(raw);
                            mutateHeader({ markupPercent: v !== null && isNaN(v) ? null : v });
                          }}
                          placeholder="e.g. 10"
                          style={{ ...fieldInputStyle, width: 110, fontWeight: 700 }}
                        />
                        <span style={{ fontSize: 13, color: "#64748B", fontWeight: 600 }}>%</span>
                      </div>
                    )}
                  </OverviewField>

                  <OverviewField label="Agents">
                    <OverviewAgentSelect agents={agents} loading={agentsLoading} selectedIds={itinerary.selectedAgentIds ?? []} onChange={ids => mutateHeader({ selectedAgentIds: ids, hasAgentPricing: ids.length > 0 })} />
                  </OverviewField>

                  <OverviewField label="Notes">
                    <textarea value={itinerary.notes ?? ""} onChange={e => mutateHeader({ notes: e.target.value || null })} rows={3} placeholder="Internal notes about this itinerary…" style={{ ...fieldInputStyle, resize: "vertical", lineHeight: 1.5, fontFamily: "inherit" }} />
                  </OverviewField>
                </div>

                {tourLeaderModalOpen && (
                  <TourLeaderRoomModal
                    inventoryRoomTypes={inventoryRoomTypes}
                    hotelCapacityTiers={tourLeaderHotelCapacityTiers}
                    tourLeaderCount={itinerary.tourLeaderCount ?? 1}
                    initialRooms={itinerary.tourLeaderRooms ?? []}
                    onClose={() => setTourLeaderModalOpen(false)}
                    onSave={(rooms) => {
                      mutateHeader({ tourLeaderRooms: rooms });
                      setTourLeaderModalOpen(false);
                    }}
                  />
                )}
              </div>
            )}

          </div>
        </div>
      </div>

      {/* ─── RIGHT SIDEBAR ─── */}
      {section === "itinerary" && (
        <RightPanel
          itineraryId={itinerary.id}
          days={days}
          activeDay={activeDay}
          onJumpToDay={scrollToDay}
        />
      )}
    </div>
    </div>
    </Can>
  );
}