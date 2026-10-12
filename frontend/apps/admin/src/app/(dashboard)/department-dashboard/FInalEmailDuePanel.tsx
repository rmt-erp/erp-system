"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Mail } from "lucide-react";
import {
  bookingVendorEmailApi,
  VENDOR_EMAIL_SECTION_LABEL,
  type FinalEmailDueItem,
} from "@/lib/api/BookingVendorEmailApi";

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

const startsIn = (n: number) => (n === 0 ? "Starts today" : n === 1 ? "Starts tomorrow" : `Starts in ${n} days`);

/**
 * "Final bookings due" — vendors that already got the preliminary booking email and whose first
 * service is 15 days away or less. The final booking email (with vouchers) goes out from the
 * booking's Itinerary tab; each row opens exactly that band. The same list is pushed to the
 * Reservation team as a notification every morning at 08:00. Renders nothing when nothing is due.
 */
export function FinalEmailDuePanel() {
  const router = useRouter();
  const { data } = useQuery({
    queryKey: ["vendor-final-due"],
    queryFn: () => bookingVendorEmailApi.finalDue(),
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const items: FinalEmailDueItem[] = data ?? [];
  if (items.length === 0) return null;
  const urgent = items.filter((i) => i.urgent).length;

  return (
    <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 14, padding: "14px 16px", marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <CalendarClock size={16} color="#B45309" />
        <span style={{ fontSize: 13.5, fontWeight: 700, color: "#78350F" }}>Final bookings due</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "#FEF3C7", color: "#92400E" }}>
          {items.length}
        </span>
        {urgent > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "#FFE4E6", color: "#BE123C" }}>
            {urgent} within 7 days
          </span>
        )}
        <span style={{ fontSize: 11.5, color: "#92400E" }}>
          Send the final booking email with vouchers about 15 days before the service.
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((i) => (
          <div
            key={`${i.bookingId}-${i.section}-${i.vendorId}`}
            style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "#fff", border: "1px solid #FEF3C7", borderRadius: 10, padding: "8px 12px" }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                {i.vendorName}
                <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 600, color: "#64748B" }}>{VENDOR_EMAIL_SECTION_LABEL[i.section]}</span>
                {i.vendorAnswer === "waitlisted" && (
                  <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: "#FEF3C7", color: "#B45309" }}>
                    Waitlisted
                  </span>
                )}
                {i.vendorAnswer === "confirmed" && (
                  <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: "#ECFDF5", color: "#059669" }}>
                    Confirmed
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                {i.bookingNumber}
                {i.customerName ? ` · ${i.customerName}` : ""}
                {i.itineraryTitles.length > 0 ? ` · ${i.itineraryTitles.join(", ")}` : ""} · first service {fmtDate(i.firstServiceDate)}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: i.urgent ? "#DC2626" : "#B45309", whiteSpace: "nowrap" }}>
                {startsIn(i.daysToService)}
              </span>
              <button
                onClick={() => router.push(`/bookings/${i.bookingId}?tab=itinerary&section=${i.section}`)}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: 8, border: "none", background: "#3B82F6", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
              >
                <Mail size={12} /> Send final booking
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
