"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin, CalendarDays, ArrowRight, Compass, Mountain,
  TreePine, Waves, ChevronLeft, ChevronRight,
  Globe, Clock, Navigation, Tent, Wind,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { format, differenceInCalendarDays, isBefore, isAfter } from "date-fns";

// ── Design tokens ──────────────────────────────────────────────────────────────
// Primary: #1E40AF (blue-800)
// Accent: #3B82F6 (blue-500)
// BG: #F9FAFB
// Surface: #FFFFFF
// Text: #0F172A
// Muted: #64748B
// Border: #E2E8F0

const POPULAR_DESTINATIONS = [
  { name: "Chitwan",           icon: Tent,       tag: "National Park"  },
  { name: "Pokhara",           icon: Mountain,   tag: "Lake City"      },
  { name: "Mustang",           icon: Wind,       tag: "Desert Kingdom" },
  { name: "Everest Base Camp", icon: Mountain,   tag: "Trek"           },
  { name: "Annapurna Circuit", icon: Compass,    tag: "Trek"           },
  { name: "Langtang Valley",   icon: TreePine,   tag: "Trek"           },
];

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS   = ["Su","Mo","Tu","We","Th","Fr","Sa"];

interface CalendarProps {
  startDate: Date | null;
  endDate:   Date | null;
  hoverDate: Date | null;
  onHover:   (d: Date | null) => void;
  onSelect:  (d: Date) => void;
  viewYear:  number;
  viewMonth: number;
  onPrev:    () => void;
  onNext:    () => void;
}

