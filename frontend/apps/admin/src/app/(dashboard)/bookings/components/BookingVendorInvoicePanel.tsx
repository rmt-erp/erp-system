"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BedDouble,
  Bus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Loader2,
  Lock,
  Pencil,
  Plane,
  ReceiptText,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import type { VendorEmailSection } from "@/lib/api/BookingVendorEmailApi";
import {
  fmtInvoiceAmount,
  fmtInvoiceDate,
  VENDOR_INVOICE_CHANGE_HINT,
  VENDOR_INVOICE_CHANGE_LABEL,
  vendorInvoiceApi,
  type InvoiceAccess,
  type VendorInvoiceChange,
  type VendorInvoiceChangeKind,
  type VendorInvoiceHistoryEntry,
  type VendorInvoiceRow,
} from "@/lib/api/VendorInvoiceApi";

export const VENDOR_INVOICES_QUERY_KEY = (bookingId: string) => ["booking-vendor-invoices", bookingId] as const;

const SECTION_ICON: Record<VendorEmailSection, React.ElementType> = {
  stay: BedDouble,
  transport: Bus,
  flight: Plane,
  suppliers: Compass,
};

const HISTORY_LABEL: Record<VendorInvoiceHistoryEntry["action"], string> = {
  recorded: "Invoice recorded",
  edited: "Invoice edited",
  approved: "Approved",
  change_requested: "Change requested",
  change_approved: "Change approved by Admin",
  change_rejected: "Change rejected by Admin",
  reopened: "Sent back to pending",
};

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const fmtWhen = (iso: string) => {
  try {
    return new Date(iso).toLocaleString("en-US", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
};

const errMsg = (e: any) => {
  const m = e?.response?.data?.message ?? e?.message ?? "Something went wrong";
  return Array.isArray(m) ? m.join(", ") : m;
};

/**
 * Vendor Invoices tab — Reservation's invoice verification, one card per vendor of the booking.
 *   Officer  records the vendor's invoice number, received date and amount (editable until approved).
 *   Manager  approves; the approver and date are filled in by the server. Approval blocks the
 *            vendor's services on this booking.
 *   Anyone   with access can ask the Admin to correct an approved invoice or unblock its service.
 */
export function BookingVendorInvoicesPanel({ bookingId, bookingCurrency }: { bookingId: string; bookingCurrency?: string }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: VENDOR_INVOICES_QUERY_KEY(bookingId),
    queryFn: () => vendorInvoiceApi.list(bookingId),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
        <Loader2 className="mx-auto mb-3 h-5 w-5 animate-spin text-slate-400" />
        <p className="text-sm text-slate-400">Loading vendor invoices…</p>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
        {errMsg(error)}
      </div>
    );
  }

  const { access, vendors } = data;
  const approved = vendors.filter((v) => v.locked).length;
  const recorded = vendors.filter((v) => v.invoice).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Chip tone="slate">{vendors.length} vendor{vendors.length === 1 ? "" : "s"}</Chip>
        <Chip tone="amber">{recorded} recorded</Chip>
        <Chip tone="emerald">{approved} approved</Chip>
        <span className="text-slate-400">
          {access.isAdmin
            ? "You can record, approve and decide change requests."
            : access.canApprove && access.canRecord
              ? "You can record and approve invoices."
              : access.canApprove
                ? "You approve the invoices the Reservation Officer records."
                : "You record the invoices; the Reservation Manager approves them."}
        </span>
      </div>

      {vendors.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center">
          <ReceiptText className="mx-auto mb-2 h-8 w-8 text-slate-200" />
          <p className="text-sm text-slate-400">No vendors are selected on this booking yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {vendors.map((row) => (
            <VendorInvoiceCard
              key={`${row.section}|${row.vendorId}|${row.vendorName}`}
              bookingId={bookingId}
              row={row}
              access={access}
              defaultCurrency={bookingCurrency}
            />
          ))}
        </div>
      )}

      <ChangeHistory bookingId={bookingId} />
    </div>
  );
}

