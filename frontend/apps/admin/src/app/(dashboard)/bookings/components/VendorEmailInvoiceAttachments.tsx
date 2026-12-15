"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Eye, FileText, Loader2, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bookingApi, type Booking } from "@/lib/api/bookingApi";
import { resolveStaticUrl } from "@/lib/api/companyApi";
import { inventoryApi } from "@/lib/api/vendorApi";
import {
  buildInvoicePdf,
  loadLogoForPdf,
  pdfBytesToBase64,
  pdfBytesToBlobUrl,
  type InvoicePdfModel,
} from "@/lib/export/InvoicePdf";
import { useBookingLatestPricing } from "./useBookingLatestPricing";
import { BANK, COMPANY, buildTotalInvoiceRows, totalInvoiceAmountInWords } from "./BookingTotalInvoiceDocument";
import { formatDate, numberToWords, type InvoiceTableLine } from "./BookingInvoiceTableView";

/**
 * Invoice attachments of the Final booking email on the Stay band.
 *
 *  • Hotel invoice (Product Wise Invoice) — only the accommodation lines of the hotel the email is addressed to.
 *  • Total invoice                         — the whole booking, exactly the "Total Invoice" of the booking's Invoice tab.
 *
 * Both are rendered to PDF in the browser (lib/export/InvoicePdf.ts) from the booking's LATEST pricing sheet — the same
 * source the Invoice tab uses — so the figures always agree with the booking page. The preview shows the very bytes
 * that are attached.
 */

const fmt = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 40) || "invoice";

export type InvoiceAttachmentKind = "hotel" | "total";

export interface BuiltInvoicePdf {
  kind: InvoiceAttachmentKind;
  filename: string;
  bytes: Uint8Array;
}

/**
 * Pricing-sheet hotel rows are labelled `Day N — <Hotel name> – <room> · <price basis>`, so a hotel's lines are the
 * accommodation lines that contain its name as a whole phrase (not as part of a longer hotel name).
 */
export function hotelLinesFor(lines: InvoiceTableLine[], vendorName: string): InvoiceTableLine[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const needle = norm(vendorName);
  if (!needle) return [];
  return lines.filter((l) => {
    if (l.category !== "hotel") return false;
    const hay = norm(l.label);
    const SEP = /[—–\-:·|,()]/;
    let from = 0;
    for (;;) {
      const at = hay.indexOf(needle, from);
      if (at < 0) return false;
      // The name must start the phrase (or follow a "Day N —" style separator) and end it (or precede a "– room" / "· basis"
      // separator), so "Hotel A" never matches "Hotel A Annex" or "Grand Hotel A".
      let i = at - 1;
      while (i >= 0 && hay[i] === " ") i--;
      let j = at + needle.length;
      while (j < hay.length && hay[j] === " ") j++;
      const startsOk = i < 0 || SEP.test(hay[i]);
      const endsOk = j >= hay.length || SEP.test(hay[j]);
      if (startsOk && endsOk) return true;
      from = at + 1;
    }
  });
}

