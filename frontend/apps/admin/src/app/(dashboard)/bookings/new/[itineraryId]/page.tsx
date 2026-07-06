"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Loader2, Printer, User, Phone, Mail,
  CalendarRange, ClipboardList, ReceiptText, CheckCircle2, Pencil,
} from "lucide-react";
import { itineraryApi } from "@/lib/api/itineraryApi";
import { inventoryApi } from "@/lib/api/vendorApi";
import { bookingApi } from "@/lib/api/bookingApi";
import { PricingSheet } from "../../../itinerary/components/PricingSheet";
import { DateRangeCalendar } from "./components/DateRangeCalendar";
import { BookingDayAccordion } from "./components/BookingDayAccordion";

// ─────────────────────────────────────────────────────────────────────────────
// Booking number preview
// A real, authoritative booking number is assigned by the backend on create.
// This client-side preview is shown up-front so the flow feels immediate —
// it's replaced by the server value the moment the booking is created.
// ─────────────────────────────────────────────────────────────────────────────
function generateBookingNumberPreview(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BK-${y}${m}${d}-${rand}`;
}

function StepLabel({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
      <div style={{ width: 30, height: 30, borderRadius: 9, background: "#EFF6FF", color: "#1D4ED8", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={15} />
      </div>
      <div>
        <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>{title}</div>
        {subtitle && <div style={{ fontSize: 11, color: "#94A3B8" }}>{subtitle}</div>}
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #F1F5F9",
  borderRadius: 16,
  padding: 20,
};

const fieldLabelStyle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase",
  letterSpacing: "0.04em", marginBottom: 6, display: "block",
};

const inputStyle: React.CSSProperties = {
  width: "100%", height: 40, borderRadius: 10, border: "1px solid #E2E8F0",
  padding: "0 12px 0 36px", fontSize: 13, color: "#0F172A", outline: "none",
  boxSizing: "border-box",
};

function InputWithIcon({ icon: Icon, ...props }: { icon: any } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div style={{ position: "relative" }}>
      <Icon size={14} color="#94A3B8" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
      <input {...props} style={inputStyle} />
    </div>
  );
}

export default function NewBookingFromItineraryPage() {
  const { itineraryId } = useParams<{ itineraryId: string }>();
  const router = useRouter();

  const [itinerary, setItinerary] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nprPerUsd, setNprPerUsd] = useState<number>(135);
  const [agentNames, setAgentNames] = useState<string[]>([]);

  const [bookingNumberPreview] = useState<string>(() => generateBookingNumberPreview());

  // Customer fields
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  // Dates
  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<{ id: string; bookingNumber: string } | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [itData, usdRate, allAgents] = await Promise.all([
          itineraryApi.get(itineraryId),
          inventoryApi.getUSDRate().catch(() => 135),
          inventoryApi.getAgents().catch(() => []),
        ]);
        setItinerary(itData);
        setNprPerUsd(usdRate ?? 135);
        const selectedIds: string[] = (itData as any)?.selectedAgentIds ?? [];
        const names = (allAgents as any[])
          .filter((a: any) => selectedIds.includes(a.id))
          .map((a: any) => a.name);
        setAgentNames(names);

        // Suggest a return date once departure is picked, based on itinerary length
        if ((itData as any)?.numberOfDays) {
          // left null until the user actually picks a departure date via the calendar
        }
      } catch (e: any) {
        setError(e?.message ?? "Failed to load itinerary");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [itineraryId]);

  // When departure is chosen and there's no return date yet, suggest one based
  // on the itinerary's day count — the user can still override it on the calendar.
  useEffect(() => {
    if (departureDate && !returnDate && itinerary?.numberOfDays) {
      const dep = new Date(departureDate + "T00:00:00");
      const suggested = new Date(dep);
      suggested.setDate(suggested.getDate() + Math.max(0, itinerary.numberOfDays - 1));
      const y = suggested.getFullYear();
      const m = String(suggested.getMonth() + 1).padStart(2, "0");
      const d = String(suggested.getDate()).padStart(2, "0");
      setReturnDate(`${y}-${m}-${d}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureDate]);

  const canSubmit = useMemo(() => {
    return !!customerName.trim() && !!customerPhone.trim() && !!departureDate && !!returnDate;
  }, [customerName, customerPhone, departureDate, returnDate]);

  async function handleSubmit() {
    if (!canSubmit || !itinerary) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const booking = await bookingApi.createFromItinerary({
        itineraryId: itinerary.id,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        departureDate: departureDate as string,
        returnDate: returnDate as string,
        adultsCount: itinerary.groupSize ?? 1,
      });
      setCreatedBooking({ id: booking.id, bookingNumber: booking.bookingNumber });
    } catch (e: any) {
      setSubmitError(e?.response?.data?.message ?? e?.message ?? "Failed to create booking");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={28} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading itinerary…</p>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if (error || !itinerary) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#EF4444", fontSize: 14, marginBottom: 8 }}>{error ?? "Itinerary not found."}</p>
        <button onClick={() => router.back()} style={{ color: "#1D4ED8", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#F8FAFC", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", overflowX: "hidden" }}>
      <style>{`
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @media print{.no-print{display:none!important}body{background:#fff!important}}
      `}</style>

      {/* ── TOP BAR ──────────────────────────────────────────────────── */}
      <div className="no-print" style={{
        background: "#fff", borderBottom: "1px solid #F1F5F9", padding: "14px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 40,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            onClick={() => router.back()}
            style={{ background: "#F1F5F9", border: "none", color: "#334155", borderRadius: 8, padding: "6px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>New Booking — {itinerary.title}</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>
              {itinerary.numberOfDays} days · {itinerary.groupSize} PAX · {itinerary.destination ?? "—"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, background: "#F0FDF4", color: "#15803D", border: "1px solid #DCFCE7", padding: "6px 12px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.3 }}>
            <span style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 9, opacity: 0.75 }}>Booking No.</span>
            {bookingNumberPreview}
          </div>
          <button
            onClick={() => window.print()}
            style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
          >
            <Printer size={14} /> Print / PDF
          </button>
          {createdBooking ? (
            <>
              <Link href={`/bookings/new/${createdBooking.id}/edit-pdf`}>
                <button
                  style={{ background: "#fff", border: "1px solid #E2E8F0", color: "#334155", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}
                >
                  <Pencil size={14} /> Edit PDF
                </button>
              </Link>
              <button
                onClick={() => router.push(`/bookings/${createdBooking.id}`)}
                style={{ background: "#16A34A", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
              >
                <CheckCircle2 size={14} /> View Booking
              </button>
            </>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              style={{ background: canSubmit ? "#16A34A" : "#CBD5E1", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: canSubmit ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
            >
              {submitting ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <CheckCircle2 size={14} />}
              {submitting ? "Creating…" : "Create Booking"}
            </button>
          )}
        </div>
      </div>

      {submitError && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
          {submitError}
        </div>
      )}

      {createdBooking && (
        <div className="no-print" style={{ margin: "12px 24px 0", background: "#F0FDF4", border: "1px solid #DCFCE7", color: "#15803D", borderRadius: 10, padding: "10px 14px", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <CheckCircle2 size={14} />
          Booking {createdBooking.bookingNumber} created — edit its PDF or open the booking above.
        </div>
      )}

      {/* ── BODY ─────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: "auto", margin: "0 auto", display: "grid", gridTemplateColumns: "380px minmax(0, 1fr)", gap: 20, alignItems: "start" }}>

        {/* Left column: customer + dates */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>

          <div style={cardStyle}>
            <StepLabel icon={User} title="Customer Details" subtitle="Who is this booking for?" />
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={fieldLabelStyle}>Customer Name *</label>
                <InputWithIcon icon={User} value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Full name" />
              </div>
              <div>
                <label style={fieldLabelStyle}>Phone Number *</label>
                <InputWithIcon icon={Phone} value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="+977 98XXXXXXXX" />
              </div>
              <div>
                <label style={fieldLabelStyle}>Email <span style={{ textTransform: "none", fontWeight: 500, color: "#CBD5E1" }}>(optional)</span></label>
                <InputWithIcon icon={Mail} type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="name@example.com" />
              </div>
            </div>
          </div>

          <div style={cardStyle}>
            <StepLabel icon={CalendarRange} title="Travel Dates" subtitle="Click to set departure, click again to set return" />
            <DateRangeCalendar
              departureDate={departureDate}
              returnDate={returnDate}
              onChange={(d, r) => { setDepartureDate(d); setReturnDate(r); }}
            />
          </div>
        </div>

        {/* Right column: day accordion + pricing */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>

          <div style={cardStyle}>
            <StepLabel
              icon={ClipboardList}
              title="Itinerary Days"
              subtitle={departureDate ? "Day 1 = departure date · last day = return date" : "Select a departure date to see day-by-day dates"}
            />
            <BookingDayAccordion days={itinerary.days ?? []} departureDate={departureDate} returnDate={returnDate} />
          </div>

          {/* Cost Breakdown: the sheet inside is wider than the card on itineraries
              with many pax columns, so this card scrolls its own content horizontally
              instead of letting the table push the page layout sideways. */}
          <div style={{ ...cardStyle, minWidth: 0, overflowX: "auto" }}>
            <StepLabel icon={ReceiptText} title="Cost Breakdown" subtitle="Exact pricing sheet from the itinerary pricing page" />
            <PricingSheet itinerary={itinerary} nprPerUsd={nprPerUsd} agentNames={agentNames} readOnly />
          </div>
        </div>
      </div>

      <div style={{ height: 24 }} />
    </div>
  );
}