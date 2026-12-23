"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Download, Eye, Loader2, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Booking } from "@/lib/api/bookingApi";
import { pdfBytesToBase64, pdfBytesToBlobUrl } from "@/lib/export/InvoicePdf";
import { INVOICE_LABEL, useInvoicePdf, type InvoiceKind } from "./useInvoicePdf";

/**
 * Invoice attachments of the Final booking vendor email. Off by default; once switched on, the sender picks the
 * Total Invoice, the Product Wise Invoice, or both. The preview shows the same PDF that gets attached.
 */

const KINDS: InvoiceKind[] = ["total", "product"];
const NONE: Record<InvoiceKind, boolean> = { total: false, product: false };

export function useVendorInvoiceAttachments({
  bookingId,
  booking,
  enabled,
  bookingFailed = false,
}: {
  bookingId: string;
  booking: Booking | null | undefined;
  /** Only load pricing while a Final booking email is open. */
  enabled: boolean;
  bookingFailed?: boolean;
}) {
  const [include, setInclude] = useState(false);
  const [selected, setSelected] = useState(NONE);
  const pdf = useInvoicePdf({ booking: booking?.id === bookingId ? booking : null, enabled });

  const loading = pdf.loading && !bookingFailed;
  const nothingPicked = !selected.total && !selected.product;

  const reset = () => {
    setInclude(false);
    setSelected(NONE);
  };

  /** The files to put on the email — only what the sender switched on and ticked. */
  async function buildAttachments() {
    const out: { filename: string; contentBase64: string }[] = [];
    if (!include) return out;
    for (const kind of KINDS) {
      if (!selected[kind]) continue;
      const file = await pdf.buildPdf(kind);
      out.push({ filename: file.filename, contentBase64: pdfBytesToBase64(file.bytes) });
    }
    return out;
  }

  return {
    include,
    setInclude,
    selected,
    toggle: (kind: InvoiceKind, on: boolean) => setSelected((s) => ({ ...s, [kind]: on })),
    reset,
    loading,
    failed: bookingFailed,
    nothingPicked,
    /** "Send" stays disabled while invoices are switched on but cannot go out as chosen. */
    blocking: include && (loading || bookingFailed || nothingPicked),
    buildPdf: pdf.buildPdf,
    buildAttachments,
  };
}

export type VendorInvoiceAttachments = ReturnType<typeof useVendorInvoiceAttachments>;

export function VendorInvoiceAttachmentsCard({
  invoice,
  disabled,
}: {
  invoice: VendorInvoiceAttachments;
  disabled?: boolean;
}) {
  const [previewing, setPreviewing] = useState<InvoiceKind | null>(null);
  const [preview, setPreview] = useState<{ url: string; filename: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logoWarning, setLogoWarning] = useState<string | null>(null);

  // Release the blob URL when the preview closes / the card unmounts.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  async function openPreview(kind: InvoiceKind) {
    setError(null);
    setPreviewing(kind);
    try {
      const file = await invoice.buildPdf(kind);
      setLogoWarning(file.logoError);
      setPreview({ url: pdfBytesToBlobUrl(file.bytes), filename: file.filename });
    } catch (e: any) {
      setError(e?.message ?? "Couldn't build the invoice preview.");
    } finally {
      setPreviewing(null);
    }
  }

  const unavailable = invoice.loading || invoice.failed;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div>
            <p className="text-xs font-semibold text-slate-800">Invoice attachment (PDF)</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
              {invoice.include ? "Choose one or both invoices." : "No invoice will be attached."}
            </p>
          </div>
        </div>
        <Switch
          checked={invoice.include}
          onCheckedChange={invoice.setInclude}
          disabled={disabled}
          aria-label="Attach invoice PDF"
        />
      </div>

      {invoice.include && (
        <div className="mt-2 space-y-2">
          <p className="text-[11px] leading-snug text-amber-700">
            These invoices show the client details and selling prices of the whole booking. Check before sending them to
            a vendor.
          </p>
          {KINDS.map((kind) => (
            <div key={kind} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-slate-900"
                  checked={invoice.selected[kind]}
                  onChange={(e) => invoice.toggle(kind, e.target.checked)}
                  disabled={disabled}
                />
                {INVOICE_LABEL[kind]}
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={() => openPreview(kind)}
                disabled={unavailable || previewing !== null}
              >
                {previewing === kind ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
                Preview
              </Button>
            </div>
          ))}
          {unavailable ? (
            <p className="text-[11px] text-slate-500">
              {invoice.failed ? "Couldn't load the booking. Switch this off to send without an invoice." : "Loading invoice data…"}
            </p>
          ) : (
            invoice.nothingPicked && (
              <p className="text-[11px] text-rose-600">Select at least one invoice, or switch this off.</p>
            )
          )}
        </div>
      )}

      {(error || logoWarning) && invoice.include && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error ?? `The logo couldn't be added to the PDF (${logoWarning}).`}
        </div>
      )}

      <Dialog
        open={!!preview}
        onOpenChange={(v) => {
          if (!v) setPreview(null);
        }}
      >
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Eye className="h-4 w-4 text-primary" />
              Invoice preview
            </DialogTitle>
            <DialogDescription className="text-xs">{preview?.filename}</DialogDescription>
          </DialogHeader>
          <div className="h-[72vh] min-h-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            {preview && <iframe src={preview.url} title="Invoice preview" className="h-full w-full" />}
          </div>
          <div className="flex justify-end gap-2">
            {preview && (
              <a
                href={preview.url}
                download={preview.filename}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            )}
            <Button size="sm" variant="outline" onClick={() => setPreview(null)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}