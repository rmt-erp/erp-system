"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin, CalendarDays, ArrowRight,
  Mountain, TreePine, Waves, ChevronLeft, ChevronRight,
  Clock, Tent, Wind, Compass, Route, BookOpen, Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { format, differenceInCalendarDays, isBefore, isAfter } from "date-fns";

const POPULAR_DESTINATIONS = [
  { name: "Chitwan",           icon: Tent,     tag: "National Park"   },
  { name: "Pokhara",           icon: Mountain, tag: "Lake City"       },
  { name: "Mustang",           icon: Wind,     tag: "Desert Kingdom"  },
  { name: "Everest Base Camp", icon: Mountain, tag: "Trek"            },
  { name: "Annapurna Circuit", icon: Compass,  tag: "Circuit Trek"    },
  { name: "Langtang Valley",   icon: TreePine, tag: "Valley Trek"     },
];

const FEATURES = [
  { icon: Route,    title: "Day-by-day planning",  desc: "Structured daily schedules for every moment of your trip" },
  { icon: BookOpen, title: "Reservations tracker",  desc: "Hotels, flights, guides and permits in one place"         },
  { icon: Wallet,   title: "Budget overview",        desc: "Selling and agent pricing with margin summaries"          },
];

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS   = ["Su","Mo","Tu","We","Th","Fr","Sa"];

