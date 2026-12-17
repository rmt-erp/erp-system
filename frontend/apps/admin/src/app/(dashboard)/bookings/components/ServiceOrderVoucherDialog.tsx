"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, FileText, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/store/auth.store";
import {
  VOUCHER_BORDER,
  VOUCHER_COMPANY_LABEL,
  VOUCHER_DESIGNS,
  voucherDesign,
  NIGHT_COLUMNS,
  NIGHT_ROW,
  nightNameLines,
  VOUCHER_FILL,
  VOUCHER_REMARKS_PT,
  VOUCHER_VALUE_PT,
  buildServiceOrderVoucherPdf,
  designScale,
  signatureLines,
  voucherOverflow,
  withCurrentSignature,
  type Rect,
  type ServiceOrderVoucherData,
  type VoucherCompanyKey,
  type VoucherDateKey,
  type VoucherDesign,
  type VoucherFieldKey,
} from "@/lib/pdf/serviceOrderVoucher";

// Same colours / typography as the PDF builder (lib/pdf/serviceOrderVoucher.ts) — the form below is drawn from the
// very same measurements, so what is edited here is what the PDF shows.
const FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif';
const HEADING_COLOR = "#2B2B2B";
const TEXT_COLOR = "#222222";
const LABEL_COLOR = "#666666";
const ADDRESS_COLOR = "#707070";
/** Baseline of a line box whose line-height equals the font size (Arial metrics: ascent .905, descent .212). */
const BASELINE = 0.8465;
const PAD_X_PT = 5;
const PAD_Y_PT = 4;

const COMPANIES: VoucherCompanyKey[] = ["royal", "rm"];

interface ServiceOrderVoucherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the form opens with: the booking's pre-filled data, or what was saved last time. */
  initial: ServiceOrderVoucherData;
  /** Called with the edited voucher when Save is pressed. The caller closes the dialog. */
  onSave: (data: ServiceOrderVoucherData) => void;
}

