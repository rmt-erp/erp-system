"use client";

/**
 * Plan Itinerary Page — three-panel layout
 *
 * Left  Panel: Overview (vendors/services preview) + Section nav (Overview / Itinerary / Pricing)
 * Center Panel: Day-by-day accordion itinerary builder
 * Right  Panel: Sticky day-summary sidebar + active-day highlight
 */

import {
  useEffect, useState, useCallback, useRef, useMemo,
} from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Globe, LayoutList, Receipt,
  CheckCircle, AlertCircle, ChevronDown, ChevronRight,
  MapPin, Users, BarChart2, UserCheck, Edit3, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { DayAccordion } from "../../components/DayAccordion";
import { OverviewPanel } from "../../components/OverviewPanel";
import { PricingTable } from "../../components/PricingTable";
import { computePricingBreakdown } from "../../components/PricingUtils";

// ── Types ──────────────────────────────────────────────────────────────────────

type LeftSection = "overview" | "itinerary" | "pricing";

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { bg: string; text: string; dot: string }> = {
  draft:     { bg: "bg-slate-100",   text: "text-slate-600",   dot: "bg-slate-400"   },
  confirmed: { bg: "bg-emerald-50",  text: "text-emerald-700", dot: "bg-emerald-500" },
  cancelled: { bg: "bg-red-50",      text: "text-red-700",     dot: "bg-red-500"     },
};

// ── Left section nav items ─────────────────────────────────────────────────────

const NAV_ITEMS: { id: LeftSection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview",  label: "Overview",  Icon: Globe       },
  { id: "itinerary", label: "Itinerary", Icon: LayoutList  },
  { id: "pricing",   label: "Pricing",   Icon: Receipt     },
];

// ── Status dropdown ────────────────────────────────────────────────────────────

