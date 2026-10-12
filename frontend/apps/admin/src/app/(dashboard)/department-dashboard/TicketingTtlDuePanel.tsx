"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlarmClock, Plane } from "lucide-react";
import {
  bookingTicketingApi,
  SECTOR_CLASS_LABEL,
  TTL_REMINDER_DAYS,
  type TicketingTtlDueItem,
} from "@/lib/api/bookingTicketingApi";

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kathmandu",
  });

const dueText = (n: number) =>
  n < 0 ? `Overdue by ${Math.abs(n)} day${Math.abs(n) === 1 ? "" : "s"}` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`;

/**
 * "Ticketing time limits due" — flights that are not ticketed yet and whose ticketing time limit is overdue or
 * inside the 5-day reminder window. The same list is pushed to the Ticketing team as a notification every
 * morning at 08:00 (Kathmandu). Each row opens that booking's Ticketing tab. Renders nothing when nothing is due.
 */
export function TicketingTtlDuePanel() {
  const router = useRouter();
  const { data } = useQuery({
    queryKey: ["ticketing-ttl-due"],
    queryFn: () => bookingTicketingApi.ttlDue(),
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const items: TicketingTtlDueItem[] = data ?? [];
  if (items.length === 0) return null;
  const overdue = items.filter((i) => i.overdue).length;

  return (
    <div style={{ background: "#FFF7ED", border: "1px solid #FED7AA", borderRadius: 14, padding: "14px 16px", marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <AlarmClock size={16} color="#C2410C" />
        <span style={{ fontSize: 13.5, fontWeight: 700, color: "#7C2D12" }}>Ticketing time limits due</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "#FFEDD5", color: "#9A3412" }}>
          {items.length}
        </span>
        {overdue > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "#FFE4E6", color: "#BE123C" }}>
            {overdue} overdue
          </span>
        )}
        <span style={{ fontSize: 11.5, color: "#9A3412" }}>
          Issue the ticket before the time limit. A reminder goes out {TTL_REMINDER_DAYS} days ahead.
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((i) => (
          <div
            key={`${i.bookingId}-${i.lineKey}`}
            style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "#fff", border: "1px solid #FFEDD5", borderRadius: 10, padding: "8px 12px" }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                {i.airlineName}
                {i.sectorName ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, color: "#64748B" }}>{i.sectorName}</span> : null}
                {i.flightNumber ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, color: "#64748B" }}>{i.flightNumber}</span> : null}
                {i.pnr ? (
                  <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: "#EFF6FF", color: "#1D4ED8" }}>
                    PNR {i.pnr}
                  </span>
                ) : (
                  <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: "#F1F5F9", color: "#64748B" }}>
                    No PNR
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                {i.bookingNumber}
                {i.customerName ? ` · ${i.customerName}` : ""}
                {i.travelDate ? ` · flies ${i.travelDate}` : ""} · time limit {fmtDateTime(i.ticketingTimeLimit)} (NPT)
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: i.overdue ? "#DC2626" : "#C2410C", whiteSpace: "nowrap" }}>
                {dueText(i.daysToTtl)}
              </span>
              <button
                onClick={() => router.push(`/bookings/${i.bookingId}?tab=ticketing`)}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: 8, border: "none", background: "#F59E0B", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
              >
                <Plane size={12} /> Open ticketing
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