// ── One vendor ────────────────────────────────────────────────────────────────

function VendorInvoiceCard({
  bookingId,
  row,
  access,
  defaultCurrency,
}: {
  bookingId: string;
  row: VendorInvoiceRow;
  access: InvoiceAccess;
  defaultCurrency?: string;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"view" | "edit" | "change">("view");
  const [showHistory, setShowHistory] = useState(false);
  const inv = row.invoice;
  const Icon = SECTION_ICON[row.section] ?? ReceiptText;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: VENDOR_INVOICES_QUERY_KEY(bookingId) });
    qc.invalidateQueries({ queryKey: ["vendor-invoice-changes", bookingId] });
    qc.invalidateQueries({ queryKey: ["vendor-invoice-queue"] });
    qc.invalidateQueries({ queryKey: ["booking-vendor-email-vendors", bookingId] });
    qc.invalidateQueries({ queryKey: ["booking", bookingId] });
  };

  const approve = useMutation({
    mutationFn: () => vendorInvoiceApi.approve(bookingId, inv!.id),
    onSuccess: () => {
      toast({ title: "Invoice approved", description: `${row.vendorName}'s services on this booking are now blocked.` });
      refresh();
    },
    onError: (e: any) => toast({ title: "Could not approve", description: errMsg(e), variant: "destructive" }),
  });

  const decide = useMutation({
    mutationFn: (v: { decision: "approve" | "reject"; note?: string }) =>
      vendorInvoiceApi.decideChange(bookingId, row.pendingChange!.id, v.decision, v.note),
    onSuccess: (_r, v) => {
      toast({ title: v.decision === "approve" ? "Change approved" : "Change rejected" });
      refresh();
    },
    onError: (e: any) => toast({ title: "Could not save the decision", description: errMsg(e), variant: "destructive" }),
  });

  const status = !inv ? "none" : row.locked ? "approved" : "pending";

  return (
    <div className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${row.locked ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500">
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-800">{row.vendorName}</p>
            <p className="text-[11px] text-slate-400">
              {row.sectionLabel}
              {row.serviceCount > 0 ? ` · ${row.serviceCount} service${row.serviceCount === 1 ? "" : "s"}` : " · no longer on the itinerary"}
              {row.firstServiceDate ? ` · from ${fmtInvoiceDate(row.firstServiceDate)}` : ""}
            </p>
          </div>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="space-y-3 px-5 py-4">
        {mode === "edit" ? (
          <InvoiceForm
            bookingId={bookingId}
            row={row}
            defaultCurrency={defaultCurrency}
            onDone={() => {
              setMode("view");
              refresh();
            }}
            onCancel={() => setMode("view")}
          />
        ) : !inv ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-400">No invoice recorded yet.</p>
            {access.canRecord && (
              <Button size="sm" onClick={() => setMode("edit")} className="gap-1.5">
                <ReceiptText className="h-3.5 w-3.5" />
                Record invoice
              </Button>
            )}
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-3 text-xs">
              <Field label="Invoice no." value={inv.invoiceNumber} />
              <Field label="Received" value={fmtInvoiceDate(inv.receivedDate)} />
              <Field label="Amount" value={fmtInvoiceAmount(inv.amount, inv.currency)} />
            </dl>
            {inv.notes && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{inv.notes}</p>}
            <p className="text-[11px] text-slate-400">
              Recorded by {inv.recordedByName ?? "—"}
              {row.locked && inv.approvedAt && (
                <>
                  {" · "}
                  <span className="font-medium text-emerald-700">
                    Approved by {inv.approvedByName ?? "—"} on {fmtWhen(inv.approvedAt)}
                  </span>
                </>
              )}
            </p>

            {row.locked && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  This vendor&apos;s services are blocked: no status, PNR, vehicle or note edits, no amendment emails, and no
                  change to the travel dates. Any change goes to the Admin for approval.
                </span>
              </div>
            )}

            {row.pendingChange && (
              <PendingChange
                change={row.pendingChange}
                canDecide={access.isAdmin}
                deciding={decide.isPending}
                onDecide={(decision, note) => decide.mutate({ decision, note })}
              />
            )}

            {mode === "change" && (
              <ChangeRequestForm
                bookingId={bookingId}
                row={row}
                onDone={() => {
                  setMode("view");
                  refresh();
                }}
                onCancel={() => setMode("view")}
              />
            )}

            {mode === "view" && (
              <div className="flex flex-wrap items-center gap-2">
                {!row.locked && access.canRecord && (
                  <Button size="sm" variant="outline" onClick={() => setMode("edit")} className="gap-1.5">
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                )}
                {!row.locked && access.canApprove && (
                  <Button size="sm" onClick={() => approve.mutate()} disabled={approve.isPending} className="gap-1.5">
                    {approve.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                    Approve invoice
                  </Button>
                )}
                {row.locked && !row.pendingChange && (access.canRecord || access.canApprove) && (
                  <Button size="sm" variant="outline" onClick={() => setMode("change")} className="gap-1.5">
                    <Undo2 className="h-3.5 w-3.5" />
                    Request a change
                  </Button>
                )}
                {inv.history?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHistory((s) => !s)}
                    className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-700"
                  >
                    History
                    {showHistory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                )}
              </div>
            )}

            {showHistory && <History entries={inv.history} />}
          </>
        )}
      </div>
    </div>
  );
}