function StatusDropdown({
  status,
  onChange,
}: {
  status: Itinerary["status"];
  onChange: (s: Itinerary["status"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[status] ?? STATUS_META.draft;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl",
          meta.bg,
          meta.text,
        )}
      >
        <span className={cn("w-1.5 h-1.5 rounded-full", meta.dot)} />
        {status}
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1.5 z-20 w-36 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden py-1">
            {(["draft", "confirmed", "cancelled"] as const).map((opt) => {
              const m = STATUS_META[opt];
              return (
                <button
                  key={opt}
                  onClick={() => { onChange(opt); setOpen(false); }}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2 text-[12px] font-semibold hover:bg-slate-50 transition-colors",
                    m.text,
                    status === opt && "bg-slate-50",
                  )}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full", m.dot)} />
                  {opt.charAt(0).toUpperCase() + opt.slice(1)}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ── Right panel: day summary item ─────────────────────────────────────────────

function DaySummaryItem({
  day,
  isActive,
  onClick,
}: {
  day: ItineraryDay;
  isActive: boolean;
  onClick: () => void;
}) {
  const selectionCount =
    (day.hotelSelections?.length ?? 0) +
    (day.transportSelections?.length ?? 0) +
    (day.airlineSelections?.length ?? 0) +
    (day.guideSelections?.length ?? 0) +
    (day.permitSelections?.length ?? 0) +
    (day.activitySelections?.length ?? 0);

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all group",
        isActive
          ? "bg-blue-600 text-white shadow-sm"
          : "hover:bg-slate-100 text-slate-600",
      )}
    >
      {/* Day number badge */}
      <div
        className={cn(
          "w-8 h-8 rounded-lg flex items-center justify-center text-[12px] font-bold shrink-0",
          isActive ? "bg-white/20 text-white" : "bg-slate-200 text-slate-600",
        )}
      >
        {day.dayNumber}
      </div>

      {/* Day title + count */}
      <div className="flex-1 min-w-0">
        <p
          className={cn(
            "text-[12px] font-semibold truncate",
            isActive ? "text-white" : "text-slate-700",
          )}
        >
          {day.title || `Day ${day.dayNumber}`}
        </p>
        {selectionCount > 0 && (
          <p
            className={cn(
              "text-[10px] mt-0.5",
              isActive ? "text-blue-200" : "text-slate-400",
            )}
          >
            {selectionCount} item{selectionCount !== 1 ? "s" : ""}
          </p>
        )}
      </div>

      {/* Active chevron */}
      {isActive && (
        <ChevronRight className="w-3.5 h-3.5 text-white/60 shrink-0" />
      )}
    </button>
  );
}

// ── Pricing summary badges ─────────────────────────────────────────────────────

function PricingBadge({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex-1 rounded-xl border border-slate-200 bg-white p-3 text-center">
      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">{label}</p>
      <p className="text-[14px] font-bold text-slate-900">{value}</p>
      {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Save indicator ─────────────────────────────────────────────────────────────

function SaveIndicator({
  saving,
  isDirty,
  lastSaved,
  saveError,
  onSave,
}: {
  saving: boolean;
  isDirty: boolean;
  lastSaved: Date | null;
  saveError: string | null;
  onSave: () => void;
}) {
  if (saving) {
    return (
      <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Saving…
      </div>
    );
  }
  if (saveError) {
    return (
      <div className="flex items-center gap-1.5 text-[12px] text-red-500">
        <AlertCircle className="w-3.5 h-3.5" />
        {saveError}
      </div>
    );
  }
  if (isDirty) {
    return (
      <button
        onClick={onSave}
        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-[12px] font-semibold transition-all"
      >
        <Save className="w-3.5 h-3.5" />
        Save
      </button>
    );
  }
  if (lastSaved) {
    return (
      <div className="flex items-center gap-1.5 text-[12px] text-emerald-600">
        <CheckCircle className="w-3.5 h-3.5" />
        Saved
      </div>
    );
  }
  return null;
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function PlanItineraryPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isDirty, setIsDirty]     = useState(false);
  const [section, setSection]     = useState<LeftSection>("itinerary");
  const [activeDayNum, setActiveDayNum] = useState<number>(1);

  // Open/closed state per day accordion (dayNumber → boolean)
  const [openDays, setOpenDays] = useState<Record<number, boolean>>({});

  // Pending state ref for auto-save
  const pendingRef = useRef<Itinerary | null>(null);

  // ── Load ──

  useEffect(() => {
    itineraryApi
      .get(id as string)
      .then((it) => {
        setItinerary(it);
        // Open day 1 by default
        setOpenDays({ 1: true });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  // ── Save ──

  const saveNow = useCallback(async () => {
    const target = pendingRef.current ?? itinerary;
    if (!target) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await itineraryApi.savePlan(target.id, {
        days: target.days,
        agentOverride: target.agentOverride ?? undefined,
      });
      // Merge updated days back
      setItinerary((prev) => prev ? { ...prev, days: updated.days, agentOverride: updated.agentOverride } : prev);
      setIsDirty(false);
      setLastSaved(new Date());
      pendingRef.current = null;
    } catch (e: any) {
      setSaveError(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }, [itinerary]);

  // Ctrl/Cmd+S shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveNow();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saveNow]);

  // ── Mutate helper ──

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
  }, []);

  // ── Day update handler ──

  const handleDayUpdate = useCallback(
    (updatedDay: ItineraryDay) => {
      mutate((prev) => ({
        ...prev,
        days: prev.days.map((d) =>
          d.dayNumber === updatedDay.dayNumber ? updatedDay : d,
        ),
      }));
    },
    [mutate],
  );

  // ── Toggle accordion + scroll ──

  const dayRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const handleDayToggle = useCallback((dayNum: number) => {
    setOpenDays((prev) => {
      const isCurrentlyOpen = !!prev[dayNum];
      // Allow multiple open; just toggle clicked one
      return { ...prev, [dayNum]: !isCurrentlyOpen };
    });
    setActiveDayNum(dayNum);
  }, []);

  // Scroll to day when clicking right-panel summary item
  const scrollToDay = useCallback((dayNum: number) => {
    setActiveDayNum(dayNum);
    // Open it
    setOpenDays((prev) => ({ ...prev, [dayNum]: true }));
    // Scroll
    setTimeout(() => {
      dayRefs.current[dayNum]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }, []);

  // ── Pricing breakdown (memoized) ──

  const pricing = useMemo(() => {
    if (!itinerary) return null;
    return computePricingBreakdown(
      itinerary.days,
      itinerary.groupSize,
      itinerary.hasGitFitPricing,
      itinerary.hasAgentPricing,
    );
  }, [itinerary]);

  // ── Quick pricing summary numbers for right panel ──

  const pricingSummary = useMemo(() => {
    if (!pricing) return { totalUsd: 0, totalAgent: 0 };
    // All values are now USD
    const totalUsd =
      pricing.hotels.reduce((s, r) => s + (r.pricingType === 'agent' ? 0 : r.totalRoomPrice), 0) +
      pricing.transports.reduce((s, r) => s + r.totalPrice, 0) +
      pricing.airlines.reduce((s, r) => s + r.sellingPrice, 0) +
      pricing.guides.reduce((s, r) => s + r.totalPrice, 0) +
      pricing.permits.reduce((s, r) => s + r.totalUsd, 0) +
      pricing.activities.reduce((s, r) => s + (r.sellingPrice ?? 0), 0);

    const totalAgent =
      pricing.hotels.reduce((s, r) => s + (r.pricingType === 'agent' ? r.totalRoomPrice : 0), 0) +
      pricing.airlines.reduce((s, r) => s + (r.agentPrice ?? 0), 0) +
      pricing.activities.reduce((s, r) => s + (r.agentPrice ?? 0), 0);

    return { totalUsd, totalAgent };
  }, [pricing]);

  // ── Loading / not found ──

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <p className="text-[13px] text-slate-400">Loading itinerary…</p>
        </div>
      </div>
    );
  }

  if (!itinerary) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="text-center">
          <p className="text-slate-500 text-[14px] mb-3">Itinerary not found.</p>
          <button
            onClick={() => router.push("/itinerary/all")}
            className="text-blue-600 font-semibold text-[13px] hover:underline"
          >
            ← Back to Itineraries
          </button>
        </div>
      </div>
    );
  }

  const days = itinerary.days ?? [];

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-screen overflow-hidden bg-[#f8f9fb] font-sans">

      {/* ═══════════════════════════════════════════════════════════════════════
          LEFT PANEL — Navigation + Overview / Pricing tabs
          ═══════════════════════════════════════════════════════════════════════ */}
      <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col h-full overflow-hidden">

        {/* Back + title */}
        <div className="px-4 pt-5 pb-4 border-b border-slate-100">
          <button
            onClick={() => router.push("/itinerary/all")}
            className="flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-slate-700 transition-colors mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Itineraries
          </button>

          {/* Itinerary header card */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 p-4 text-white">
            <h2 className="text-[14px] font-bold leading-snug line-clamp-2 mb-2">
              {itinerary.title}
            </h2>

            {/* Meta chips */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              <span className="inline-flex items-center gap-1 text-[10px] bg-white/10 rounded-lg px-2 py-1">
                <BarChart2 className="w-2.5 h-2.5" />
                {itinerary.numberOfDays}D
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] bg-white/10 rounded-lg px-2 py-1">
                <Users className="w-2.5 h-2.5" />
                {itinerary.groupSize} PAX
              </span>
              {itinerary.hasGitFitPricing && (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 rounded-lg px-2 py-1">
                  GIT/FIT
                </span>
              )}
              {itinerary.hasAgentPricing && (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 rounded-lg px-2 py-1">
                  Agent
                </span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <StatusDropdown
                status={itinerary.status}
                onChange={(s) => mutate((p) => ({ ...p, status: s }))}
              />
              <button
                onClick={() => router.push(`/itinerary?edit=${itinerary.id}`)}
                className="text-white/50 hover:text-white transition-colors"
                title="Edit itinerary settings"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="px-4 py-3 space-y-0.5 border-b border-slate-100">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold transition-all text-left",
                section === item.id
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800",
              )}
            >
              <item.Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </button>
          ))}
        </div>

        {/* Left panel body content */}
        <div className="flex-1 overflow-y-auto">
          {section === "overview" && (
            <div className="px-4 py-4">
              <OverviewPanel />
            </div>
          )}

          {section === "itinerary" && (
            <div className="px-4 py-4 space-y-1">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2 mb-3">
                Quick Nav
              </p>
              {days.map((day) => (
                <button
                  key={day.dayNumber}
                  onClick={() => scrollToDay(day.dayNumber)}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left transition-all text-[12px] font-semibold",
                    activeDayNum === day.dayNumber
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-700",
                  )}
                >
                  <span
                    className={cn(
                      "w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0",
                      activeDayNum === day.dayNumber
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500",
                    )}
                  >
                    {day.dayNumber}
                  </span>
                  <span className="truncate">{day.title || `Day ${day.dayNumber}`}</span>
                </button>
              ))}
            </div>
          )}

          {section === "pricing" && pricing && (
            <div className="px-4 py-4">
              {/* Mini summary */}
              <div className="space-y-2 mb-4">
                <div className="rounded-xl bg-slate-900 text-white p-3">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Total (USD)</p>
                  <p className="text-[16px] font-bold">
                    ${pricingSummary.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                {itinerary.hasAgentPricing && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-emerald-500 mb-1">Agent Price (USD)</p>
                    <p className="text-[14px] font-bold text-emerald-800">
                      ${pricingSummary.totalAgent.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-400 text-center">
                See full breakdown in the center panel
              </p>
            </div>
          )}
        </div>

        {/* Save area */}
        <div className="px-4 py-4 border-t border-slate-100">
          <button
            onClick={saveNow}
            disabled={saving || !isDirty}
            className={cn(
              "w-full h-9 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 transition-all",
              isDirty
                ? "bg-slate-900 hover:bg-slate-700 text-white"
                : "bg-slate-100 text-slate-400 cursor-not-allowed",
            )}
          >
            {saving ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" />Saving…</>
            ) : (
              <><Save className="w-3.5 h-3.5" />{isDirty ? "Save changes" : "All saved"}</>
            )}
          </button>
          {saveError && (
            <p className="text-[11px] text-red-500 text-center mt-2">{saveError}</p>
          )}
          {lastSaved && !isDirty && (
            <p className="text-[10px] text-slate-400 text-center mt-1.5">
              Saved {lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
          {isDirty && !saving && (
            <p className="text-[10px] text-amber-500 font-medium text-center mt-1.5">
              Unsaved changes · ⌘S
            </p>
          )}
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════════════════════════
          CENTER PANEL — Main content (Itinerary builder / Pricing table)
          ═══════════════════════════════════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <header className="h-12 shrink-0 flex items-center justify-between px-6 bg-white border-b border-slate-200">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <button
              onClick={() => router.push("/itinerary/all")}
              className="hover:text-slate-900 font-medium transition-colors"
            >
              Itineraries
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-semibold text-slate-800 truncate max-w-[200px]">
              {itinerary.title}
            </span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-500 capitalize">{section}</span>
          </nav>

          {/* Tab switcher + save */}
          <div className="flex items-center gap-3">
            {/* Pill tabs */}
            <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all",
                    section === item.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700",
                  )}
                >
                  <item.Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              ))}
            </div>

            <SaveIndicator
              saving={saving}
              isDirty={isDirty}
              lastSaved={lastSaved}
              saveError={saveError}
              onSave={saveNow}
            />
          </div>
        </header>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-8 py-8">

            {/* ── ITINERARY BUILDER ── */}
            {section === "itinerary" && (
              <div className="space-y-4">
                <div className="mb-6">
                  <h1 className="text-[22px] font-bold text-slate-900">Itinerary Plan</h1>
                  <p className="text-[13px] text-slate-400 mt-1">
                    {itinerary.numberOfDays} day{itinerary.numberOfDays !== 1 ? "s" : ""} ·{" "}
                    {itinerary.groupSize} PAX
                    {itinerary.hasGitFitPricing && " · GIT/FIT pricing"}
                    {itinerary.hasAgentPricing && " · Agent pricing"}
                  </p>
                </div>

                {days.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-24 rounded-3xl border-2 border-dashed border-slate-200 bg-white/50 text-center">
                    <LayoutList className="w-10 h-10 text-slate-300 mb-4" />
                    <p className="text-[15px] font-semibold text-slate-600 mb-1">No days yet</p>
                    <p className="text-[13px] text-slate-400">
                      Go back and set the number of days to start planning.
                    </p>
                    <button
                      onClick={() => router.push(`/itinerary?edit=${itinerary.id}`)}
                      className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-slate-900 text-white text-[13px] font-semibold hover:bg-slate-700 transition-all"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Settings
                    </button>
                  </div>
                ) : (
                  days.map((day) => (
                    <div
                      key={day.dayNumber}
                      ref={(el) => { dayRefs.current[day.dayNumber] = el; }}
                    >
                      <DayAccordion
                        day={day}
                        isOpen={!!openDays[day.dayNumber]}
                        onToggle={() => handleDayToggle(day.dayNumber)}
                        onUpdate={handleDayUpdate}
                        groupSize={itinerary.groupSize}
                        hasGitFit={itinerary.hasGitFitPricing}
                        hasAgent={itinerary.hasAgentPricing}
                      />
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── OVERVIEW ── */}
            {section === "overview" && (
              <div className="space-y-6">
                <div className="mb-6">
                  <h1 className="text-[22px] font-bold text-slate-900">Overview</h1>
                  <p className="text-[13px] text-slate-400 mt-1">
                    Browse available vendors, services and resources for this trip.
                  </p>
                </div>
                <OverviewPanel />
              </div>
            )}

            {/* ── PRICING ── */}
            {section === "pricing" && (
              <div className="space-y-6">
                <div className="mb-6">
                  <h1 className="text-[22px] font-bold text-slate-900">Pricing Breakdown</h1>
                  <p className="text-[13px] text-slate-400 mt-1">
                    Full cost analysis across all days · {itinerary.groupSize} PAX
                  </p>
                </div>

                {pricing && (
                  <>
                    {/* Quick stats row */}
                    <div className="flex gap-3">
                      <PricingBadge
                        label="Hotels"
                        value={`$${pricing.hotels.reduce((s, r) => s + r.totalRoomPrice, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        sub="Accommodation"
                      />
                      <PricingBadge
                        label="Transport"
                        value={`$${pricing.transports.reduce((s, r) => s + r.totalPrice, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        sub="Vehicles"
                      />
                      <PricingBadge
                        label="Airlines"
                        value={`$${pricing.airlines.reduce((s, r) => s + r.sellingPrice, 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        sub="Flights"
                      />
                      <PricingBadge
                        label="Days"
                        value={String(itinerary.numberOfDays)}
                        sub="Total days"
                      />
                      <PricingBadge
                        label="PAX"
                        value={String(itinerary.groupSize)}
                        sub="Group size"
                      />
                    </div>

                    <PricingTable
                      pricing={pricing}
                      groupSize={itinerary.groupSize}
                      hasGitFit={itinerary.hasGitFitPricing}
                      hasAgent={itinerary.hasAgentPricing}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          RIGHT PANEL — Day summary (sticky vertical list)
          ═══════════════════════════════════════════════════════════════════════ */}
      <aside className="w-56 shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-hidden">

        {/* Header */}
        <div className="px-4 pt-5 pb-3 border-b border-slate-100">
          <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
            Day Summary
          </h3>
        </div>

        {/* Day list — scrollable */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {days.length === 0 ? (
            <p className="text-[12px] text-slate-400 text-center py-8 px-2">
              No days added yet.
            </p>
          ) : (
            days.map((day) => (
              <DaySummaryItem
                key={day.dayNumber}
                day={day}
                isActive={activeDayNum === day.dayNumber}
                onClick={() => {
                  setSection("itinerary");
                  scrollToDay(day.dayNumber);
                }}
              />
            ))
          )}
        </div>

        {/* Pricing summary at bottom of right panel */}
        <div className="px-3 py-4 border-t border-slate-100 space-y-2">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
            Cost Summary
          </p>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">Total (USD)</span>
              <span className="text-[12px] font-bold text-slate-900">
                {pricingSummary.totalUsd > 0
                  ? `$${pricingSummary.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : "—"}
              </span>
            </div>
            {itinerary.hasAgentPricing && (
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500">Agent (USD)</span>
                <span className="text-[12px] font-bold text-emerald-700">
                  {pricingSummary.totalAgent > 0
                    ? `$${pricingSummary.totalAgent.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : "—"}
                </span>
              </div>
            )}
          </div>

          <button
            onClick={() => setSection("pricing")}
            className="w-full h-8 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold transition-all flex items-center justify-center gap-1.5"
          >
            <Receipt className="w-3.5 h-3.5" />
            Full Breakdown
          </button>
        </div>
      </aside>
    </div>
  );
}