export function useVendorInvoiceAttachments({
  bookingId,
  booking,
  vendorName,
  enabled,
  bookingFailed = false,
}: {
  bookingId: string;
  booking: Booking | null | undefined;
  vendorName: string;
  /** The booking itself could not be loaded — then no invoice can be built and Send must not wait for one. */
  bookingFailed?: boolean;
  /** Only load pricing while the Final booking email of a hotel is open. */
  enabled: boolean;
}) {
  const [attachHotel, setAttachHotel] = useState(false);
  const [attachTotal, setAttachTotal] = useState(false);

  const latest = useBookingLatestPricing(booking ?? null, enabled && !!booking);

  // Same query keys as the booking's Invoice tab, so they are usually served from the cache.
  const logoQuery = useQuery({
    queryKey: ["booking-invoice-logo", bookingId, booking?.agentId],
    queryFn: () => bookingApi.getInvoiceLogo(bookingId),
    enabled: enabled && !!bookingId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const agentQuery = useQuery({
    queryKey: ["booking-invoice-agent", booking?.agentId],
    queryFn: () => inventoryApi.getAgent(booking!.agentId as string),
    enabled: enabled && !!booking?.agentId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const logoUrl = logoQuery.data?.logoUrl ? resolveStaticUrl(logoQuery.data.logoUrl) : undefined;
  const clientAddress = agentQuery.data?.agencyAddress ?? null;

  // The logo is converted once and shared by the preview and the attachment. A failure is reported (not swallowed) so
  // the dialog can say why the invoice has no letterhead logo.
  const pdfLogoQuery = useQuery({
    queryKey: ["invoice-pdf-logo", logoUrl],
    queryFn: async () => {
      try {
        return { logo: await loadLogoForPdf(logoUrl), error: null as string | null };
      } catch (e: any) {
        console.warn("[invoice pdf] logo could not be embedded:", e?.message);
        return { logo: null, error: (e?.message as string) ?? "unknown error" };
      }
    },
    enabled: enabled && !!logoUrl,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const logoError = pdfLogoQuery.data?.error ?? null;
  const logoMissing = !logoQuery.isLoading && !logoUrl && !!logoQuery.data; // company has no logo set

  const loading = enabled && !bookingFailed && (!booking || latest.isLoading || logoQuery.isLoading || pdfLogoQuery.isLoading);
  const ready = !!booking && latest.ready && !latest.isLoading;
  const currency = latest.currency || booking?.currency || "USD";

  const hotelLines = useMemo(() => hotelLinesFor(latest.lines, vendorName), [latest.lines, vendorName]);
  const hotelTotal = useMemo(() => round2(hotelLines.reduce((s, l) => s + (l.total || 0), 0)), [hotelLines]);

  const totalInvoice = useMemo(
    () =>
      booking
        ? buildTotalInvoiceRows({
            booking,
            lines: latest.tripLines,
            additionalLines: latest.additionalLines,
            itinerary: latest.itinerary,
            nprPerUsd: latest.nprPerUsd,
            agentNames: latest.agentNames,
          })
        : null,
    [booking, latest.tripLines, latest.additionalLines, latest.itinerary, latest.nprPerUsd, latest.agentNames],
  );

  const hotelAvailable = ready && hotelLines.length > 0;
  const totalAvailable = ready && !!totalInvoice && totalInvoice.rows.length > 0;

  /** An invoice is switched on and the pricing is still loading — the dialog keeps "Send" disabled meanwhile. */
  const blocking = loading && (attachHotel || attachTotal);

  const buildPdf = useCallback(
    async (kind: InvoiceAttachmentKind): Promise<BuiltInvoicePdf> => {
      if (!booking) throw new Error("The booking has not loaded yet.");
      const logo = pdfLogoQuery.data?.logo ?? null;
      const clientName = booking.agentName || booking.customerName || "";
      const groupName = booking.bookingFileName || booking.itineraryTitle || "";
      const tripCode = booking.bookingFileName || booking.bookingNumber || "";
      const bookingNo = booking.bookingNumber || "booking";
      const common = {
        company: COMPANY,
        bank: BANK,
        logo,
        client: { name: clientName, address: clientAddress },
      };
      const meta = (invoiceDate: string): [string, string][] => [
        ["Invoice No", booking.bookingNumber || "-"],
        ["Invoice Date", invoiceDate || "-"],
        ["Arrival Date", formatDate(booking.departureDate) || "-"],
        ["Departure Date", formatDate(booking.returnDate) || "-"],
        ["Currency", currency],
      ];
      const paxSize = Math.max(1, booking.paxSize ?? booking.adultsCount ?? 1);

      if (kind === "total") {
        if (!totalInvoice) throw new Error("The total invoice is not ready.");
        const model: InvoicePdfModel = {
          ...common,
          title: `Invoice ${bookingNo}`,
          theme: { border: "#2F5597", labelBg: "#B7DEE8", banner: "#ED1C24", invoiceNoAccent: true },
          infoRows: [
            ["Trip Code:", tripCode],
            ["Number of Pax:", String(paxSize)],
            ["Name of Group", groupName],
          ],
          metaRows: meta(formatDate(booking.invoiceDate || booking.createdAt)),
          columns: [
            { header: "S.No.", weight: 7, align: "center" },
            { header: "Description", weight: 16, align: "center" },
            { header: "Particulars", weight: 22 },
            { header: "Invoice Description", weight: 20 },
            { header: "Qty / Pax", weight: 8, align: "center" },
            { header: "Unit Price", weight: 12, align: "right" },
            { header: "Total", weight: 13, align: "right" },
          ],
          rows: totalInvoice.rows.map((r, i) => [
            String(i + 1),
            r.description,
            r.particulars,
            r.invoiceDescription,
            String(r.qty),
            fmt(r.unitPrice),
            fmt(r.total),
          ]),
          totalLabel: "Total Amount",
          totalText: fmt(totalInvoice.grandTotal),
          inWords: totalInvoiceAmountInWords(totalInvoice.grandTotal, currency),
        };
        return { kind, filename: `Invoice-${slug(bookingNo)}-Total.pdf`, bytes: buildInvoicePdf(model) };
      }

      // Hotel (product wise) invoice — only this hotel's accommodation lines.
      const wholeUnits = Math.floor(hotelTotal);
      const cents = String(Math.round((hotelTotal - wholeUnits) * 100)).padStart(2, "0");
      const model: InvoicePdfModel = {
        ...common,
        title: `Invoice ${bookingNo} — ${vendorName}`,
        theme: { border: "#8DB4E2", labelBg: "#DCE6F1", banner: "#FF0000" },
        infoRows: [
          ["Trip Code:", tripCode],
          ["Hotel:", vendorName],
          ["Number of Pax:", String(paxSize)],
        ],
        metaRows: meta(formatDate(booking.createdAt)),
        columns: [
          { header: "S.No.", weight: 7, align: "center" },
          { header: "Particulars", weight: 47 },
          { header: "Invoice Description", weight: 15 },
          { header: "Qty / Pax", weight: 8, align: "right" },
          { header: "Unit Price", weight: 12, align: "right" },
          { header: "Total", weight: 13, align: "right" },
        ],
        rows: hotelLines.map((l, i) => [
          String(i + 1),
          l.label,
          "Accommodation",
          String(l.quantity),
          fmt(l.unitPrice),
          fmt(l.total),
        ]),
        totalLabel: "Total Amount",
        totalText: fmt(hotelTotal),
        inWords: `${numberToWords(wholeUnits)} ${currency === "USD" ? "Dollars" : currency} and ${cents}/100 Only.`,
      };
      return {
        kind,
        filename: `Invoice-${slug(bookingNo)}-${slug(vendorName)}.pdf`,
        bytes: buildInvoicePdf(model),
      };
    },
    [booking, pdfLogoQuery.data, clientAddress, currency, totalInvoice, hotelLines, hotelTotal, vendorName],
  );

  /** The files to put on the email — what the user ticked, nothing else. */
  const buildAttachments = useCallback(async () => {
    const out: { filename: string; contentBase64: string }[] = [];
    if (attachHotel && hotelAvailable) {
      const f = await buildPdf("hotel");
      out.push({ filename: f.filename, contentBase64: pdfBytesToBase64(f.bytes) });
    }
    if (attachTotal && totalAvailable) {
      const f = await buildPdf("total");
      out.push({ filename: f.filename, contentBase64: pdfBytesToBase64(f.bytes) });
    }
    return out;
  }, [attachHotel, attachTotal, hotelAvailable, totalAvailable, buildPdf]);

  return {
    attachHotel,
    setAttachHotel,
    attachTotal,
    setAttachTotal,
    loading,
    failed: bookingFailed,
    logoError,
    logoMissing,
    ready,
    currency,
    hotelLines,
    hotelTotal,
    hotelAvailable,
    totalInvoice,
    totalAvailable,
    blocking,
    buildPdf,
    buildAttachments,
  };
}

export type VendorInvoiceAttachments = ReturnType<typeof useVendorInvoiceAttachments>;

// ── UI ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function InvoiceRow({
  icon,
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
  onPreview,
  previewing,
  previewDisabled,
}: {
  icon: React.ReactNode;
  title: string;
  description: React.ReactNode;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  disabled: boolean;
  onPreview: () => void;
  previewing: boolean;
  previewDisabled: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
      <div className="flex min-w-0 items-start gap-2">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800">{title}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{description}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-[11px]"
          onClick={onPreview}
          disabled={previewDisabled || previewing}
          title="Preview the PDF that will be attached"
        >
          {previewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
          Preview
        </Button>
        <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
      </div>
    </div>
  );
}

export function VendorInvoiceAttachmentsCard({
  invoice,
  vendorName,
  disabled,
}: {
  invoice: VendorInvoiceAttachments;
  vendorName: string;
  disabled?: boolean;
}) {
  const [previewing, setPreviewing] = useState<InvoiceAttachmentKind | null>(null);
  const [preview, setPreview] = useState<{ url: string; filename: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Release the blob URL when the preview closes / the card unmounts.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  async function openPreview(kind: InvoiceAttachmentKind) {
    setError(null);
    setPreviewing(kind);
    try {
      const f = await invoice.buildPdf(kind);
      setPreview({ url: pdfBytesToBlobUrl(f.bytes), filename: f.filename });
    } catch (e: any) {
      setError(e?.message ?? "Couldn't build the invoice preview.");
    } finally {
      setPreviewing(null);
    }
  }

  const { currency } = invoice;
  const status = invoice.loading
    ? "Loading the booking's latest pricing…"
    : invoice.failed
      ? "Couldn't load the booking, so no invoice can be attached."
      : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="mb-2 flex items-start gap-2">
        <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <div>
          <p className="text-xs font-semibold text-slate-800">Invoice (PDF)</p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
            Built from the booking&apos;s latest pricing sheet — the same figures as the Invoice tab. Use Preview to see
            exactly what gets attached.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <InvoiceRow
          icon={<FileText className="h-4 w-4 text-sky-600" />}
          title={`Hotel invoice — ${vendorName || "this hotel"}`}
          description={
            status ??
            (invoice.hotelAvailable ? (
              <>
                Product Wise Invoice with only this hotel&apos;s {invoice.hotelLines.length} line
                {invoice.hotelLines.length === 1 ? "" : "s"} · {currency} {fmt(invoice.hotelTotal)}.
              </>
            ) : (
              <>No accommodation lines for this hotel were found in the pricing sheet, so there is no hotel invoice to attach.</>
            ))
          }
          checked={invoice.attachHotel && invoice.hotelAvailable}
          onCheckedChange={invoice.setAttachHotel}
          disabled={disabled || !invoice.hotelAvailable}
          onPreview={() => openPreview("hotel")}
          previewing={previewing === "hotel"}
          previewDisabled={!invoice.hotelAvailable}
        />
        <InvoiceRow
          icon={<FileText className="h-4 w-4 text-violet-600" />}
          title="Total invoice — whole booking"
          description={
            status ??
            (invoice.totalAvailable && invoice.totalInvoice ? (
              <>
                The Total Invoice of the booking · {currency} {fmt(invoice.totalInvoice.grandTotal)} for{" "}
                {invoice.totalInvoice.paxSize} pax. Optional — tick it to send it along with (or instead of) the hotel
                invoice.
              </>
            ) : (
              <>The total invoice is not available for this booking yet.</>
            ))
          }
          checked={invoice.attachTotal && invoice.totalAvailable}
          onCheckedChange={invoice.setAttachTotal}
          disabled={disabled || !invoice.totalAvailable}
          onPreview={() => openPreview("total")}
          previewing={previewing === "total"}
          previewDisabled={!invoice.totalAvailable}
        />
      </div>

      {error && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}
      {!invoice.loading && (invoice.logoError || invoice.logoMissing) && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {invoice.logoMissing
            ? "The booking agent's company has no logo set, so the invoice goes out without one."
            : `The company logo couldn't be added to the PDF (${invoice.logoError}). The invoice still works, just without the logo.`}
        </div>
      )}
      {!invoice.loading && !invoice.attachHotel && !invoice.attachTotal && (
        <p className="mt-2 text-[11px] text-slate-500">No invoice will be attached.</p>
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
            <DialogDescription className="text-xs">
              {preview?.filename} — this is the file that will be attached to the email.
            </DialogDescription>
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