// ── Record / edit ─────────────────────────────────────────────────────────────

function InvoiceForm({
  bookingId,
  row,
  defaultCurrency,
  onDone,
  onCancel,
}: {
  bookingId: string;
  row: VendorInvoiceRow;
  defaultCurrency?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const inv = row.invoice;
  const [invoiceNumber, setInvoiceNumber] = useState(inv?.invoiceNumber ?? "");
  const [receivedDate, setReceivedDate] = useState(inv?.receivedDate?.slice(0, 10) ?? "");
  const [amount, setAmount] = useState(inv ? String(inv.amount) : "");
  const [currency, setCurrency] = useState(inv?.currency ?? defaultCurrency ?? "USD");
  const [notes, setNotes] = useState(inv?.notes ?? "");

  const amountNum = Number(amount);
  const futureDate = !!receivedDate && receivedDate > todayIso();
  const valid =
    invoiceNumber.trim().length > 0 &&
    !!receivedDate &&
    !futureDate &&
    amount.trim() !== "" &&
    Number.isFinite(amountNum) &&
    amountNum >= 0 &&
    currency.trim().length > 0 &&
    !!row.vendorId;

  const save = useMutation({
    mutationFn: () =>
      vendorInvoiceApi.save(bookingId, {
        section: row.section,
        vendorId: row.vendorId,
        invoiceNumber: invoiceNumber.trim(),
        receivedDate,
        amount: Math.round(amountNum * 100) / 100,
        currency: currency.trim().toUpperCase(),
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast({ title: inv ? "Invoice updated" : "Invoice recorded", description: "Waiting for the Reservation Manager to approve." });
      onDone();
    },
    onError: (e: any) => toast({ title: "Could not save the invoice", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1">
          <Label className="text-[11px] text-slate-500">Vendor&apos;s invoice number</Label>
          <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} maxLength={100} placeholder="e.g. INV-2026-0412" />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] text-slate-500">Invoice received on</Label>
          <Input type="date" value={receivedDate} max={todayIso()} onChange={(e) => setReceivedDate(e.target.value)} />
          {futureDate && <p className="text-[10px] text-rose-600">The received date cannot be in the future.</p>}
        </div>
        <div className="grid grid-cols-[1fr_72px] gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-slate-500">Invoice amount</Label>
            <Input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-slate-500">Currency</Label>
            <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={10} />
          </div>
        </div>
        <div className="col-span-2 space-y-1">
          <Label className="text-[11px] text-slate-500">Notes (optional)</Label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!valid || save.isPending} className="gap-1.5">
          {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {inv ? "Save changes" : "Record invoice"}
        </Button>
      </div>
    </form>
  );
}

// ── Change requests ───────────────────────────────────────────────────────────

function ChangeRequestForm({
  bookingId,
  row,
  onDone,
  onCancel,
}: {
  bookingId: string;
  row: VendorInvoiceRow;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const inv = row.invoice!;
  const [kind, setKind] = useState<VendorInvoiceChangeKind>("unblock_service");
  const [reason, setReason] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState(inv.invoiceNumber);
  const [receivedDate, setReceivedDate] = useState(inv.receivedDate.slice(0, 10));
  const [amount, setAmount] = useState(String(inv.amount));

  const amountNum = Number(amount);
  const futureDate = receivedDate > todayIso();
  const changed =
    invoiceNumber.trim() !== inv.invoiceNumber || receivedDate !== inv.receivedDate.slice(0, 10) || amountNum !== Number(inv.amount);
  const valid =
    reason.trim().length > 0 &&
    (kind === "unblock_service" ||
      (changed && invoiceNumber.trim().length > 0 && !!receivedDate && !futureDate && amount.trim() !== "" && Number.isFinite(amountNum) && amountNum >= 0));

  const send = useMutation({
    mutationFn: () =>
      vendorInvoiceApi.requestChange(bookingId, inv.id, {
        kind,
        reason: reason.trim(),
        ...(kind === "correct_invoice"
          ? {
              invoiceNumber: invoiceNumber.trim() !== inv.invoiceNumber ? invoiceNumber.trim() : undefined,
              receivedDate: receivedDate !== inv.receivedDate.slice(0, 10) ? receivedDate : undefined,
              amount: amountNum !== Number(inv.amount) ? Math.round(amountNum * 100) / 100 : undefined,
            }
          : {}),
      }),
    onSuccess: () => {
      toast({ title: "Change request sent", description: "The Admin has been notified." });
      onDone();
    },
    onError: (e: any) => toast({ title: "Could not send the request", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
      <p className="text-xs font-semibold text-amber-900">Request a change — the Admin decides</p>
      <div className="space-y-1.5">
        {(["unblock_service", "correct_invoice"] as VendorInvoiceChangeKind[]).map((k) => (
          <label
            key={k}
            className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 ${kind === k ? "border-amber-400 bg-white" : "border-transparent hover:bg-white/60"}`}
          >
            <input type="radio" name={`kind-${inv.id}`} checked={kind === k} onChange={() => setKind(k)} className="mt-0.5" />
            <span>
              <span className="block text-xs font-semibold text-slate-800">{VENDOR_INVOICE_CHANGE_LABEL[k]}</span>
              <span className="block text-[11px] text-slate-500">{VENDOR_INVOICE_CHANGE_HINT[k]}</span>
            </span>
          </label>
        ))}
      </div>

      {kind === "correct_invoice" && (
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-slate-500">Invoice no.</Label>
            <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-slate-500">Received</Label>
            <Input type="date" value={receivedDate} max={todayIso()} onChange={(e) => setReceivedDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-slate-500">Amount ({inv.currency})</Label>
            <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          {!changed && <p className="col-span-3 text-[10px] text-slate-500">Change at least one value.</p>}
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Why is this needed?</Label>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={2} />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={send.isPending}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => send.mutate()} disabled={!valid || send.isPending} className="gap-1.5">
          {send.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Send to Admin
        </Button>
      </div>
    </div>
  );
}

function PendingChange({
  change,
  canDecide,
  deciding,
  onDecide,
}: {
  change: VendorInvoiceChange;
  canDecide: boolean;
  deciding: boolean;
  onDecide: (decision: "approve" | "reject", note?: string) => void;
}) {
  const [note, setNote] = useState("");
  const p = change.proposed;
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
        <Clock className="h-3.5 w-3.5" />
        Waiting for Admin · {VENDOR_INVOICE_CHANGE_LABEL[change.kind]}
      </div>
      <p className="text-xs text-slate-700">&ldquo;{change.reason}&rdquo;</p>
      {p && (p.invoiceNumber || p.receivedDate || p.amount != null) && (
        <p className="text-[11px] text-slate-600">
          Proposed:{" "}
          {[
            p.invoiceNumber ? `no. ${p.invoiceNumber}` : null,
            p.receivedDate ? `received ${fmtInvoiceDate(p.receivedDate)}` : null,
            p.amount != null ? `amount ${Number(p.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <p className="text-[11px] text-slate-400">
        Requested by {change.requestedByName ?? "—"} · {fmtWhen(change.requestedAt)}
      </p>
      {canDecide && (
        <div className="space-y-2 pt-1">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Note (optional)" className="bg-white" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => onDecide("approve", note)} disabled={deciding} className="gap-1.5">
              {deciding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Approve change
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDecide("reject", note)} disabled={deciding}>
              Reject
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangeHistory({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const { data = [], isLoading } = useQuery({
    queryKey: ["vendor-invoice-changes", bookingId],
    queryFn: () => vendorInvoiceApi.changes(bookingId),
    enabled: open,
    retry: false,
  });
  const decided = useMemo(() => data.filter((c) => c.status !== "pending"), [data]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500"
      >
        Decided change requests
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-100 px-5 py-3">
          {isLoading ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : decided.length === 0 ? (
            <p className="text-xs text-slate-400">No change request has been decided on this booking yet.</p>
          ) : (
            decided.map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">{VENDOR_INVOICE_CHANGE_LABEL[c.kind]}</span>
                  <Chip tone={c.status === "approved" ? "emerald" : "rose"}>{c.status === "approved" ? "Approved" : "Rejected"}</Chip>
                </div>
                <p className="mt-1 text-slate-600">&ldquo;{c.reason}&rdquo;</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {c.requestedByName ?? "—"} → {c.decidedByName ?? "Admin"}
                  {c.decidedAt ? ` · ${fmtWhen(c.decidedAt)}` : ""}
                  {c.decisionNote ? ` · ${c.decisionNote}` : ""}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Small pieces ──────────────────────────────────────────────────────────────

function History({ entries }: { entries: VendorInvoiceHistoryEntry[] }) {
  return (
    <ol className="space-y-1.5 border-l border-slate-200 pl-3">
      {[...entries].reverse().map((h, i) => (
        <li key={`${h.at}-${i}`} className="text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">{HISTORY_LABEL[h.action] ?? h.action}</span>
          {" · "}
          {h.byName ?? "—"} · {fmtWhen(h.at)}
          {h.note ? <span className="block text-slate-400">{h.note}</span> : null}
        </li>
      ))}
    </ol>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="truncate text-sm font-semibold text-slate-800" title={value}>
        {value}
      </dd>
    </div>
  );
}

const CHIP_TONE = {
  slate: "border-slate-200 bg-slate-50 text-slate-600",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rose: "border-rose-200 bg-rose-50 text-rose-700",
} as const;

function Chip({ tone, children }: { tone: keyof typeof CHIP_TONE; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${CHIP_TONE[tone]}`}>{children}</span>;
}

function StatusBadge({ status }: { status: "none" | "pending" | "approved" }) {
  if (status === "approved")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
        <Lock className="h-3 w-3" />
        Approved · blocked
      </span>
    );
  if (status === "pending")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
        <Clock className="h-3 w-3" />
        Awaiting approval
      </span>
    );
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
      <AlertTriangle className="h-3 w-3" />
      No invoice
    </span>
  );
}
