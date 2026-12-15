"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Download,
  Eye,
  Layers,
  Loader2,
  Lock,
  Mail,
  Paperclip,
  Pencil,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { EmailSignatureOption, useEmailSignatureChoice } from "@/components/email-signature-option";
import { bookingApi, type BookingPackageInfo } from "@/lib/api/bookingApi";
import { useVendorInvoiceAttachments, VendorInvoiceAttachmentsCard } from "./VendorEmailInvoiceAttachments";
import { buildActivityListPdfForBooking, buildRoomingListPdfForBooking } from "@/lib/export/RoomingListPdf";
import {
  VOUCHER_COMPANY_LABEL,
  buildServiceOrderVoucherPdf,
  bytesToBase64,
  voucherDataFromPrefill,
  voucherFileName,
  withCurrentSignature,
  type ServiceOrderVoucherData,
} from "@/lib/pdf/serviceOrderVoucher";
import { useAuthStore } from "@/store/auth.store";
import { ServiceOrderVoucherDialog } from "./ServiceOrderVoucherDialog";
import {
  bookingVendorEmailApi,
  FINAL_EMAIL_LEAD_DAYS,
  VENDOR_EMAIL_KIND_HINT,
  VENDOR_EMAIL_KIND_LABEL,
  VENDOR_EMAIL_SECTION_LABEL,
  type VendorEmailKind,
  type VendorEmailSection,
  type VendorEmailVendorRow,
} from "@/lib/api/BookingVendorEmailApi";

// CKEditor touches `window` on mount — client-only, same editor as every other compose surface.
const RichTextEditor = dynamic(
  () => import("@/app/(dashboard)/bookings/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ minHeight: 260 }}>
        Loading editor…
      </div>
    ),
  },
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AMENDMENT_NOTE_MARKER = "[Describe the change here]";
const KINDS: VendorEmailKind[] = ["preliminary", "amendment", "final"];

const KIND_CHIP: Record<VendorEmailKind, string> = {
  preliminary: "border-sky-200 bg-sky-50 text-sky-700",
  amendment: "border-amber-200 bg-amber-50 text-amber-800",
  final: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const fmtWhen = (iso: string) => {
  try {
    return format(new Date(iso), "d MMM, HH:mm");
  } catch {
    return iso;
  }
};

// ── To / CC / BCC chips ───────────────────────────────────────────────────────────

function EmailChips({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const parts = draft
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };

  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5">
        {values.map((v) => {
          const ok = EMAIL_RE.test(v);
          return (
            <span
              key={v}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                ok ? "border-slate-200 bg-slate-50 text-slate-700" : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
              title={ok ? undefined : "This doesn't look like an email address"}
            >
              {v}
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={10} />
              </button>
            </span>
          );
        })}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === ";") {
              e.preventDefault();
              commit();
            } else if (e.key === "Backspace" && !draft && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={commit}
          placeholder={values.length ? "" : placeholder}
          className="min-w-[160px] flex-1 border-none bg-transparent text-xs outline-none placeholder:text-muted-foreground/80"
        />
      </div>
    </div>
  );
}

// ── The button on the coloured band + the compose dialog ───────────────────

interface SectionVendorEmailButtonProps {
  bookingId: string;
  /** The QT / booking number — shown in the dialog; the email is about this booking only. */
  bookingNumber?: string | null;
  section: VendorEmailSection;
  /** Multi-package bookings: lets the email be limited to one itinerary. */
  packages?: BookingPackageInfo[];
  /**
   * Open the SAME dialog from somewhere else (e.g. the Ticketing tab's "Email airline"): no band button is drawn, the
   * parent owns open / close, and the dialog can start on a given email kind and vendor (matched by id or name).
   */
  controlled?: { open: boolean; onClose: () => void; kind?: VendorEmailKind; vendorId?: string | null; vendorName?: string | null };
}