interface CalendarProps {
  startDate: Date | null; endDate: Date | null; hoverDate: Date | null;
  onHover: (d: Date | null) => void; onSelect: (d: Date) => void;
  viewYear: number; viewMonth: number; onPrev: () => void; onNext: () => void;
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
      <div className="flex items-center justify-between mb-5">
        <button onClick={onPrev} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 transition-colors text-stone-400 hover:text-stone-700">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold text-stone-800 tracking-wide">{MONTHS[viewMonth]} {viewYear}</span>
        <button onClick={onNext} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 transition-colors text-stone-400 hover:text-stone-700">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-2">
        {DAYS.map(d => (
          <div key={d} className="h-8 flex items-center justify-center text-[11px] font-semibold text-stone-400 uppercase tracking-wider">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((date, i) => {
          if (!date) return <div key={`e-${i}`} className="h-9" />;
          const isPast  = isBefore(date, today);
          const isStart = startDate && date.toDateString() === startDate.toDateString();
          const isEnd   = endDate && date.toDateString() === endDate.toDateString();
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
                "h-9 w-full text-[13px] font-medium transition-all flex items-center justify-center relative",
                isPast && "text-stone-300 cursor-not-allowed",
                !isPast && !isStart && !isEnd && !inRange && "hover:bg-amber-50 hover:text-amber-800 rounded-lg text-stone-700",
                inRange && "bg-amber-50 text-amber-800",
                (isStart || isEnd) && "bg-amber-600 text-white font-semibold z-10 rounded-lg shadow-sm",
                inRange && !isStart && !isEnd && "rounded-none",
                isStart && endDate ? "rounded-l-lg rounded-r-none" : isStart ? "rounded-lg" : "",
                isEnd && startDate ? "rounded-r-lg rounded-l-none" : isEnd ? "rounded-lg" : "",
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
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [hoverDate, setHoverDate] = useState<Date | null>(null);
  const [showCal, setShowCal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = new Date();
  const [viewYear, setViewYear]   = useState(today.getFullYear());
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
    <div className="min-h-screen bg-stone-50 font-sans">

      {/* ── Hero ── */}
      <div className="pt-4 bg-white border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-6 py-2">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold text-amber-600 uppercase tracking-[0.15em]">Trip planner</p>
            <p className="text-stone-500 text-[10px] leading-relaxed max-w-md">
              Day-by-day itineraries, reservations, and budget tracking — everything in one place for your Nepal adventure.
            </p>
          </div>
        </div>
      </div>

      {/* ── Main form ── */}
      <div className="max-w-6xl mx-auto px-6 py-4">
        <div className="grid grid-cols-5 gap-10">

          {/* Left: form */}
          <div className="col-span-3">
            <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-sm">
              <div className="px-8 py-7 border-b border-stone-100">
                <h2 className="text-[15px] font-semibold text-stone-900 mb-0.5">Start planning</h2>
                <p className="text-[13px] text-stone-400">Enter your destination and travel window</p>
              </div>

              <div className="px-8 py-7 space-y-7">
                {/* Destination */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-stone-400 uppercase tracking-[0.12em] block">
                    Destination
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                    <input
                      type="text"
                      value={destination}
                      onChange={e => setDestination(e.target.value)}
                      placeholder="Where are you heading?"
                      className="w-full h-12 pl-11 pr-4 rounded-xl border border-stone-200 bg-stone-50 text-stone-900 text-[14px] placeholder:text-stone-400 focus:outline-none focus:border-amber-500 focus:bg-white transition-all"
                    />
                  </div>

                  {/* Destination chips */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {POPULAR_DESTINATIONS.map(d => (
                      <button
                        key={d.name}
                        onClick={() => setDestination(d.name)}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-all",
                          destination === d.name
                            ? "bg-amber-600 text-white border-amber-600"
                            : "border-stone-200 text-stone-600 hover:border-amber-400 hover:text-amber-700 hover:bg-amber-50 bg-white"
                        )}
                      >
                        <d.icon className="h-3.5 w-3.5" />
                        {d.name}
                        <span className={cn(
                          "text-[10px] font-normal",
                          destination === d.name ? "text-amber-100" : "text-stone-400"
                        )}>
                          · {d.tag}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dates */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-stone-400 uppercase tracking-[0.12em] block">
                    Travel dates
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: "Departure", date: startDate },
                      { label: "Return",    date: endDate   },
                    ].map((item, idx) => (
                      <button
                        key={idx}
                        onClick={() => setShowCal(true)}
                        className={cn(
                          "h-16 px-4 rounded-xl border text-left transition-all flex items-center gap-3.5",
                          item.date
                            ? "border-amber-400 bg-amber-50"
                            : "border-stone-200 hover:border-stone-300 bg-stone-50"
                        )}
                      >
                        <CalendarDays className={cn("h-5 w-5 shrink-0", item.date ? "text-amber-600" : "text-stone-400")} />
                        <div>
                          <div className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">{item.label}</div>
                          <div className={cn("text-[14px] font-medium mt-0.5", item.date ? "text-stone-900" : "text-stone-400")}>
                            {item.date ? format(item.date, "MMM d, yyyy") : "Select date"}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  {startDate && endDate && (
                    <div className="flex items-center gap-2 text-[12px] text-stone-500">
                      <Clock className="h-3.5 w-3.5 text-amber-500" />
                      <span className="font-semibold text-amber-700">{days} days, {nights} nights</span>
                      <span>selected</span>
                    </div>
                  )}
                </div>

                {/* Error */}
                {error && (
                  <div className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                    {error}
                  </div>
                )}

                {/* CTA */}
                <button
                  onClick={handleStart}
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[14px] font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-amber-200"
                >
                  {loading ? (
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="31.4" strokeDashoffset="10" />
                    </svg>
                  ) : (
                    <>Create itinerary <ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right: features */}
          <div className="col-span-2 space-y-4">
            <p className="text-[11px] font-bold text-stone-400 uppercase tracking-[0.12em] mb-5">What's included</p>
            {FEATURES.map((f, i) => (
              <div key={i} className="flex gap-4 p-5 rounded-2xl bg-white border border-stone-200 hover:border-stone-300 transition-colors shadow-sm">
                <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
                  <f.icon className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <div className="text-[14px] font-semibold text-stone-900 mb-1">{f.title}</div>
                  <div className="text-[13px] text-stone-500 leading-relaxed">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Calendar modal ── */}
      {showCal && (
        <>
          <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]" onClick={() => setShowCal(false)} />
          <div className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] bg-white rounded-2xl shadow-2xl p-6 border border-stone-200">
            <div className="text-center mb-5">
              <p className="text-[12px] font-semibold text-stone-500">
                {!startDate ? "Select departure date" : !endDate ? "Select return date" : `${format(startDate,"MMM d")} — ${format(endDate,"MMM d")}`}
              </p>
            </div>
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
                className="mt-5 w-full h-11 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[14px] font-semibold transition-colors"
              >
                Confirm dates
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}