export function ServiceOrderVoucherDialog({ open, onOpenChange, initial, onSave }: ServiceOrderVoucherDialogProps) {
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);
  const [draft, setDraft] = useState<ServiceOrderVoucherData>(() => withCurrentSignature(initial, user));
  const [pdfBusy, setPdfBusy] = useState(false);

  // Every time the dialog opens it starts from `initial` (Cancel throws the edits away). The signature block always
  // shows the signed-in user and TODAY's date — a voucher saved yesterday and opened today shows today's date.
  useEffect(() => {
    if (open) setDraft(withCurrentSignature(initial, user));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const design = voucherDesign(draft);
  const overflow = useMemo(() => voucherOverflow(draft), [draft]);
  const set = (key: keyof ServiceOrderVoucherData, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  async function previewPdf() {
    // Opened first (still inside the click) so the browser's pop-up blocker lets it through.
    const win = window.open("", "_blank");
    setPdfBusy(true);
    try {
      const bytes = await buildServiceOrderVoucherPdf(withCurrentSignature(draft, user));
      const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: "application/pdf" }));
      if (win) win.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
    } catch (e: any) {
      win?.close();
      toast({ title: "Could not build the voucher PDF", description: e?.message, variant: "destructive" });
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94vh] flex-col overflow-hidden sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-primary" />
            Service Order Voucher
          </DialogTitle>
          <DialogDescription className="text-xs">
            Pick the company, then click any grey box on the voucher to edit it. Saving attaches this voucher (as a PDF) to the email.
          </DialogDescription>
        </DialogHeader>

        {/* Company */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Company</span>
          <div className="inline-flex rounded-lg border border-input bg-card p-0.5">
            {COMPANIES.map((c) => {
              const active = draft.company === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => set("company", c)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ background: VOUCHER_DESIGNS[c].accent }} />
                  {VOUCHER_COMPANY_LABEL[c]}
                </button>
              );
            })}
          </div>
        </div>

        {/* The voucher */}
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-100 p-3">
          <VoucherCanvas design={design} data={draft} onChange={set} onRows={(nightRows) => setDraft((d) => ({ ...d, nightRows }))} />
        </div>

        {overflow.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Too long to fit its box on the PDF: {overflow.join(", ")}. The text will be cut short with “…” — please shorten it.</span>
          </div>
        )}

        <DialogFooter className="mt-1 gap-2 border-t border-border/60 pt-3 sm:justify-between">
          <Button type="button" variant="outline" size="sm" onClick={previewPdf} disabled={pdfBusy} className="gap-1.5">
            {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            Preview PDF
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={() => onSave(withCurrentSignature(draft, user))} className="gap-1.5">
              <Save className="h-3.5 w-3.5" />
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── The voucher, drawn from the shared design spec ──────────────────────────

function VoucherCanvas({
  design: d,
  data,
  onChange,
  onRows,
}: {
  design: VoucherDesign;
  data: ServiceOrderVoucherData;
  onChange: (key: keyof ServiceOrderVoucherData, value: string) => void;
  onRows: (rows: NonNullable<ServiceOrderVoucherData["nightRows"]>) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const k = designScale(d); // points per design pixel
  const scale = width > 0 ? width / d.W : 1;
  // The black design has an empty strip under its footer bar — don't show it.
  const viewH = Math.min(d.H, d.footer.rect[1] + d.footer.rect[3] + 26);
  const [nx, ny] = d.nudge;

  const abs = (r: Rect): CSSProperties => ({ position: "absolute", left: r[0], top: r[1], width: r[2], height: r[3] });

  const text = (
    str: string,
    x: number,
    base: number,
    size: number,
    opts: { bold?: boolean; color: string; align?: "l" | "r" | "c" },
    key?: string,
  ): ReactNode => {
    const style: CSSProperties = {
      position: "absolute",
      top: base + ny - BASELINE * size,
      fontFamily: FONT,
      fontSize: size,
      lineHeight: `${size}px`,
      fontWeight: opts.bold ? 700 : 400,
      color: opts.color,
      whiteSpace: "nowrap",
      pointerEvents: "none",
    };
    if (opts.align === "r") Object.assign(style, { right: d.W - (x + nx), textAlign: "right" });
    else if (opts.align === "c") Object.assign(style, { left: x + nx - 600, width: 1200, textAlign: "center" });
    else Object.assign(style, { left: x + nx });
    return (
      <div key={key ?? `${str}-${x}-${base}`} style={style}>
        {str}
      </div>
    );
  };

  const inputStyle = (r: Rect): CSSProperties => ({
    ...abs(r),
    boxSizing: "border-box",
    border: `1px solid ${VOUCHER_BORDER}`,
    background: VOUCHER_FILL,
    padding: `0 ${PAD_X_PT / k}px`,
    fontFamily: FONT,
    fontSize: VOUCHER_VALUE_PT / k,
    color: TEXT_COLOR,
    outline: "none",
    borderRadius: 0,
  });

  const focusOn = (e: { currentTarget: HTMLElement }) => {
    e.currentTarget.style.boxShadow = `inset 0 0 0 1.5px ${d.accent}`;
    e.currentTarget.style.background = "#FFFFFF";
  };
  const focusOff = (e: { currentTarget: HTMLElement }) => {
    e.currentTarget.style.boxShadow = "none";
    e.currentTarget.style.background = VOUCHER_FILL;
  };

  const field = (r: Rect, key: VoucherFieldKey | VoucherDateKey, label: string) => (
    <input
      key={key}
      type="text"
      aria-label={label}
      value={data[key]}
      onChange={(e) => onChange(key, e.target.value)}
      onFocus={focusOn}
      onBlur={focusOff}
      style={inputStyle(r)}
    />
  );

  return (
    <div ref={wrapRef} className="mx-auto w-full max-w-[1100px]">
      <div
        style={{ width: "100%", height: viewH * scale, position: "relative", overflow: "hidden", background: "#fff", boxShadow: "0 1px 6px rgba(0,0,0,.18)" }}
      >
        <div style={{ width: d.W, height: viewH, position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "top left", background: "#fff" }}>
          {d.topBar > 0 && <div style={{ ...abs([0, 0, d.W, d.topBar]), background: d.accent }} />}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={d.logo.src} alt="" draggable={false} style={{ ...abs(d.logo.rect), objectFit: "fill", userSelect: "none" }} />

          {text(d.name, d.companyRight, d.companyBase, d.companySize, { bold: true, color: TEXT_COLOR, align: "r" }, "company")}
          {text(d.address, d.addressRight, d.addressBase, d.addressSize, { color: ADDRESS_COLOR, align: "r" }, "address")}
          <div style={{ ...abs(d.tpin.rect), background: d.accent }} />
          {text(d.tpin.text, d.tpin.rect[0] + d.tpin.rect[2] / 2, d.tpin.base, d.tpin.size, { bold: true, color: "#FFFFFF", align: "c" }, "tpin")}

          {text(d.title ?? "SERVICE ORDER VOUCHER", d.heading.x, d.heading.base, d.heading.size, { bold: true, color: HEADING_COLOR }, "heading")}
          <div style={{ ...abs(d.heading.underline), background: d.accent }} />

          {d.fields.map((f) => (
            <FragmentKeyed key={f.key}>
              {text(f.label, f.labelX, f.labelBase, d.labelSize, { bold: true, color: LABEL_COLOR }, `l-${f.key}`)}
              {field(f.box, f.key, f.label)}
            </FragmentKeyed>
          ))}

          {d.cards.map((c) => {
            const titleW = measureBold(c.title, d.cardTitleSize);
            return (
              <FragmentKeyed key={c.title}>
                <div style={{ ...abs(c.rect), boxSizing: "border-box", border: `1px solid ${VOUCHER_BORDER}`, background: "#fff" }} />
                <div style={{ ...abs(c.accent), background: d.accent }} />
                {text(c.title, c.titleX, d.cardTitleBase, d.cardTitleSize, { bold: true, color: TEXT_COLOR }, `t-${c.title}`)}
                {c.note && text(c.note, c.titleX + titleW + d.noteGap, d.cardTitleBase, d.noteSize, { color: LABEL_COLOR }, `n-${c.title}`)}
                {text("Check In Date", c.inLabelX, d.cardLabelBase, d.cardLabelSize, { bold: true, color: LABEL_COLOR }, `ci-${c.title}`)}
                {text("Check Out Date", c.outLabelX, d.cardLabelBase, d.cardLabelSize, { bold: true, color: LABEL_COLOR }, `co-${c.title}`)}
                {field(c.inBox, c.inKey, `${c.title} — check in date`)}
                {field(c.outBox, c.outKey, `${c.title} — check out date`)}
              </FragmentKeyed>
            );
          })}

          {d.service && (
            <>
          {text("Service Required", d.service.labelX, d.service.labelBase, d.cardLabelSize, { bold: true, color: LABEL_COLOR }, "service-label")}
          <textarea
            aria-label="Service Required"
            value={data.serviceRequired}
            onChange={(e) => onChange("serviceRequired", e.target.value)}
            onFocus={focusOn}
            onBlur={focusOff}
            style={{
              ...inputStyle(d.service.box),
              padding: `${PAD_Y_PT / k}px ${PAD_X_PT / k}px`,
              fontSize: VOUCHER_REMARKS_PT / k,
              lineHeight: 1.25,
              resize: "none",
            }}
          />
            </>
          )}

          {d.table && (
            <div style={{ ...abs(d.table), overflow: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: d.labelSize * 1.15 }}>
                <thead>
                  <tr>
                    {NIGHT_COLUMNS.map(([title, share]) => (
                      <th key={title} style={{ width: `${share * 100}%`, height: d.labelSize * NIGHT_ROW, background: d.accent, color: "#FFFFFF", border: `1px solid ${VOUCHER_BORDER}`, textAlign: "left", padding: "0 4px" }}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(data.nightRows ?? []).map((row, i) => (
                    <tr key={i}>
                      {NIGHT_COLUMNS.map(([title, , key]) => (
                        <td key={key} style={{ height: d.labelSize * NIGHT_ROW, border: `1px solid ${VOUCHER_BORDER}`, padding: 0 }}>
                          {key === "name" ? (
                            // One row = one room: guests sharing it are listed one per line (Enter adds a line).
                            <textarea
                              aria-label={`${title}, row ${i + 1}`}
                              value={row[key]}
                              rows={nightNameLines(row[key]).length}
                              onChange={(e) => onRows((data.nightRows ?? []).map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)))}
                              style={{ display: "block", width: "100%", border: 0, background: "transparent", font: "inherit", padding: "0 4px", resize: "none", overflow: "hidden", lineHeight: `${d.labelSize * NIGHT_ROW}px` }}
                            />
                          ) : (
                            <input
                              aria-label={`${title}, row ${i + 1}`}
                              value={row[key]}
                              onChange={(e) => onRows((data.nightRows ?? []).map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)))}
                              style={{ width: "100%", border: 0, background: "transparent", font: "inherit", padding: "0 4px" }}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {d.remarks && (
            <>
          {text("REMARKS", d.remarks.labelX, d.remarks.labelBase, d.cardLabelSize, { bold: true, color: LABEL_COLOR }, "remarks-label")}
          <textarea
            aria-label="Remarks"
            value={data.remarks}
            onChange={(e) => onChange("remarks", e.target.value)}
            onFocus={focusOn}
            onBlur={focusOff}
            style={{
              ...inputStyle(d.remarks.box),
              padding: `${PAD_Y_PT / k}px ${PAD_X_PT / k}px`,
              fontSize: VOUCHER_REMARKS_PT / k,
              lineHeight: 1.25,
              resize: "none",
            }}
          />
            </>
          )}

          <div style={{ ...abs(d.signature.line), background: HEADING_COLOR }} />
          {signatureLines(data).map((t, i) =>
            text(t, d.signature.x, d.signature.bases[i], d.signature.size, { color: TEXT_COLOR }, `sig-${i}`),
          )}

          <div style={{ ...abs(d.footer.rect), background: d.accent }} />
          {text(d.footer.text, d.footer.rect[0] + d.footer.rect[2] / 2, d.footer.base, d.footer.size, { bold: true, color: "#FFFFFF", align: "c" }, "footer")}
        </div>
      </div>
    </div>
  );
}

function FragmentKeyed({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Width in design px of bold Arial text — measured on a canvas (falls back to an average glyph width). */
let measureCtx: CanvasRenderingContext2D | null | undefined;
function measureBold(str: string, sizePx: number): number {
  if (measureCtx === undefined) {
    measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  }
  if (!measureCtx) return str.length * sizePx * 0.58;
  measureCtx.font = `700 ${sizePx}px ${FONT}`;
  return measureCtx.measureText(str).width;
}