// ── Files the sender attaches by hand to the FLIGHT "Final booking" email ─────
const ATTACH_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx";
const ATTACH_EXT = /\.(pdf|jpe?g|png|webp|docx?|xlsx?)$/i;
const ATTACH_MAX_FILES = 10;
const ATTACH_MAX_EACH = 5 * 1024 * 1024;
/** The request body is capped at 10 MB (base64 adds a third), so keep the sum well under that. */
const ATTACH_MAX_TOTAL = 6 * 1024 * 1024;

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function AttachFilesCard({
  files,
  onAdd,
  onRemove,
  disabled,
}: {
  files: File[];
  onAdd: (picked: File[]) => void;
  onRemove: (index: number) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div>
            <p className="text-xs font-semibold text-slate-800">Attach files</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
              {files.length === 0
                ? "Add the tickets or any other files — they are attached to this email when you send. PDF, image, Word or Excel, up to 5 MB each."
                : `${files.length} file${files.length === 1 ? "" : "s"} (${fmtSize(total)}) will be attached when you send.`}
            </p>
          </div>
        </div>
        <div className="shrink-0">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ATTACH_ACCEPT}
            className="hidden"
            tabIndex={-1}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = ""; // so picking the same file again still fires onChange
              if (picked.length) onAdd(picked);
            }}
          />
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs" disabled={disabled} onClick={() => inputRef.current?.click()}>
            <Upload className="h-3 w-3" />
            Add files
          </Button>
        </div>
      </div>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${i}`} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2 py-1">
              <span className="min-w-0 truncate text-xs text-slate-700" title={f.name}>
                {f.name}
                <span className="ml-1.5 text-[11px] text-slate-400">{fmtSize(f.size)}</span>
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(i)}
                title="Remove this file"
                aria-label={`Remove ${f.name}`}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * "Email vendor" on the Stay / Transport / Flight / Activity-suppliers bands of the booking's
 * Itinerary table. It opens a compose screen for ONE vendor of ONE booking: pick the email
 * (preliminary booking · amendment · final booking with vouchers), pick the vendor, review the
 * pre-filled draft, send. The draft comes from the saved Email Templates of the matching
 * `vendor_*` category (or the built-in standard text) with the booking's services table merged in.
 */
export function SectionVendorEmailButton({ bookingId, bookingNumber, section, packages = [], controlled }: SectionVendorEmailButtonProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const sectionLabel = VENDOR_EMAIL_SECTION_LABEL[section];
  const isMultiPackage = packages.length > 1;

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlled ? controlled.open : internalOpen;
  const setOpen = (v: boolean) => {
    if (controlled) {
      if (!v) controlled.onClose();
    } else setInternalOpen(v);
  };
  const [kind, setKind] = useState<VendorEmailKind>("preliminary");
  const [itineraryId, setItineraryId] = useState<string | null>(null);
  const [vendorId, setVendorId] = useState<string | null>(null);
  /** Transport: which vehicle-number card (`vendorId|number`) was clicked, so only THAT card is highlighted — not every vehicle of the same transport. */
  const [vehicleKey, setVehicleKey] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  /** Bumped on open / after a send so a draft is always built fresh from the server. */
  const [nonce, setNonce] = useState(0);

  // Draft being edited.
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [attachVouchers, setAttachVouchers] = useState(true);
  const [attachRooming, setAttachRooming] = useState(true);
  const [roomingPreviewBusy, setRoomingPreviewBusy] = useState(false);
  // The guest list PDF shown in the preview popup (null = closed).
  const [roomingPreview, setRoomingPreview] = useState<{ url: string; filename: string } | null>(null);
  // Final hotel email: the Service Order Voucher (PDF). `voucherSaved` = what the sender saved in the Preview / Edit dialog
  // (null until then → the booking's pre-filled voucher is attached as it is).
  const [voucherOpen, setVoucherOpen] = useState(false);
  // Stay final email: Pre / Post night vouchers. Each is attached only once saved and while its switch is on.
  const [nightSaved, setNightSaved] = useState<Partial<Record<"pre" | "post", ServiceOrderVoucherData>>>({});
  const [nightOff, setNightOff] = useState<Partial<Record<"pre" | "post", boolean>>>({});
  const [nightOpen, setNightOpen] = useState<"pre" | "post" | null>(null);
  const [voucherSaved, setVoucherSaved] = useState<ServiceOrderVoucherData | null>(null);
  // Flight "Final booking" email: files the sender attaches by hand.
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const signature = useEmailSignatureChoice(open);

  const vendorsQuery = useQuery({
    queryKey: ["booking-vendor-email-vendors", bookingId, section, nonce],
    queryFn: () => bookingVendorEmailApi.vendors(bookingId, section),
    enabled: open,
    refetchOnWindowFocus: false,
    // Always rebuilt from the latest booking (after an amendment / update) — never served from cache.
    gcTime: 0,
    refetchOnMount: "always",
  });

  const vendors = useMemo<VendorEmailVendorRow[]>(() => {
    const all = vendorsQuery.data?.vendors ?? [];
    if (!itineraryId) return all;
    return all.filter((v) => v.itineraryIds.length === 0 || v.itineraryIds.includes(itineraryId));
  }, [vendorsQuery.data, itineraryId]);

  // Transport: the itinerary's transport services ("Which transport?") and the vendors that were only picked in the
  // itinerary table's Vehicle Number column ("Which vendor?") are listed apart. Every other section: one list.
  const serviceVendors = useMemo(
    () => (section === "transport" ? vendors.filter((v) => v.group !== "vehicle") : vendors),
    [vendors, section],
  );
  // A vehicle-group vendor whose every day already has a vehicle number is shown through the merged vehicle-number cards
  // only; one card per vendor stays just for vendors that still have days without a number.
  const vehicleVendors = useMemo(
    () =>
      section === "transport"
        ? vendors.filter(
            (v) => v.group === "vehicle" && ((v.vehicleDays ?? []).length === 0 || (v.vehicleDays ?? []).some((d) => d.numbers.length === 0)),
          )
        : [],
    [vendors, section],
  );

  // Transport: every vehicle number selected on the itinerary table, merged into ONE entry per distinct number (spacing /
  // case ignored) no matter how many vendor rows it appears under. The entry keeps all of its data: each vendor it is
  // booked under, with the dates it runs on for that vendor. Choosing a vendor line picks that vendor's email.
  type VehicleDate = { date: string | null; dayNumber: number };
  type VehicleNumberEntry = {
    norm: string;
    number: string;
    vendors: { vendor: VendorEmailVendorRow; dates: VehicleDate[] }[];
  };
  const vehicleNumberEntries = useMemo<VehicleNumberEntry[]>(() => {
    if (section !== "transport") return [];
    const byNumber = new Map<string, VehicleNumberEntry>();
    for (const v of vendors) {
      for (const d of v.vehicleDays ?? []) {
        for (const raw of d.numbers) {
          const no = raw.trim();
          if (!no) continue;
          const norm = no.replace(/\s+/g, "").toUpperCase();
          let entry = byNumber.get(norm);
          if (!entry) {
            entry = { norm, number: no, vendors: [] };
            byNumber.set(norm, entry);
          }
          let vr = entry.vendors.find((x) => x.vendor.vendorId === v.vendorId);
          if (!vr) {
            vr = { vendor: v, dates: [] };
            entry.vendors.push(vr);
          }
          if (!vr.dates.some((x) => x.date === d.date && x.dayNumber === d.dayNumber)) vr.dates.push({ date: d.date, dayNumber: d.dayNumber });
        }
      }
    }
    const out = Array.from(byNumber.values());
    out.forEach((e) => {
      e.vendors.forEach((vr) => vr.dates.sort((x, y) => (x.date ?? "").localeCompare(y.date ?? "") || x.dayNumber - y.dayNumber));
    });
    return out;
  }, [vendors, section]);

  const selectedVendor = vendors.find((v) => v.vendorId === vendorId) ?? null;
  // Transport: the vehicle-number card that is picked (if any). ONE vehicle number = ONE email covering every transport
  // item that carries it (all dates, in date order), so the number — not a single vendor line — decides the draft.
  const selectedVehicle = useMemo(
    () => (vehicleKey ? vehicleNumberEntries.find((e) => vehicleKey.endsWith(`|${e.norm}`)) ?? null : null),
    [vehicleKey, vehicleNumberEntries],
  );
  // Every vendor this email goes to: all vendors the picked vehicle number runs under, else just the picked vendor.
  const involvedVendors = useMemo<VendorEmailVendorRow[]>(
    () => (selectedVehicle ? selectedVehicle.vendors.map((x) => x.vendor) : selectedVendor ? [selectedVendor] : []),
    [selectedVehicle, selectedVendor],
  );

  // No vendor picked (dialog reopened, itinerary changed, email sent) → no vehicle-number card is picked either.
  useEffect(() => {
    if (!vendorId) setVehicleKey(null);
  }, [vendorId]);

  // Opened from outside (Ticketing tab): start on the requested email kind, then pick the requested vendor once the list is in.
  const presetVendorPending = useRef(false);
  const controlledOpen = controlled?.open ?? false;
  useEffect(() => {
    if (!controlled || !controlledOpen) return;
    setKind(controlled.kind ?? "preliminary");
    setItineraryId(null);
    setVendorId(null);
    setTemplateId(null);
    setAttachedFiles([]);
    presetVendorPending.current = !!(controlled.vendorId || controlled.vendorName);
    setNonce((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledOpen]);
  useEffect(() => {
    if (!controlled || !controlledOpen || !presetVendorPending.current || !vendorsQuery.data) return;
    presetVendorPending.current = false;
    const all = vendorsQuery.data.vendors ?? [];
    const name = (controlled.vendorName ?? "").trim().toLowerCase();
    const match =
      all.find((v) => !!controlled.vendorId && v.vendorId === controlled.vendorId) ??
      (name ? all.find((v) => v.vendorName.trim().toLowerCase() === name) : undefined);
    if (match) setVendorId(match.vendorId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledOpen, vendorsQuery.data]);

  const flightFinal = kind === "final" && section === "flight";
  const addAttachedFiles = (picked: File[]) => {
    const next = [...attachedFiles];
    for (const f of picked) {
      if (!ATTACH_EXT.test(f.name)) {
        toast({ title: "Unsupported file", description: `"${f.name}" — attach a PDF, image, Word or Excel file.`, variant: "destructive" });
        continue;
      }
      if (f.size > ATTACH_MAX_EACH) {
        toast({ title: "File too large", description: `"${f.name}" is over 5 MB.`, variant: "destructive" });
        continue;
      }
      if (next.some((x) => x.name === f.name && x.size === f.size)) continue; // already added
      if (next.length >= ATTACH_MAX_FILES) {
        toast({ title: "Too many files", description: `You can attach at most ${ATTACH_MAX_FILES} files.`, variant: "destructive" });
        break;
      }
      if (next.reduce((sum, x) => sum + x.size, 0) + f.size > ATTACH_MAX_TOTAL) {
        toast({ title: "Attachments too large", description: "All attachments together must be 6 MB or less.", variant: "destructive" });
        continue;
      }
      next.push(f);
    }
    setAttachedFiles(next);
  };

  const composeQuery = useQuery({
    queryKey: ["booking-vendor-email-compose", bookingId, section, kind, vendorId, itineraryId, selectedVehicle?.norm ?? null, templateId, nonce],
    queryFn: () =>
      bookingVendorEmailApi.compose(bookingId, {
        kind,
        section,
        vendorId: vendorId as string,
        itineraryId: itineraryId ?? undefined,
        vehicleNumber: selectedVehicle?.number,
        templateId: templateId ?? undefined,
      }),
    enabled: open && !!vendorId,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  const compose = composeQuery.data;

  // Final hotel email: the booking's pax decide whether there is a Rooming List (PDF) to attach.
  const bookingQuery = useQuery({
    queryKey: ["booking-rooming-list", bookingId, nonce],
    queryFn: () => bookingApi.getOne(bookingId),
    enabled: open && (section === "stay" || section === "suppliers") && kind === "final",
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const roomingPaxCount = bookingQuery.data?.paxDetails?.length ?? 0;
  // Stay sends the Rooming List; Activity Supplier sends the Guest Activity List. Same switch and preview.
  const guestListName = section === "suppliers" ? "Guest Activity List" : "Rooming List";
  const buildGuestListAttachment = section === "suppliers" ? buildActivityListPdfForBooking : buildRoomingListPdfForBooking;

  // Final hotel email: the invoice PDF(s) that can go along — the Product Wise Invoice of THIS hotel (default off) and/or
  // the booking's Total Invoice (default off). Built from the booking's latest pricing sheet, previewable before sending.
  const invoice = useVendorInvoiceAttachments({
    bookingId,
    booking: bookingQuery.data,
    vendorName: compose?.vendor.name ?? vendors.find((v) => v.vendorId === vendorId)?.vendorName ?? "",
    enabled: open && section === "stay" && kind === "final" && !!vendorId,
    bookingFailed: bookingQuery.isError,
  });

  // A fresh draft arrived → load it into the form.
  useEffect(() => {
    if (!compose) return;
    setTo(compose.to);
    setCc(compose.cc);
    setBcc(compose.bcc ?? []);
    setSubject(compose.subject);
    setBodyHtml(compose.bodyHtml);
    setAttachVouchers(true);
    setAttachRooming(true);
    setVoucherSaved(null);
    setVoucherOpen(false);
    setNightSaved({});
    setNightOff({});
    setNightOpen(null);
    setAttachedFiles([]);
    invoice.setAttachHotel(false);
    invoice.setAttachTotal(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compose]);

  // Final hotel email: the Service Order Voucher replaces the auto-generated hotel voucher (the server sends the pre-fill with the draft).
  const voucherPrefill = compose?.voucherPrefill ?? null;
  const voucherBase = useMemo(() => (voucherPrefill ? voucherDataFromPrefill(voucherPrefill) : null), [voucherPrefill]);
  const serviceOrderVoucher = kind === "final" && (section === "stay" || section === "suppliers") && !!voucherBase;
  // Service Order Voucher: the on/off toggle only exists once the sender has saved the voucher in the Edit dialog.
  // Until then nothing is attached. For any other voucher type the toggle behaves as before.
  const voucherToggleVisible = serviceOrderVoucher ? !!voucherSaved : !!compose?.vouchers.supported;
  const voucherWillAttach = serviceOrderVoucher ? !!voucherSaved && attachVouchers : attachVouchers;

  // Release the preview's blob URL when the popup closes / the button unmounts.
  useEffect(() => {
    return () => {
      if (roomingPreview) URL.revokeObjectURL(roomingPreview.url);
    };
  }, [roomingPreview]);

  // Closing the email dialog closes the preview too, so it never pops up again on the next open.
  useEffect(() => {
    if (!open && roomingPreview) setRoomingPreview(null);
  }, [open, roomingPreview]);

  /**
   * Final email: shows the Rooming List / Guest Activity List PDF in a popup on this page — exactly what is attached on
   * send (same latest booking data, same tour leader), so the sender can check it first.
   */
  async function previewRoomingList() {
    setRoomingPreviewBusy(true);
    try {
      const latest = await bookingApi.getOne(bookingId);
      if ((latest.paxDetails ?? []).length === 0) throw new Error("This booking has no pax details yet.");
      const tourLeader = await bookingVendorEmailApi.tourLeader(bookingId).catch(() => null);
      const { filename, bytes } = buildGuestListAttachment(latest, tourLeader);
      const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: "application/pdf" }));
      setRoomingPreview({ url, filename });
    } catch (e: any) {
      toast({ title: `Could not build the ${guestListName} PDF`, description: e?.message, variant: "destructive" });
    } finally {
      setRoomingPreviewBusy(false);
    }
  }

  const sendMutation = useMutation({
    mutationFn: async () => {
      // Final hotel email: the Rooming List as a PDF — same content as Guest Lists → Rooming List on the booking page
      // (same pax / room-sharing model), built from the latest data and laid out as the Excel table.
      let extraAttachments: { filename: string; contentBase64: string }[] | undefined;
      if (kind === "final" && (section === "stay" || section === "suppliers") && attachRooming) {
        const latest = await bookingApi.getOne(bookingId);
        if ((latest.paxDetails ?? []).length > 0) {
          // Name of the TL / TL Contact Detail — the booking's tour leader (blank if the lookup fails).
          const tourLeader = await bookingVendorEmailApi.tourLeader(bookingId).catch(() => null);
          const { filename, bytes } = buildGuestListAttachment(latest, tourLeader);
          extraAttachments = [{ filename, contentBase64: bytesToBase64(bytes) }];
        }
      }
      if (kind === "final" && section === "stay") {
        for (const night of ["pre", "post"] as const) {
          const saved = nightSaved[night];
          if (!saved || nightOff[night]) continue;
          const voucher = withCurrentSignature(saved, useAuthStore.getState().user);
          const bytes = await buildServiceOrderVoucherPdf(voucher);
          extraAttachments = [...(extraAttachments ?? []), { filename: voucherFileName(voucher), contentBase64: bytesToBase64(bytes) }];
        }
      }
      // Final hotel email: the Service Order Voucher (PDF) — only the one the sender saved in the Edit dialog, and only while its toggle is on.
      if (serviceOrderVoucher && voucherSaved && attachVouchers) {
        // The signature block is dated the day the email is SENT, signed by whoever sends it.
        const voucher = withCurrentSignature(voucherSaved, useAuthStore.getState().user);
        if (voucher) {
          const bytes = await buildServiceOrderVoucherPdf(voucher);
          extraAttachments = [{ filename: voucherFileName(voucher), contentBase64: bytesToBase64(bytes) }, ...(extraAttachments ?? [])];
        }
      }
      // Final hotel email: the ticked invoice PDF(s) — this hotel's Product Wise Invoice and/or the Total Invoice.
      if (kind === "final" && section === "stay") {
        const invoiceFiles = await invoice.buildAttachments();
        if (invoiceFiles.length) extraAttachments = [...(extraAttachments ?? []), ...invoiceFiles];
      }
      // Flight final email: the files the sender attached by hand.
      if (flightFinal && attachedFiles.length) {
        const mine = await Promise.all(
          attachedFiles.map(async (f) => ({ filename: f.name, contentBase64: bytesToBase64(new Uint8Array(await f.arrayBuffer())) })),
        );
        extraAttachments = [...(extraAttachments ?? []), ...mine];
      }
      return bookingVendorEmailApi.send(bookingId, {
        kind,
        section,
        vendorId: vendorId as string,
        itineraryId: itineraryId ?? undefined,
        vehicleNumber: selectedVehicle?.number,
        to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        subject: subject.trim(),
        bodyHtml,
        templateId: compose?.templateId ?? undefined,
        // The Service Order Voucher goes as a file (extraAttachments), so the server's own hotel voucher is not added on top of it.
        attachVouchers: kind === "final" && compose?.vouchers.supported ? (serviceOrderVoucher ? false : attachVouchers) : undefined,
        includeSignature: signature.include,
        extraAttachments,
      });
    },
    onSuccess: (res) => {
      const bits: string[] = [];
      if (res.voucherNumbers.length) bits.push(`Voucher${res.voucherNumbers.length > 1 ? "s" : ""} attached: ${res.voucherNumbers.join(", ")}.`);
      if (res.attachments?.some((f) => /^Service-Order-Voucher.*\.pdf$/i.test(f))) bits.push("Service order voucher attached.");
      if (res.attachments?.some((f) => /rooming-list\.pdf$/i.test(f))) bits.push("Rooming list attached.");
      if (res.attachments?.some((f) => /guest-activity-list\.pdf$/i.test(f))) bits.push("Guest activity list attached.");
      const invoicePdfs = res.attachments?.filter((f) => /^Invoice-.*\.pdf$/i.test(f)) ?? [];
      if (invoicePdfs.length) bits.push(`Invoice${invoicePdfs.length > 1 ? "s" : ""} attached: ${invoicePdfs.join(", ")}.`);
      if (flightFinal && attachedFiles.length) bits.push(`${attachedFiles.length} file${attachedFiles.length === 1 ? "" : "s"} attached.`);
      if (res.requestsMovedToOngoing > 0)
        bits.push(
          `${res.requestsMovedToOngoing} Sales request${res.requestsMovedToOngoing > 1 ? "s" : ""} moved to On going.`,
        );
      toast({
        title: `${VENDOR_EMAIL_KIND_LABEL[kind]} email sent to ${selectedVendor?.vendorName ?? "the vendor"}`,
        description: bits.join(" ") || res.sentTo.join(", "),
      });
      // Back to the vendor list (so the next vendor is one click away) with fresh "sent on …" badges.
      qc.invalidateQueries({ queryKey: ["booking-vendor-email-vendors", bookingId] });
      qc.invalidateQueries({ queryKey: ["booking-vendor-email-history", bookingId] });
      if (section === "flight") {
        qc.invalidateQueries({ queryKey: ["booking-ticketing", bookingId] });
        qc.invalidateQueries({ queryKey: ["booking-ticketing-summary"] });
      }
      qc.invalidateQueries({ queryKey: ["booking-tasks", bookingId] });
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      qc.invalidateQueries({ queryKey: ["department-dashboard"] });
      setVendorId(null);
      setTemplateId(null);
      setAttachedFiles([]);
      setNonce((n) => n + 1);
    },
    onError: (e: any) =>
      toast({
        title: "Could not send the email",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  function openDialog() {
    setKind("preliminary");
    setItineraryId(null);
    setVendorId(null);
    setTemplateId(null);
    setNonce((n) => n + 1);
    setOpen(true);
  }

  const invalidAddresses = [...to, ...cc, ...bcc].filter((e) => !EMAIL_RE.test(e));
  const stillAmendmentPlaceholder = kind === "amendment" && stripHtml(bodyHtml).includes(AMENDMENT_NOTE_MARKER);
  const alreadySent = selectedVendor?.sent[kind];
  // The Stay preliminary email can carry the "Extra night bookings" table (black grid, blue title row) — show it that
  // way in the editor too, so the draft looks like what the hotel receives (the editor strips table colours).
  const extraNightTables = section === "stay" && kind === "preliminary";
  // The vendor's invoice is approved → its services are blocked, so no Amendment email (Preliminary / Final still go out).
  const amendmentLocked = kind === "amendment" && involvedVendors.some((v) => v.serviceBlocked);
  const canSend =
    !!compose &&
    !sendMutation.isPending &&
    to.length > 0 &&
    invalidAddresses.length === 0 &&
    subject.trim().length > 0 &&
    stripHtml(bodyHtml).length > 0 &&
    !stillAmendmentPlaceholder &&
    !amendmentLocked &&
    !(kind === "final" && section === "stay" && invoice.blocking);

  /** Final-booking-due, invoice-approved and already-sent chips of one vendor. */
  const renderVendorBadges = (v: VendorEmailVendorRow) => (
    <>
    {(() => {
      // Reservation sends the final booking (with vouchers) ~15 days before the first service.
      if (!v.sent.preliminary || v.sent.final || v.daysToService == null || v.daysToService < 0) return null;
      const due = v.daysToService <= FINAL_EMAIL_LEAD_DAYS;
      const urgent = v.daysToService <= 7;
      const [y, m, d] = (v.finalDueDate ?? "").split("-").map(Number);
      return (
        <span
          title={`The final booking email is due 15 days before the first service (${v.firstServiceDate ?? ""})`}
          className={`mt-1.5 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
            urgent
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : due
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-slate-200 bg-slate-50 text-slate-500"
          }`}
        >
          {due
            ? `Send final booking now · service ${v.daysToService === 0 ? "starts today" : `in ${v.daysToService} day${v.daysToService === 1 ? "" : "s"}`}`
            : y
              ? `Final booking due ${format(new Date(y, m - 1, d), "d MMM")}`
              : "Final booking due 15 days before"}
        </span>
      );
    })()}
    {v.serviceBlocked && (
      <span
        title="The invoice is approved — this vendor's services are blocked, so no Amendment email can be sent."
        className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
      >
        <Lock className="h-2.5 w-2.5" />
        Invoice approved · Amendment locked
      </span>
    )}
    {Object.keys(v.sent).length > 0 && (
      <div className="mt-1.5 flex flex-wrap gap-1">
        {KINDS.filter((k) => v.sent[k]).map((k) => (
          <span
            key={k}
            title={`${VENDOR_EMAIL_KIND_LABEL[k]} — last sent ${fmtWhen(v.sent[k]!.sentAt)}${
              v.sent[k]!.sentByName ? ` by ${v.sent[k]!.sentByName}` : ""
            }`}
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${KIND_CHIP[k]}`}
          >
            <CheckCircle2 className="h-2.5 w-2.5" />
            {VENDOR_EMAIL_KIND_LABEL[k]} · {format(new Date(v.sent[k]!.sentAt), "d MMM")}
            {v.sent[k]!.count > 1 && ` ×${v.sent[k]!.count}`}
          </span>
        ))}
      </div>
    )}
    </>
  );

  /**
   * One vehicle number (all its vendors / dates merged). The WHOLE card is one choice: clicking it opens ONE email that
   * covers every transport item carrying this number, in date order — not one email per vendor line.
   */
  const renderVehicleNumberCard = (entry: VehicleNumberEntry) => {
    const on = !!vehicleKey && vehicleKey.endsWith(`|${entry.norm}`);
    // The email's main recipient / thread: the vendor this number runs under first (earliest date).
    const primary = [...entry.vendors].sort((a, b) => (a.dates[0]?.date ?? "").localeCompare(b.dates[0]?.date ?? ""))[0].vendor;
    const pick = () => {
      setVendorId(primary.vendorId);
      setVehicleKey(`${primary.vendorId}|${entry.norm}`);
      setTemplateId(null);
      if (entry.vendors.some((x) => x.vendor.serviceBlocked) && kind === "amendment") setKind("preliminary");
    };
    const dateLabel = (d: VehicleDate) => {
      const [y, m, dd] = (d.date ?? "").split("-").map(Number);
      return y ? format(new Date(y, m - 1, dd), "d MMM yyyy") : `Day ${d.dayNumber}`;
    };
    const totalDates = entry.vendors.reduce((n, x) => n + x.dates.length, 0);
    return (
      <button
        key={entry.norm}
        type="button"
        onClick={pick}
        className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
          on ? "border-primary bg-primary/5" : "border-slate-200 bg-white hover:bg-slate-50"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">{entry.number}</span>
          <span className="shrink-0 text-[10px] text-slate-400">
            Vehicle number · {totalDates} date{totalDates === 1 ? "" : "s"}
          </span>
        </div>
        <div className="mt-1 space-y-1.5">
          {entry.vendors.map(({ vendor: v, dates }) => (
            <div key={v.vendorId}>
              <p className="truncate text-[11px] text-slate-500">{v.vendorName}</p>
              <ul className="mt-0.5 space-y-0.5">
                {dates.map((d) => (
                  <li key={`${d.date ?? ""}-${d.dayNumber}`} className="flex gap-1.5 text-[11px] text-slate-600">
                    <span aria-hidden="true">•</span>
                    <span className="font-medium text-slate-700">{dateLabel(d)}</span>
                  </li>
                ))}
              </ul>
              {renderVendorBadges(v)}
            </div>
          ))}
        </div>
      </button>
    );
  };

  const renderVendorCard = (v: VendorEmailVendorRow) => {
      const on = v.vendorId === vendorId && !vehicleKey;
      const hasEmail = !!(v.email || v.salesEmail);
      return (
        <button
          key={v.vendorId}
          type="button"
          onClick={() => {
            setVendorId(v.vendorId);
            setVehicleKey(null);
            setTemplateId(null);
            // An approved invoice blocks Amendment — fall back to the preliminary email.
            if (v.serviceBlocked && kind === "amendment") setKind("preliminary");
          }}
          className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
            on ? "border-primary bg-primary/5" : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">{v.vendorName}</span>
            <span className="shrink-0 text-[10px] text-slate-400">
              {v.lineCount} service{v.lineCount === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {hasEmail ? v.salesEmail || v.email : "No email on file"}
            {v.dayNumbers.length > 0 && ` · Day ${v.dayNumbers.join(", ")}`}
          </p>
          {/* Vendors / vehicle numbers picked in the itinerary table's Vehicle Number column: one bulleted line per service date. */}
          {v.group === "vehicle" && (v.vehicleDays ?? []).some((d) => d.numbers.length === 0) && (
            <ul className="mt-1 space-y-0.5">
              {v.vehicleDays!.filter((d) => d.numbers.length === 0).map((d) => {
                const [y, m, dd] = (d.date ?? "").split("-").map(Number);
                const dateLabel = y ? format(new Date(y, m - 1, dd), "d MMM yyyy") : `Day ${d.dayNumber}`;
                return (
                  <li key={`${d.date ?? ""}-${d.dayNumber}`} className="flex gap-1.5 text-[11px] text-slate-600">
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0">
                      <span className="font-medium text-slate-700">{dateLabel}</span>
                      {/* Days that already have a vehicle number are shown on that number's merged card below. */}
                      {d.numbers.length === 0 &&
                        (d.booked.length > 0 ? ` — ${d.booked.join(", ")} · no vehicle number yet` : " — no vehicle number yet")}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {renderVendorBadges(v)}
        </button>
      );
  };

  return (
    <>
      {!controlled && (
        <button
          type="button"
          onClick={openDialog}
          title={`Email a ${sectionLabel.toLowerCase()} vendor about this booking${bookingNumber ? ` (${bookingNumber})` : ""}`}
          className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-white shadow-sm ring-1 ring-white/30 transition-colors hover:bg-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Mail className="h-3 w-3" />
          Email vendor
        </button>
      )}

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (sendMutation.isPending) return;
          setOpen(v);
        }}
      >
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" />
              Email vendor — {sectionLabel}
              {bookingNumber && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {bookingNumber}
                </span>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              One email goes to one vendor about this booking only. Pick the email, pick the vendor, check the draft, send.
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]">
            {/* ── Left: which email, which vendor ───────────────────────────── */}
            <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
              <div className="space-y-1.5">
                <Label className="text-xs">1 · Which email?</Label>
                <div className="space-y-1.5">
                  {KINDS.map((k) => {
                    const locked = k === "amendment" && involvedVendors.some((v) => v.serviceBlocked);
                    return (
                      <button
                        key={k}
                        type="button"
                        disabled={locked}
                        title={locked ? "This vendor's invoice is approved, so its services are blocked. Ask the Admin to unblock the service." : undefined}
                        onClick={() => {
                          setKind(k);
                          setTemplateId(null);
                        }}
                        className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                          locked
                            ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60"
                            : kind === k
                              ? "border-primary bg-primary/5"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">{VENDOR_EMAIL_KIND_LABEL[k]}</span>
                          {locked && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <Lock className="h-2.5 w-2.5" />
                              Locked
                            </span>
                          )}
                        </div>
                        {locked ? (
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                            Invoice approved — services blocked. Ask the Admin to unblock the service first.
                          </p>
                        ) : (
                          kind === k && <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{VENDOR_EMAIL_KIND_HINT[k]}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isMultiPackage && (
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1 text-xs">
                    <Layers className="h-3 w-3" /> Itinerary
                  </Label>
                  <Select
                    value={itineraryId ?? "__all"}
                    onValueChange={(v) => {
                      setItineraryId(v === "__all" ? null : v);
                      setVendorId(null);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all" className="text-xs">
                        Whole booking ({packages.length} itineraries)
                      </SelectItem>
                      {packages.map((p) => (
                        <SelectItem key={p.itineraryId} value={p.itineraryId} className="text-xs">
                          {p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">{section === "transport" ? "2 · Which transport?" : "2 · Which vendor?"}</Label>
                {vendorsQuery.isLoading && (
                  <div className="space-y-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                )}
                {vendorsQuery.isError && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Couldn&apos;t load the vendors of this booking.
                  </div>
                )}
                {vendorsQuery.data && !vendorsQuery.data.canSend && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                    Your department can&apos;t email {sectionLabel.toLowerCase()} vendors. Reservation, the department that owns
                    this section, or an admin can.
                  </div>
                )}
                {vendorsQuery.data?.canSend && vendors.length === 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
                    {section === "transport" ? "No transport service is selected on this booking" : `No ${sectionLabel.toLowerCase()} vendor is selected on this booking`}
                    {itineraryId ? " for that itinerary" : ""} yet.
                  </div>
                )}
                <div className="space-y-1.5">
                  {serviceVendors.map((v) => renderVendorCard(v))}
                </div>
              </div>
              {(vehicleVendors.length > 0 || vehicleNumberEntries.length > 0) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">3 · Which vendor / vehicle number?</Label>
                  <div className="space-y-1.5">
                    {vehicleVendors.map((v) => renderVendorCard(v))}
                    {vehicleNumberEntries.map((e) => renderVehicleNumberCard(e))}
                  </div>
                </div>
              )}
            </div>

            {/* ── Right: the draft ───────────────────────────────────────────── */}
            <div className="min-h-0 overflow-y-auto pr-1">
              {!vendorId && (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                  <Mail className="mb-2 h-6 w-6 text-slate-300" />
                  <p className="text-sm font-medium text-slate-600">Pick a vendor to see the draft</p>
                  <p className="mt-1 max-w-xs text-xs text-slate-400">
                    The email is pre-filled with this booking&apos;s services for that vendor. You can edit anything before sending.
                  </p>
                </div>
              )}

              {vendorId && composeQuery.isLoading && (
                <div className="space-y-3">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-64 w-full" />
                </div>
              )}

              {vendorId && composeQuery.isError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{(composeQuery.error as any)?.response?.data?.message ?? "Couldn't build the draft."}</span>
                </div>
              )}

              {vendorId && compose && (
                <div className="space-y-3">
                  {(compose.replyTo || kind === "final") && (
                    <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-xs text-sky-800">
                      <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {compose.replyTo
                          ? `Sent in the same email thread as your earlier emails to this vendor for this booking (last one ${fmtWhen(compose.replyTo.sentAt)}).`
                          : "No earlier email was sent to this vendor for this booking, so this goes out as a new email."}
                      </span>
                    </div>
                  )}
                  {alreadySent && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        A {VENDOR_EMAIL_KIND_LABEL[kind].toLowerCase()} email was already sent to {compose.vendor.name} on{" "}
                        {fmtWhen(alreadySent.sentAt)}
                        {alreadySent.sentByName ? ` by ${alreadySent.sentByName}` : ""}. Sending again emails them again.
                      </span>
                    </div>
                  )}

                  {involvedVendors.every((v) => !v.email && !v.salesEmail) && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>This vendor has no email address on file — type one below (and add it to the vendor so it&apos;s filled in next time).</span>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
                    <div className="space-y-1">
                      <Label className="text-xs">Subject</Label>
                      <Input
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="h-9 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Template</Label>
                      <Select
                        value={compose.templateId ?? "__builtin"}
                        onValueChange={(v) => setTemplateId(v === "__builtin" ? null : v)}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {compose.templates.map((t) => (
                            <SelectItem key={t.id ?? "__builtin"} value={t.id ?? "__builtin"} className="text-xs">
                              {t.name}
                              {t.isDefault ? " · default" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {/* The supplier's email(s) are filled in automatically; type another address and press Enter to add it. */}
                    <EmailChips label="To" values={to} onChange={setTo} placeholder="Supplier email is added automatically — type to add more, press Enter" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <EmailChips label="CC" values={cc} onChange={setCc} placeholder="optional" />
                      <EmailChips label="BCC" values={bcc} onChange={setBcc} placeholder="optional" />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Message</Label>
                    <div className={`vendor-email-body overflow-hidden rounded-lg border border-input ${extraNightTables ? "vendor-extra-night-tables" : ""}`}>
                      {/* preserveFormatting: an e-mail (or memo) pasted here keeps its fonts, colours, tables, spacing and links exactly as it was. */}
                      <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Write your message…" minHeight={260} compact preserveFormatting />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Covers {compose.serviceCount} service{compose.serviceCount === 1 ? "" : "s"}
                      {compose.dayNumbers.length > 0 ? ` on Day ${compose.dayNumbers.join(", ")}` : ""}
                      {compose.itineraryTitles.length > 0 ? ` · ${compose.itineraryTitles.join(", ")}` : ""}.
                    </p>
                  </div>

                  <EmailSignatureOption signature={signature} disabled={sendMutation.isPending} />

                  {stillAmendmentPlaceholder && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Replace <strong>{AMENDMENT_NOTE_MARKER}</strong> with what changed before you can send.
                      </span>
                    </div>
                  )}

                  {kind === "final" && (section === "stay" || section === "suppliers") && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <BedDouble className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{guestListName} (PDF)</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                              {bookingQuery.isLoading
                                ? "Checking the booking's pax details…"
                                : roomingPaxCount === 0
                                  ? section === "suppliers"
                                    ? "This booking has no pax details yet, so there is no guest activity list to attach — add the pax first."
                                    : "This booking has no pax details yet, so there is no rooming list to attach. The email says \"Attached Rooming List\" — add the pax first."
                                  : attachRooming
                                    ? `The ${guestListName} — same content as Guest Lists → ${guestListName} on the booking page — is attached as a PDF when you send.`
                                    : `No ${guestListName.toLowerCase()} will be attached.`}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1.5 px-2.5 text-xs"
                            disabled={bookingQuery.isLoading || roomingPaxCount === 0 || roomingPreviewBusy || sendMutation.isPending}
                            onClick={() => void previewRoomingList()}
                          >
                            {roomingPreviewBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
                            Preview
                          </Button>
                          <Switch
                            checked={attachRooming && roomingPaxCount > 0}
                            onCheckedChange={setAttachRooming}
                            disabled={bookingQuery.isLoading || roomingPaxCount === 0 || sendMutation.isPending}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {kind === "final" && section === "stay" && voucherBase && (["pre", "post"] as const).map((night) => {
                    const label = night === "pre" ? "Pre night" : "Post night";
                    const rows = (night === "pre" ? voucherPrefill?.preNightRows : voucherPrefill?.postNightRows) ?? [];
                    const saved = nightSaved[night];
                    return (
                      <div key={night} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{label} accommodation voucher</p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                              {rows.length === 0
                                ? `No named ${label.toLowerCase()} guests for this hotel.`
                                : saved && !nightOff[night]
                                  ? `Saved (${VOUCHER_COMPANY_LABEL[saved.company]}) — attached as a PDF when you send.`
                                  : "Not attached. Press Edit, choose the company and save it."}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" disabled={rows.length === 0 || sendMutation.isPending} onClick={() => setNightOpen(night)}>
                              Edit
                            </Button>
                            {saved && (
                              <Switch checked={!nightOff[night]} onCheckedChange={(on) => setNightOff((o) => ({ ...o, [night]: !on }))} />
                            )}
                          </div>
                        </div>
                        <ServiceOrderVoucherDialog
                          open={nightOpen === night}
                          onOpenChange={(o) => setNightOpen(o ? night : null)}
                          initial={saved ?? { ...voucherBase, variant: night, nightRows: rows }}
                          onSave={(data) => {
                            setNightSaved((v) => ({ ...v, [night]: data }));
                            setNightOff((o) => ({ ...o, [night]: false }));
                            setNightOpen(null);
                          }}
                        />
                      </div>
                    );
                  })}

                  {/* Invoice (PDF) section hidden for now — uncomment to bring it back.
                  {kind === "final" && section === "stay" && (
                    <VendorInvoiceAttachmentsCard invoice={invoice} vendorName={compose.vendor.name} disabled={sendMutation.isPending} />
                  )}
                  */}

                  {flightFinal && (
                    <AttachFilesCard
                      files={attachedFiles}
                      onAdd={addAttachedFiles}
                      onRemove={(i) => setAttachedFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      disabled={sendMutation.isPending}
                    />
                  )}

                  {/* The service voucher only applies to Stay / Transport — the flight (ticketing) final booking has none. */}
                  {kind === "final" && section !== "flight" && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                          <div>
                            <p className="text-xs font-semibold text-slate-800">Service voucher</p>
                            {serviceOrderVoucher ? (
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                                {!voucherSaved
                                  ? "No voucher will be attached. Press Edit to preview and save the Service Order Voucher — it is attached only after you save it."
                                  : !attachVouchers
                                    ? "No voucher will be attached."
                                    : `Service Order Voucher saved (${VOUCHER_COMPANY_LABEL[voucherSaved.company]}) — attached as a PDF when you send.`}
                              </p>
                            ) : compose.vouchers.supported ? (
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                                {attachVouchers
                                  ? "The voucher PDF(s) for this vendor are generated from the itinerary and attached when you send. Vouchers that haven't changed are reused; changed ones are re-issued under a new number."
                                  : "No voucher will be attached."}
                                {compose.vouchers.existing.length > 0 && (
                                  <>
                                    {" "}
                                    Already issued: {compose.vouchers.existing.map((v) => v.voucherNumber).join(", ")}.
                                  </>
                                )}
                              </p>
                            ) : (
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                                {sectionLabel} bookings don&apos;t have a service voucher — this email goes out without an attachment.
                              </p>
                            )}
                          </div>
                        </div>
                        {(compose.vouchers.supported || serviceOrderVoucher) && (
                          <div className="flex shrink-0 items-center gap-2">
                            {serviceOrderVoucher && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 gap-1.5 px-2.5 text-xs"
                                disabled={(!!voucherSaved && !attachVouchers) || sendMutation.isPending}
                                onClick={() => setVoucherOpen(true)}
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </Button>
                            )}
                            {voucherToggleVisible && (
                              <Switch checked={attachVouchers} onCheckedChange={setAttachVouchers} />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {serviceOrderVoucher && voucherBase && (
                    <ServiceOrderVoucherDialog
                      open={voucherOpen}
                      onOpenChange={setVoucherOpen}
                      initial={voucherSaved ?? voucherBase}
                      onSave={(data) => {
                        setVoucherSaved(data);
                        setAttachVouchers(true);
                        setVoucherOpen(false);
                      }}
                    />
                  )}

                  {kind === "preliminary" && (
                    <p className="text-[11px] text-slate-400">
                      Sending this moves Sales&apos; request for this section from To do to On going and lets them know.
                    </p>
                  )}

                  {compose.previous.length > 0 && (
                    <div className="rounded-lg border border-slate-100 bg-white p-2.5">
                      <p className="mb-1 text-[11px] font-semibold text-slate-500">Earlier emails to {compose.vendor.name} on this booking</p>
                      <ul className="space-y-0.5">
                        {compose.previous.map((p, i) => (
                          <li key={i} className="text-[11px] text-slate-500">
                            {VENDOR_EMAIL_KIND_LABEL[p.kind]} · {fmtWhen(p.sentAt)}
                            {p.sentByName ? ` · ${p.sentByName}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <style jsx global>{`
            /* Same rhythm as the email the vendor receives: one blank line between paragraphs, tight lines inside. */
            .vendor-email-body .rte-shell .ck-editor__editable p {
              margin: 0 0 1em 0;
              line-height: 1.45;
            }
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table,
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table td,
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table th {
              border: 2px solid #000 !important;
              background: transparent !important;
              text-align: center;
            }
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table th {
              font-weight: 700;
            }
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table tr:first-child th,
            .vendor-extra-night-tables .rte-shell .ck-editor__editable table tr:first-child td {
              background: #3b7ddd !important;
              color: #1b2b4b;
              text-transform: uppercase;
            }
          `}</style>

          <DialogFooter className="mt-1 border-t border-border/60 pt-3">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={sendMutation.isPending}>
              Close
            </Button>
            <Button size="sm" onClick={() => sendMutation.mutate()} disabled={!canSend} className="gap-1.5">
              {sendMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sendMutation.isPending
                ? kind === "final" && compose?.vouchers.supported && voucherWillAttach
                  ? "Creating vouchers & sending…"
                  : "Sending…"
                : `Send ${VENDOR_EMAIL_KIND_LABEL[kind].toLowerCase()} email`}
            </Button>
          </DialogFooter>

          {/* Guest list preview, on top of the email dialog */}
          <Dialog
            open={!!roomingPreview}
            onOpenChange={(v) => {
              if (!v) setRoomingPreview(null);
            }}
          >
            <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-5xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <Eye className="h-4 w-4 text-primary" />
                  {guestListName} preview
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {roomingPreview?.filename} — this is the file that will be attached to the email.
                </DialogDescription>
              </DialogHeader>
              <div className="h-[72vh] min-h-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                {roomingPreview && <iframe src={roomingPreview.url} title={`${guestListName} preview`} className="h-full w-full" />}
              </div>
              <div className="flex justify-end gap-2">
                {roomingPreview && (
                  <a
                    href={roomingPreview.url}
                    download={roomingPreview.filename}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
                <Button size="sm" variant="outline" onClick={() => setRoomingPreview(null)}>
                  Close
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    </>
  );
}