function Calendar({ startDate, endDate, hoverDate, onHover, onSelect, viewYear, viewMonth, onPrev, onNext }: CalendarProps) {
  const firstDay    = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);

  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewYear, viewMonth, d));

  const rangeEnd = hoverDate && startDate && !endDate ? hoverDate : endDate;

  return (
    <div className="select-none">
      <div className="flex items-center justify-between mb-4">
        <button onClick={onPrev} className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-semibold text-slate-700 tracking-wide uppercase">{MONTHS[viewMonth]} {viewYear}</span>
        <button onClick={onNext} className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-1">
        {DAYS.map(d => (
          <div key={d} className="h-7 flex items-center justify-center text-[10px] font-semibold text-slate-400 uppercase tracking-widest">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((date, i) => {
          if (!date) return <div key={`e-${i}`} className="h-8" />;
          const isPast  = isBefore(date, today);
          const isStart = startDate && date.toDateString() === startDate.toDateString();
          const isEnd   = endDate   && date.toDateString() === endDate.toDateString();
          const inRange = startDate && rangeEnd
            && !isBefore(date, startDate) && !isAfter(date, rangeEnd)
            && !isStart && !isEnd;

          return (
            <button
              key={date.toISOString()}
              onClick={() => !isPast && onSelect(date)}
              onMouseEnter={() => !isPast && onHover(date)}
              onMouseLeave={() => onHover(null)}
              disabled={isPast}
              className={cn(
                "h-8 w-full text-[12px] font-medium transition-all relative flex items-center justify-center",
                isPast && "text-slate-300 cursor-not-allowed",
                !isPast && !isStart && !isEnd && !inRange && "hover:bg-blue-50 hover:text-blue-700 rounded",
                inRange && "bg-blue-50 text-blue-700",
                (isStart || isEnd) && "bg-blue-700 text-white font-semibold z-10 rounded shadow-sm",
                isStart && (endDate || hoverDate) ? "rounded-l rounded-r-none" : isStart ? "rounded" : "",
                isEnd && startDate ? "rounded-r rounded-l-none" : isEnd ? "rounded" : "",
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function ItineraryPage() {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [startDate,   setStartDate]   = useState<Date | null>(null);
  const [endDate,     setEndDate]     = useState<Date | null>(null);
  const [hoverDate,   setHoverDate]   = useState<Date | null>(null);
  const [showCal,     setShowCal]     = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  const today = new Date();
  const [viewYear,  setViewYear]  = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const handleDateSelect = useCallback((date: Date) => {
    if (!startDate || (startDate && endDate)) {
      setStartDate(date); setEndDate(null);
    } else {
      if (isBefore(date, startDate)) { setStartDate(date); setEndDate(null); }
      else { setEndDate(date); setShowCal(false); }
    }
  }, [startDate, endDate]);

  const nights = startDate && endDate ? differenceInCalendarDays(endDate, startDate) : 0;
  const days   = nights + 1;

  const handleStart = async () => {
    if (!destination.trim()) { setError("Please enter a destination."); return; }
    if (!startDate)           { setError("Please select a start date."); return; }
    if (!endDate)             { setError("Please select an end date."); return; }
    setError(null); setLoading(true);
    try {
      const it = await itineraryApi.create({
        title: destination.trim(), destination: destination.trim(),
        startDate: format(startDate, "yyyy-MM-dd"), endDate: format(endDate, "yyyy-MM-dd"), status: "draft",
      });
      router.push(`/itinerary/plan/${it.id}`);
    } catch (e: any) {
      setError(e?.message ?? "Failed to create itinerary."); setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans">

      {/* ── Hero ── */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-14">
          <div className="max-w-lg">
            <p className="text-[11px] font-semibold text-blue-700 uppercase tracking-widest mb-3">Trip planner</p>
            <h1 className="text-3xl font-bold text-slate-900 leading-tight mb-3 tracking-tight">
              Plan your next journey
            </h1>
            <p className="text-slate-500 text-sm leading-relaxed">
              Build day-by-day itineraries, manage reservations, and track your entire trip in one place.
            </p>
          </div>
        </div>
      </div>

      {/* ── Form ── */}
      <div className="max-w-6xl mx-auto px-6 py-10">
        <div className="max-w-xl">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-7 space-y-6">

              {/* Destination */}
              <div className="space-y-2.5">
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest block">
                  Destination
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={destination}
                    onChange={e => setDestination(e.target.value)}
                    placeholder="City, region, or attraction"
                    className="w-full h-10 pl-9 pr-4 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 text-sm placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                  />
                </div>

                {/* Destination chips */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {POPULAR_DESTINATIONS.map(d => (
                    <button
                      key={d.name}
                      onClick={() => setDestination(d.name)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all",
                        destination === d.name
                          ? "bg-blue-700 text-white border-blue-700"
                          : "border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50 bg-white"
                      )}
                    >
                      <d.icon className="h-3 w-3" />
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dates */}
              <div className="space-y-2.5">
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest block">
                  Travel dates
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: "Start", date: startDate },
                    { label: "End",   date: endDate   },
                  ].map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => setShowCal(true)}
                      className={cn(
                        "h-10 px-3.5 rounded-lg border text-xs font-medium text-left transition-all flex items-center gap-2.5",
                        item.date
                          ? "border-blue-500 bg-blue-50 text-slate-800"
                          : "border-slate-200 text-slate-400 hover:border-slate-300 bg-slate-50"
                      )}
                    >
                      <CalendarDays className={cn("h-3.5 w-3.5 shrink-0", item.date ? "text-blue-600" : "text-slate-400")} />
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{item.label}</div>
                        <div className={cn("text-xs font-medium", item.date ? "text-slate-800" : "text-slate-400")}>
                          {item.date ? format(item.date, "MMM d, yyyy") : "Select date"}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                {startDate && endDate && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Clock className="h-3 w-3 text-blue-600" />
                    <span className="font-semibold text-blue-700">{days}d / {nights}n</span>
                    <span>selected</span>
                  </div>
                )}

                {/* Calendar modal */}
                {showCal && (
                  <>
                    <div className="fixed inset-0 z-40 bg-black/20" onClick={() => setShowCal(false)} />
                    <div className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-80 bg-white rounded-xl shadow-xl p-5 border border-slate-200">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest text-center mb-4">
                        {!startDate ? "Select start date" : !endDate ? "Select end date" : `${format(startDate,"MMM d")} — ${format(endDate,"MMM d")}`}
                      </p>
                      <Calendar
                        startDate={startDate} endDate={endDate}
                        hoverDate={hoverDate} onHover={setHoverDate}
                        onSelect={handleDateSelect}
                        viewYear={viewYear} viewMonth={viewMonth}
                        onPrev={() => { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y-1); } else setViewMonth(m => m-1); }}
                        onNext={() => { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y+1); } else setViewMonth(m => m+1); }}
                      />
                      {startDate && endDate && (
                        <button
                          onClick={() => setShowCal(false)}
                          className="mt-4 w-full h-9 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                        >
                          Confirm dates
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Error */}
              {error && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {error}
                </div>
              )}

              {/* CTA */}
              <button
                onClick={handleStart}
                disabled={loading}
                className="w-full h-10 rounded-lg bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-blue-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="31.4" strokeDashoffset="10" />
                  </svg>
                ) : (
                  <>Start planning <ArrowRight className="h-3.5 w-3.5" /></>
                )}
              </button>
            </div>

            <div className="border-t border-slate-100 px-7 py-3.5 bg-slate-50">
              <button
                onClick={() => router.push("/itinerary/all")}
                className="text-xs text-slate-400 hover:text-blue-700 transition-colors font-medium"
              >
                View all trips
              </button>
            </div>
          </div>

          {/* Feature row */}
          <div className="grid grid-cols-3 gap-3 mt-6">
            {[
              { icon: CalendarDays, title: "Day-by-day planning", desc: "Structured daily schedules" },
              { icon: MapPin,       title: "Reservations",        desc: "Hotels, flights & more"    },
              { icon: Globe,        title: "Budgeting",           desc: "Track costs effortlessly"  },
            ].map(f => (
              <div key={f.title} className="p-4 rounded-xl bg-white border border-slate-200">
                <f.icon className="h-4 w-4 text-blue-600 mb-2" />
                <div className="text-xs font-semibold text-slate-800">{f.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{f.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}