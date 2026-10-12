"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, ReceiptText, ShieldCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { VENDOR_EMAIL_SECTION_LABEL } from "@/lib/api/BookingVendorEmailApi";
import {
  fmtInvoiceAmount,
  fmtInvoiceDate,
  VENDOR_INVOICE_CHANGE_LABEL,
  vendorInvoiceApi,
  type InvoiceQueueAwaiting,
  type InvoiceQueueChange,
} from "@/lib/api/VendorInvoiceApi";

const errMsg = (e: any) => {
  const m = e?.response?.data?.message ?? e?.message ?? "Something went wrong";
  return Array.isArray(m) ? m.join(", ") : m;
};

const link = (bookingId: string) => `/bookings/${bookingId}?tab=vendor-invoices`;

/**
 * Vendor invoices that need a decision from the signed-in user:
 *   Reservation Manager → invoices the Officer recorded and that await approval.
 *   Admin               → open requests to correct an approved invoice or unblock its service.
 * Renders nothing for everyone else, and while there is nothing to decide.
 */
export function VendorInvoiceQueuePanel() {
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["vendor-invoice-queue"],
    queryFn: () => vendorInvoiceApi.queue(),
    refetchInterval: 2 * 60_000,
    retry: false,
  });

  const refresh = (bookingId: string) => {
    qc.invalidateQueries({ queryKey: ["vendor-invoice-queue"] });
    qc.invalidateQueries({ queryKey: ["booking-vendor-invoices", bookingId] });
    qc.invalidateQueries({ queryKey: ["department-dashboard"] });
  };

  const approve = useMutation({
    mutationFn: (i: InvoiceQueueAwaiting) => vendorInvoiceApi.approve(i.bookingId, i.invoiceId),
    onMutate: (i) => setBusyId(i.invoiceId),
    onSuccess: (_r, i) => {
      toast({ title: "Invoice approved", description: `${i.vendorName} · ${i.bookingNumber ?? ""} is now blocked.` });
      refresh(i.bookingId);
    },
    onError: (e: any) => toast({ title: "Could not approve", description: errMsg(e), variant: "destructive" }),
    onSettled: () => setBusyId(null),
  });

  const decide = useMutation({
    mutationFn: (v: { c: InvoiceQueueChange; decision: "approve" | "reject" }) =>
      vendorInvoiceApi.decideChange(v.c.bookingId, v.c.changeId, v.decision),
    onMutate: (v) => setBusyId(v.c.changeId),
    onSuccess: (_r, v) => {
      toast({ title: v.decision === "approve" ? "Change approved" : "Change rejected" });
      refresh(v.c.bookingId);
    },
    onError: (e: any) => toast({ title: "Could not save the decision", description: errMsg(e), variant: "destructive" }),
    onSettled: () => setBusyId(null),
  });

  if (!data) return null;
  const awaiting = data.access.canApprove ? data.awaitingApproval : [];
  const changes = data.access.isAdmin ? data.changeRequests : [];
  if (awaiting.length === 0 && changes.length === 0) return null;

  return (
    <div style={{ background: "#F0F9FF", border: "1px solid #BAE6FD", borderRadius: 14, padding: "14px 16px", marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <ReceiptText size={16} color="#0369A1" />
        <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0C4A6E" }}>Vendor invoices</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "#E0F2FE", color: "#075985" }}>
          {awaiting.length + changes.length}
        </span>
        <span style={{ fontSize: 11.5, color: "#075985" }}>
          {awaiting.length > 0 && "Approving an invoice blocks that vendor's services on the booking."}
          {awaiting.length > 0 && changes.length > 0 && " "}
          {changes.length > 0 && "Change requests need the Admin's decision."}
        </span>
      </div>

      {awaiting.length > 0 && (
        <Section title="Awaiting your approval">
          {awaiting.map((i) => (
            <Row
              key={i.invoiceId}
              onOpen={() => router.push(link(i.bookingId))}
              title={`${i.bookingNumber ?? "Booking"} · ${i.vendorName}`}
              meta={`${VENDOR_EMAIL_SECTION_LABEL[i.section] ?? i.section} · ${i.invoiceNumber} · received ${fmtInvoiceDate(i.receivedDate)} · ${fmtInvoiceAmount(i.amount, i.currency)}${i.recordedByName ? ` · by ${i.recordedByName}` : ""}`}
            >
              <ActionButton primary busy={busyId === i.invoiceId} onClick={() => approve.mutate(i)}>
                <ShieldCheck size={13} /> Approve
              </ActionButton>
            </Row>
          ))}
        </Section>
      )}

      {changes.length > 0 && (
        <Section title="Change requests">
          {changes.map((c) => (
            <Row
              key={c.changeId}
              onOpen={() => router.push(link(c.bookingId))}
              title={`${c.bookingNumber ?? "Booking"} · ${c.vendorName ?? "Vendor"} — ${VENDOR_INVOICE_CHANGE_LABEL[c.kind]}`}
              meta={`“${c.reason}”${c.requestedByName ? ` · ${c.requestedByName}` : ""}`}
            >
              <ActionButton primary busy={busyId === c.changeId} onClick={() => decide.mutate({ c, decision: "approve" })}>
                <CheckCircle2 size={13} /> Approve
              </ActionButton>
              <ActionButton busy={false} disabled={busyId === c.changeId} onClick={() => decide.mutate({ c, decision: "reject" })}>
                Reject
              </ActionButton>
            </Row>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#0369A1", marginBottom: 5 }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{children}</div>
    </div>
  );
}

function Row({ title, meta, onOpen, children }: { title: string; meta: string; onOpen: () => void; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "#fff", border: "1px solid #E0F2FE", borderRadius: 10, padding: "8px 12px" }}>
      <button type="button" onClick={onOpen} style={{ textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer", minWidth: 0, flex: "1 1 260px" }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{title}</div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{meta}</div>
      </button>
      <div style={{ display: "flex", gap: 6 }}>{children}</div>
    </div>
  );
}

function ActionButton({
  children, onClick, busy, primary, disabled,
}: { children: React.ReactNode; onClick: () => void; busy: boolean; primary?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, padding: "6px 12px", borderRadius: 8,
        cursor: busy || disabled ? "not-allowed" : "pointer", opacity: busy || disabled ? 0.6 : 1,
        border: primary ? "1px solid #0369A1" : "1px solid #CBD5E1",
        background: primary ? "#0369A1" : "#fff",
        color: primary ? "#fff" : "#475569",
      }}
    >
      {busy && <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />}
      {children}
    </button>
  );
}
