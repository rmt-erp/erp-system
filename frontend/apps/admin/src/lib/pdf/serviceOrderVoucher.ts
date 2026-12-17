/**
 * Service Order Voucher (final hotel booking email) — design spec + dependency-free PDF builder.
 *
 * Two designs, measured pixel-for-pixel from the approved screenshots:
 *   • "royal" — Royal Mountain Travel Pvt Ltd (orange)
 *   • "rm"    — RM Tours & Treks Pvt. Ltd (black)
 *
 * ONE spec (VOUCHER_DESIGNS, in the screenshot's own pixel space) drives BOTH the editable form in
 * ServiceOrderVoucherDialog and the PDF below, so what the user edits is what gets attached.
 *
 * The PDF is written by hand (A4 landscape, built-in Helvetica / Helvetica-Bold, logos as image
 * XObjects) — no extra npm package is needed. Helvetica metrics are identical to the Arial/Liberation
 * Sans the screenshots were rendered with, so text widths match.
 */

import type { VendorEmailVoucherPrefill, VoucherNightRow } from "@/lib/api/BookingVendorEmailApi";

// ── Types ───────────────────────────────────────────────────────────────────

export type VoucherCompanyKey = "royal" | "rm";

/** Everything on the voucher that the sender can edit (all plain text). */
export interface ServiceOrderVoucherData {
  company: VoucherCompanyKey;
  /** "service" = the Activity Supplier voucher; unset = the hotel (stay) voucher. */
  variant?: "service" | "pre" | "post";
  /** Pre / Post night vouchers only. */
  nightRows?: VoucherNightRow[];
  serviceRequired: string;
  dateOfService: string;
  referenceNumber: string;
  tripCode: string;
  serviceProvider: string;
  tourLeader: string;
  totalPax: string;
  roomRequired: string;
  roomType: string;
  roomPlan: string;
  visit1CheckIn: string;
  visit1CheckOut: string;
  visit2CheckIn: string;
  visit2CheckOut: string;
  remarks: string;
  /** "Ms" line under Authorized Signature — the full name of the signed-in user (filled in when the voucher is opened / sent). */
  signatoryName: string;
  /** "Date:" line under Authorized Signature — the day the voucher is opened / sent (dd Mon yyyy). */
  signDate: string;
}

export type VoucherFieldKey =
  | "referenceNumber"
  | "tripCode"
  | "serviceProvider"
  | "tourLeader"
  | "totalPax"
  | "roomRequired"
  | "roomType"
  | "roomPlan"
  | "dateOfService";

export type VoucherDateKey = "visit1CheckIn" | "visit1CheckOut" | "visit2CheckIn" | "visit2CheckOut";

/** x, y, width, height — in the design's pixel space. */
export type Rect = [number, number, number, number];

interface FieldSpec {
  key: VoucherFieldKey;
  label: string;
  labelX: number;
  labelBase: number;
  box: Rect;
}

interface CardSpec {
  title: string;
  note?: string;
  rect: Rect;
  accent: Rect;
  titleX: number;
  inLabelX: number;
  outLabelX: number;
  inKey: VoucherDateKey;
  outKey: VoucherDateKey;
  inBox: Rect;
  outBox: Rect;
}

export interface VoucherDesign {
  key: VoucherCompanyKey;
  /** Company name as printed on the voucher. */
  name: string;
  /** Page size in the screenshot's pixel space. */
  W: number;
  H: number;
  accent: string;
  /** Text origin correction (design px) — the screenshots' ink was measured, not the CSS origin; this closes the sub-pixel gap. */
  nudge: [number, number];
  topBar: number; // height of the full-width accent bar at the very top (0 = none)
  logo: { src: string; rect: Rect };
  companySize: number;
  companyRight: number;
  companyBase: number;
  address: string;
  addressRight: number;
  addressSize: number;
  addressBase: number;
  tpin: { text: string; rect: Rect; size: number; base: number };
  heading: { x: number; base: number; size: number; underline: Rect };
  labelSize: number;
  fields: FieldSpec[];
  cardTitleSize: number;
  cardLabelSize: number;
  cardLabelBase: number;
  cardTitleBase: number;
  noteSize: number;
  noteGap: number;
  cards: CardSpec[];
  /** Large "Service Required" box (service voucher only). */
  service?: { labelX: number; labelBase: number; box: Rect };
  remarks?: { labelX: number; labelBase: number; box: Rect };
  title?: string;
  /** Guest table (Pre / Post night vouchers). */
  table?: Rect;
  signature: { line: Rect; x: number; size: number; bases: [number, number, number] };
  footer: { rect: Rect; text: string; size: number; base: number };
}

// ── Shared look ─────────────────────────────────────────────────────────────

export const VOUCHER_FILL = "#F5F5F5";
export const VOUCHER_BORDER = "#D1D1D1";
const HEADING_COLOR = "#2B2B2B";
const TEXT_COLOR = "#222222";
const LABEL_COLOR = "#666666";
const ADDRESS_COLOR = "#707070";
const VALUE_COLOR = "#222222";
/** Typed text on the voucher, in PDF points. */
export const VOUCHER_VALUE_PT = 9;
export const VOUCHER_REMARKS_PT = 8.5;
const MIN_VALUE_PT = 5.5;
const PAD_X_PT = 5;
const PAD_Y_PT = 4;

export const VOUCHER_COMPANY_LABEL: Record<VoucherCompanyKey, string> = {
  royal: "Royal Mountain Travel Pvt Ltd",
  rm: "RM Tours & Treks Pvt. Ltd",
};

const LEFT_KEYS: VoucherFieldKey[] = ["referenceNumber", "serviceProvider", "totalPax", "roomType"];
const RIGHT_KEYS: VoucherFieldKey[] = ["tripCode", "tourLeader", "roomRequired", "roomPlan"];
const FIELD_LABEL: Record<VoucherFieldKey, string> = {
  referenceNumber: "Our Reference Number",
  tripCode: "Trip Code/ Group Name",
  serviceProvider: "Name of the Service Provider",
  tourLeader: "Name of the TL (If Applicable)",
  totalPax: "Total Number of Pax",
  roomRequired: "Room Required",
  roomType: "Room Type",
  roomPlan: "Room Plan",
  dateOfService: "Date of Service",
};

function fieldSpecs(o: {
  leftX: number; rightX: number; boxW: number;
  ys: number[]; hs: number[]; labelBases: number[];
  labelLeftX: number; labelRightX: number;
}): FieldSpec[] {
  const out: FieldSpec[] = [];
  for (let i = 0; i < 4; i++) {
    out.push({ key: LEFT_KEYS[i], label: FIELD_LABEL[LEFT_KEYS[i]], labelX: o.labelLeftX, labelBase: o.labelBases[i], box: [o.leftX, o.ys[i], o.boxW, o.hs[i]] });
    out.push({ key: RIGHT_KEYS[i], label: FIELD_LABEL[RIGHT_KEYS[i]], labelX: o.labelRightX, labelBase: o.labelBases[i], box: [o.rightX, o.ys[i], o.boxW, o.hs[i]] });
  }
  return out;
}

// ── The two designs (pixel space of each screenshot) ────────────────────────

const ROYAL: VoucherDesign = {
  key: "royal",
  name: "Royal Mountain Travel Pvt Ltd",
  W: 687,
  H: 485,
  accent: "#F7931E",
  nudge: [0.75, 0.5],
  topBar: 11,
  logo: { src: "/pdf-assets/header-logo-left.png", rect: [38.75, 23.5, 138, 38.6] },
  companySize: 9.7,
  companyRight: 649,
  companyBase: 34.5,
  address: "Lal Durbar Marg, Kathmandu, Nepal",
  addressRight: 650,
  addressSize: 6.97,
  addressBase: 44.1,
  tpin: { text: "TPIN NO: 301790338", rect: [543, 49, 106, 12], size: 6.51, base: 56.6 },
  heading: { x: 34.3, base: 87.8, size: 17.78, underline: [34.3, 94.2, 39.4, 2.8] },
  labelSize: 5.95,
  fields: fieldSpecs({
    leftX: 34, rightX: 352, boxW: 301,
    ys: [114, 152, 191, 229], hs: [26, 26, 25, 26],
    labelBases: [110.3, 149.3, 187.3, 225.3],
    labelLeftX: 36.7, labelRightX: 355.7,
  }),
  cardTitleSize: 8.56,
  cardLabelSize: 5.9,
  cardTitleBase: 274.9,
  cardLabelBase: 287.3,
  noteSize: 6.85,
  noteGap: 3.1,
  cards: [
    {
      title: "Date of 01st Visit",
      rect: [34, 260.6, 303, 60.6],
      accent: [34, 260.7, 3, 60.3],
      titleX: 45.9, inLabelX: 46.8, outLabelX: 193.8,
      inKey: "visit1CheckIn", outKey: "visit1CheckOut",
      inBox: [44, 291, 139, 24], outBox: [190, 291, 140, 24],
    },
    {
      title: "Date of 02nd Visit",
      note: "( If Needed )",
      rect: [353, 260.6, 303, 60.6],
      accent: [353, 260.7, 3, 60.3],
      titleX: 364.9, inLabelX: 365.8, outLabelX: 511.8,
      inKey: "visit2CheckIn", outKey: "visit2CheckOut",
      inBox: [362, 291, 140, 24], outBox: [509, 291, 139, 24],
    },
  ],
  remarks: { labelX: 357.8, labelBase: 329.3, box: [354, 333, 301, 68] },
  signature: { line: [35.5, 366, 187.5, 1.6], x: 35.6, size: 8.03, bases: [376.8, 388.2, 399.6] },
  footer: {
    rect: [34, 406, 619, 26],
    text: "Please provide service as mentioned above and send your invoices to Royal Mountain Travel Pvt Ltd",
    size: 7.29,
    base: 420.6,
  },
};

const RM: VoucherDesign = {
  key: "rm",
  name: "RM Tours & Treks Pvt. Ltd",
  W: 1173,
  H: 799,
  accent: "#3B3B3B",
  nudge: [0.9, 1.2],
  topBar: 0,
  logo: { src: "/pdf-assets/rm-tours-logo.png", rect: [59, 15, 100, 100] },
  companySize: 16.64,
  companyRight: 1111,
  companyBase: 50,
  address: "Lal Durbar Marg, Kathmandu, Nepal",
  addressRight: 1111,
  addressSize: 11.77,
  addressBase: 65,
  tpin: { text: "TPIN NO: 601374601", rect: [929, 75, 182, 20], size: 11.17, base: 87.8 },
  heading: { x: 52.7, base: 157.8, size: 30.61, underline: [52.5, 168.5, 69, 4] },
  labelSize: 10.45,
  fields: fieldSpecs({
    leftX: 52, rightX: 600, boxW: 519,
    ys: [202, 268, 334, 400], hs: [44, 44, 44, 44],
    labelBases: [196, 262, 328, 394],
    labelLeftX: 56.5, labelRightX: 605.5,
  }),
  cardTitleSize: 14.52,
  cardLabelSize: 10.45,
  cardTitleBase: 478.4,
  cardLabelBase: 500.5,
  noteSize: 11.62,
  noteGap: 7.6,
  cards: [
    {
      title: "Date of 01st Visit",
      rect: [52, 453.5, 522, 103],
      accent: [52, 453.5, 6.5, 103],
      titleX: 73.9, inLabelX: 73.8, outLabelX: 326.8,
      inKey: "visit1CheckIn", outKey: "visit1CheckOut",
      inBox: [69, 506, 240, 41], outBox: [321, 506, 240, 41],
    },
    {
      title: "Date of 02nd Visit",
      note: "( If Needed )",
      rect: [600, 453.5, 522, 103],
      accent: [600, 453.5, 6.5, 103],
      titleX: 622.9, inLabelX: 622.8, outLabelX: 875.8,
      inKey: "visit2CheckIn", outKey: "visit2CheckOut",
      inBox: [618, 506, 240, 41], outBox: [870, 506, 240, 41],
    },
  ],
  remarks: { labelX: 608.7, labelBase: 572.5, box: [604, 579, 518, 117] },
  signature: { line: [55, 636.2, 322, 1.6], x: 56, size: 13.9, bases: [654, 673.5, 693] },
  footer: {
    rect: [52, 705, 1067, 44],
    text: "Please provide service as mentioned above and send your invoices to RM Tours & Treks Pvt. Ltd",
    size: 12.59,
    base: 730.8,
  },
};

export const VOUCHER_DESIGNS: Record<VoucherCompanyKey, VoucherDesign> = { royal: ROYAL, rm: RM };

/** Activity Supplier voucher: same header / signature / footer, no room or visit fields, one large Service Required box. */
function serviceDesign(base: VoucherDesign, service: NonNullable<VoucherDesign["service"]>): VoucherDesign {
  const room = base.fields.find((f) => f.key === "roomRequired")!;
  const fields = base.fields.filter((f) => !["roomRequired", "roomType", "roomPlan"].includes(f.key));
  return { ...base, cards: [], service, fields: [...fields, { ...room, key: "dateOfService", label: FIELD_LABEL.dateOfService }] };
}

const SERVICE_DESIGNS: Record<VoucherCompanyKey, VoucherDesign> = {
  royal: serviceDesign(ROYAL, { labelX: 36.7, labelBase: 229, box: [34, 233, 621, 88] }),
  rm: serviceDesign(RM, { labelX: 56.5, labelBase: 397, box: [52, 404, 1069, 150] }),
};

function nightDesign(base: VoucherDesign, title: string, table: Rect): VoucherDesign {
  const fields = base.fields
    .filter((f) => ["referenceNumber", "tripCode", "serviceProvider", "tourLeader"].includes(f.key))
    .map((f) => (f.key === "tourLeader" ? { ...f, label: "Name of CEO" } : f));
  return { ...base, title, table, fields, cards: [], remarks: undefined };
}

/** Table columns: title, share of the width, row key. */
export const NIGHT_COLUMNS: Array<[string, number, keyof VoucherNightRow]> = [
  ["Name of Client", 0.34, "name"],
  ["Check In Date", 0.16, "checkIn"],
  ["Check Out Date", 0.16, "checkOut"],
  ["No. of Nights", 0.12, "nights"],
  ["Room Type", 0.22, "roomType"],
];
/** Table row height, as a multiple of the design's label size. */
export const NIGHT_ROW = 2.3;
/**
 * A Pre / Post night row is ONE room. Guests sharing it are kept in the row's `name`, one per line, so the Name cell
 * is that many lines tall while the other cells of the row are a single merged cell.
 */
export const nightNameLines = (name: string | undefined): string[] => String(name ?? "").split(/\r?\n/);

export const voucherDesign = (d: Pick<ServiceOrderVoucherData, "company" | "variant">): VoucherDesign =>
  d.variant === "pre" || d.variant === "post"
    ? nightDesign(
        VOUCHER_DESIGNS[d.company],
        `SERVICE ORDER VOUCHER - ${d.variant === "pre" ? "PRE" : "POST"} NIGHT ACCOMMODATION`,
        d.company === "royal" ? [34, 192, 621, 165] : [52, 338, 1069, 285],
      )
    : (d.variant === "service" ? SERVICE_DESIGNS : VOUCHER_DESIGNS)[d.company];

/** Points per design pixel (the design is scaled to the full width of an A4 landscape page). */
export const PAGE_W_PT = 841.89;
export const PAGE_H_PT = 595.276;
export const designScale = (d: VoucherDesign) => PAGE_W_PT / d.W;

// ── Prefill → editable data ─────────────────────────────────────────────────

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today's date on the user's own computer, as "10 Dec 2026" (same style as the check-in / check-out dates). */
export function todayVoucherDate(now: Date = new Date()): string {
  return `${String(now.getDate()).padStart(2, "0")} ${MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()}`;
}

/** "First Last" of a user, falling back to the email; '' when there is no user. */
export function voucherSignatoryName(user: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined): string {
  if (!user) return "";
  return [user.firstName, user.lastName].map((v) => (v ?? "").trim()).filter(Boolean).join(" ") || (user.email ?? "").trim();
}

/** The voucher with the signature block brought up to date: the signed-in user's name and TODAY's date. */
export function withCurrentSignature(
  d: ServiceOrderVoucherData,
  user: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined,
): ServiceOrderVoucherData {
  return { ...d, signatoryName: voucherSignatoryName(user) || d.signatoryName || "", signDate: todayVoucherDate() };
}

/** Which company's design the booking's agent invoices through (Royal Mountain unless it is clearly RM Tours & Treks). */
export function guessVoucherCompany(agentCompany: string | null | undefined): VoucherCompanyKey {
  const c = (agentCompany ?? "").toLowerCase();
  if (/rm\s*tours|tours\s*(&|and)\s*treks/.test(c)) return "rm";
  return "royal";
}

export function voucherDataFromPrefill(p: VendorEmailVoucherPrefill, company?: VoucherCompanyKey): ServiceOrderVoucherData {
  const v1 = p.visits?.[0];
  const v2 = p.visits?.[1];
  return {
    company: company ?? guessVoucherCompany(p.agentCompany),
    variant: p.variant,
    serviceRequired: p.serviceRequired ?? "",
    dateOfService: p.dateOfService ?? "",
    referenceNumber: p.referenceNumber ?? "",
    tripCode: p.tripCode ?? "",
    serviceProvider: p.serviceProvider ?? "",
    tourLeader: p.tourLeader ?? "",
    totalPax: p.totalPax ?? "",
    roomRequired: p.roomRequired ?? "",
    roomType: p.roomType ?? "",
    roomPlan: p.roomPlan ?? "",
    visit1CheckIn: v1?.checkIn ?? "",
    visit1CheckOut: v1?.checkOut ?? "",
    visit2CheckIn: v2?.checkIn ?? "",
    visit2CheckOut: v2?.checkOut ?? "",
    remarks: p.remarks ?? "",
    signatoryName: "",
    signDate: todayVoucherDate(),
  };
}

/** Attachment name — letters, digits, dot, dash, underscore only (the server strips anything else). */
export function voucherFileName(d: ServiceOrderVoucherData): string {
  const night = d.variant === "pre" ? "-Pre-Night" : d.variant === "post" ? "-Post-Night" : "";
  const ref = (d.referenceNumber || d.tripCode || "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `Service-Order-Voucher${night}${ref ? `-${ref}` : ""}.pdf`;
}

// ── Text metrics (Helvetica == Arial widths, per 1000 units, WinAnsi codes 32..255) ──
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,537,333,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,549,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,611,556,611,278,556,500,1000,556,556,333,1000,667,333,1000,611,611,611,611,278,278,500,500,350,556,1000,333,1000,556,333,944,611,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,556,333,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,549,611,611,611,611,611,556,611,556];

const CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/** Unicode → WinAnsi code (anything the built-in font cannot show becomes "?"). */
function winAnsi(ch: string): number {
  const c = ch.codePointAt(0) ?? 63;
  if (c === 0xa0 || c === 0x09) return 32;
  if (c >= 32 && c < 127) return c;
  if (c >= 0xa1 && c <= 0xff) return c;
  return CP1252_EXTRA[c] ?? 63;
}

function textWidthPt(text: string, sizePt: number, bold: boolean): number {
  const table = bold ? W_BOLD : W_REG;
  let u = 0;
  for (const ch of text) {
    const code = winAnsi(ch);
    u += code >= 32 ? table[code - 32] ?? 556 : 0;
  }
  return (u * sizePt) / 1000;
}

const hexOf = (text: string): string => {
  let out = "";
  for (const ch of text) out += winAnsi(ch).toString(16).padStart(2, "0");
  return `<${out}>`;
};

const oneLine = (t: string) => String(t ?? "").replace(/\s*[\r\n]+\s*/g, " ").trim();

/** Words wrapped to a width; a word longer than the line is broken by letters. */
function wrapText(text: string, maxPt: number, sizePt: number): string[] {
  const lines: string[] = [];
  for (const para of String(text ?? "").replace(/\r/g, "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let cur = "";
    const flush = () => {
      lines.push(cur);
      cur = "";
    };
    for (const word of words) {
      const trial = cur ? `${cur} ${word}` : word;
      if (textWidthPt(trial, sizePt, false) <= maxPt) {
        cur = trial;
        continue;
      }
      if (cur) flush();
      if (textWidthPt(word, sizePt, false) <= maxPt) {
        cur = word;
        continue;
      }
      let piece = "";
      for (const ch of word) {
        if (textWidthPt(piece + ch, sizePt, false) > maxPt && piece) {
          lines.push(piece);
          piece = "";
        }
        piece += ch;
      }
      cur = piece;
    }
    if (cur) flush();
  }
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function ellipsize(text: string, maxPt: number, sizePt: number): string {
  if (textWidthPt(text, sizePt, false) <= maxPt) return text;
  let t = text;
  while (t.length > 1 && textWidthPt(`${t}…`, sizePt, false) > maxPt) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** One line of text in a box: as big as MAX_PT, shrunk to fit, cut with "…" only below MIN_PT. */
export function fitSingleLine(text: string, widthPt: number, maxPt = VOUCHER_VALUE_PT) {
  const t = oneLine(text);
  let size = maxPt;
  while (size > MIN_VALUE_PT && textWidthPt(t, size, false) > widthPt) size -= 0.25;
  size = Math.max(size, MIN_VALUE_PT);
  const cut = textWidthPt(t, size, false) > widthPt;
  return { text: cut ? ellipsize(t, widthPt, size) : t, size, cut };
}

/** Wrapped text in a box: shrunk until it fits the height; cut with "…" only below MIN_PT. */
export function fitMultiLine(text: string, widthPt: number, heightPt: number, maxPt = VOUCHER_REMARKS_PT) {
  const LH = 1.25;
  let size = maxPt;
  let lines = wrapText(text, widthPt, size);
  while (size > MIN_VALUE_PT && lines.length * size * LH > heightPt) {
    size -= 0.25;
    lines = wrapText(text, widthPt, size);
  }
  size = Math.max(size, MIN_VALUE_PT);
  let cut = false;
  const rows = Math.max(1, Math.floor(heightPt / (size * LH)));
  if (lines.length > rows) {
    cut = true;
    lines = lines.slice(0, rows);
    let last = lines[rows - 1];
    while (last.length > 1 && textWidthPt(`${last}…`, size, false) > widthPt) last = last.slice(0, -1);
    lines[rows - 1] = `${last.trimEnd()}…`;
  }
  return { lines, size, lineHeight: size * LH, cut };
}

/** Labels of the voucher parts whose text does not fit its box at the smallest readable size (shown as a warning). */
export function voucherOverflow(d: ServiceOrderVoucherData): string[] {
  const design = voucherDesign(d);
  const s = designScale(design);
  const out: string[] = [];
  for (const f of design.fields) {
    if (fitSingleLine(d[f.key], f.box[2] * s - 2 * PAD_X_PT).cut) out.push(f.label);
  }
  for (const c of design.cards) {
    for (const k of [c.inKey, c.outKey]) {
      if (fitSingleLine(d[k], c.inBox[2] * s - 2 * PAD_X_PT).cut) out.push(c.title);
    }
  }
  const rb = design.remarks?.box;
  if (rb && fitMultiLine(d.remarks, rb[2] * s - 2 * PAD_X_PT, rb[3] * s - 2 * PAD_Y_PT).cut) out.push("Remarks");
  const sb = design.service?.box;
  if (sb && fitMultiLine(d.serviceRequired, sb[2] * s - 2 * PAD_X_PT, sb[3] * s - 2 * PAD_Y_PT).cut) out.push("Service Required");
  return [...new Set(out)];
}

/** The three lines under the signature line: "Authorized Signature", "Ms <name>", "Date: <date>". */
export function signatureLines(d: Pick<ServiceOrderVoucherData, "signatoryName" | "signDate">): [string, string, string] {
  const name = oneLine(d.signatoryName ?? "");
  const date = oneLine(d.signDate ?? "");
  return ["Authorized Signature", name ? `Ms ${name}` : "Ms", date ? `Date: ${date}` : "Date:"];
}

// ── Raster images (logos) ───────────────────────────────────────────────────

interface Raster {
  w: number;
  h: number;
  rgb: Uint8Array;
  alpha: Uint8Array | null;
}

const rasterCache = new Map<string, Promise<Raster>>();

function loadRaster(src: string): Promise<Raster> {
  let p = rasterCache.get(src);
  if (!p) {
    p = new Promise<Raster>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("no canvas");
          ctx.drawImage(img, 0, 0);
          const px = ctx.getImageData(0, 0, w, h).data;
          const rgb = new Uint8Array(w * h * 3);
          const alpha = new Uint8Array(w * h);
          let hasAlpha = false;
          for (let i = 0, j = 0, k = 0; i < px.length; i += 4, j += 3, k++) {
            rgb[j] = px[i];
            rgb[j + 1] = px[i + 1];
            rgb[j + 2] = px[i + 2];
            alpha[k] = px[i + 3];
            if (px[i + 3] !== 255) hasAlpha = true;
          }
          resolve({ w, h, rgb, alpha: hasAlpha ? alpha : null });
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = () => reject(new Error(`Could not load the voucher logo (${src}).`));
      img.src = src;
    });
    rasterCache.set(src, p);
    p.catch(() => rasterCache.delete(src));
  }
  return p;
}

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    void writer.write(data as unknown as BufferSource);
    void writer.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  } catch {
    return null;
  }
}

// ── PDF writer ──────────────────────────────────────────────────────────────

const n3 = (v: number) => (Math.round(v * 1000) / 1000).toString();

function rgbOps(hex: string): string {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return `${n3(c[0])} ${n3(c[1])} ${n3(c[2])}`;
}

const inset = (r: Rect, by: number): Rect => [r[0] + by, r[1] + by, r[2] - 2 * by, r[3] - 2 * by];

export async function buildServiceOrderVoucherPdf(data: ServiceOrderVoucherData): Promise<Uint8Array> {
  const d = voucherDesign(data);
  const s = designScale(d);
  const ops: string[] = [];

  const px = (v: number) => v * s;
  const yPt = (y: number) => PAGE_H_PT - y * s;
  const fillRect = (r: Rect, color: string) =>
    ops.push(`${rgbOps(color)} rg ${n3(px(r[0]))} ${n3(PAGE_H_PT - (r[1] + r[3]) * s)} ${n3(px(r[2]))} ${n3(px(r[3]))} re f`);
  /** 1px border in VOUCHER_BORDER, fill inside. */
  const boxRect = (r: Rect, fill: string) => {
    fillRect(r, VOUCHER_BORDER);
    fillRect(inset(r, 1), fill);
  };
  /** Text with the baseline at `base` (design px); size in design px unless `pt` is true. */
  const text = (str: string, x: number, base: number, size: number, bold: boolean, color: string, align: "l" | "r" | "c" = "l", pt = false) => {
    if (!str) return;
    const sizePt = pt ? size : size * s;
    const w = textWidthPt(str, sizePt, bold);
    const xd = pt ? x : x + d.nudge[0];
    const bd = pt ? base : base + d.nudge[1];
    const xPt = align === "l" ? px(xd) : align === "r" ? px(xd) - w : px(xd) - w / 2;
    ops.push(`BT /${bold ? "F2" : "F1"} ${n3(sizePt)} Tf ${rgbOps(color)} rg ${n3(xPt)} ${n3(yPt(bd))} Td ${hexOf(str)} Tj ET`);
  };

  // Page chrome ----------------------------------------------------------------
  if (d.topBar) fillRect([0, 0, d.W, d.topBar], d.accent);

  // Header
  text(d.name, d.companyRight, d.companyBase, d.companySize, true, TEXT_COLOR, "r");
  text(d.address, d.addressRight, d.addressBase, d.addressSize, false, ADDRESS_COLOR, "r");
  fillRect(d.tpin.rect, d.accent);
  text(d.tpin.text, d.tpin.rect[0] + d.tpin.rect[2] / 2, d.tpin.base, d.tpin.size, true, "#FFFFFF", "c");

  // Title
  text(d.title ?? "SERVICE ORDER VOUCHER", d.heading.x, d.heading.base, d.heading.size, true, HEADING_COLOR);
  fillRect(d.heading.underline, d.accent);

  // Fields
  for (const f of d.fields) {
    text(f.label, f.labelX, f.labelBase, d.labelSize, true, LABEL_COLOR);
    boxRect(f.box, VOUCHER_FILL);
    const wPt = px(f.box[2]) - 2 * PAD_X_PT;
    const fit = fitSingleLine(data[f.key], wPt);
    if (fit.text) text(fit.text, f.box[0] + PAD_X_PT / s, f.box[1] + f.box[3] / 2 + (0.34 * fit.size) / s, fit.size, false, VALUE_COLOR, "l", true);
  }

  // Visit cards
  for (const c of d.cards) {
    boxRect(c.rect, "#FFFFFF");
    fillRect(c.accent, d.accent);
    text(c.title, c.titleX, d.cardTitleBase, d.cardTitleSize, true, TEXT_COLOR);
    if (c.note) {
      const titleW = textWidthPt(c.title, d.cardTitleSize * s, true) / s;
      text(c.note, c.titleX + titleW + d.noteGap, d.cardTitleBase, d.noteSize, false, LABEL_COLOR);
    }
    text("Check In Date", c.inLabelX, d.cardLabelBase, d.cardLabelSize, true, LABEL_COLOR);
    text("Check Out Date", c.outLabelX, d.cardLabelBase, d.cardLabelSize, true, LABEL_COLOR);
    for (const [box, key] of [[c.inBox, c.inKey], [c.outBox, c.outKey]] as const) {
      boxRect(box, VOUCHER_FILL);
      const fit = fitSingleLine(data[key], px(box[2]) - 2 * PAD_X_PT);
      if (fit.text) text(fit.text, box[0] + PAD_X_PT / s, box[1] + box[3] / 2 + (0.34 * fit.size) / s, fit.size, false, VALUE_COLOR, "l", true);
    }
  }

  // Guest table (Pre / Post night). Rows that do not fit page 1 continue on further pages.
  const extraPages: string[] = [];
  if (d.table) {
    const [tx, ty, tw, th] = d.table;
    const rowH = d.labelSize * NIGHT_ROW;
    const rows = data.nightRows ?? [];
    const drawRows = (top: number, slice: VoucherNightRow[]) => {
      let y = top;
      [null, ...slice].forEach((row) => {
        // One row per room: as tall as its number of guest names; every other cell is one merged cell of that height.
        const names = row ? nightNameLines(row.name) : [""];
        const h = rowH * names.length;
        let x = tx;
        for (const [title, share, key] of NIGHT_COLUMNS) {
          const w = tw * share;
          boxRect([x, y, w, h], row ? "#FFFFFF" : d.accent);
          if (row && key === "name") {
            names.forEach((line, n) => {
              const fit = fitSingleLine(line, px(w) - 2 * PAD_X_PT, d.labelSize * 1.15 * s);
              text(fit.text, x + PAD_X_PT / s, y + n * rowH + rowH / 2 + (0.34 * fit.size) / s, fit.size, false, VALUE_COLOR, "l", true);
            });
          } else {
            const fit = fitSingleLine(row ? row[key] : title, px(w) - 2 * PAD_X_PT, d.labelSize * 1.15 * s);
            text(fit.text, x + PAD_X_PT / s, y + h / 2 + (0.34 * fit.size) / s, fit.size, !row, row ? VALUE_COLOR : "#FFFFFF", "l", true);
          }
          x += w;
        }
        y += h;
      });
    };
    // How many rows fit in `cap` single-line slots (a room with several guests takes one slot per name; at least one row).
    const takeRows = (list: VoucherNightRow[], cap: number) => {
      let used = 0;
      let n = 0;
      while (n < list.length) {
        const lines = nightNameLines(list[n].name).length;
        if (n > 0 && used + lines > cap) break;
        used += lines;
        n += 1;
      }
      return n;
    };
    const firstCap = Math.max(1, Math.floor(th / rowH) - 1);
    const first = takeRows(rows, firstCap);
    drawRows(ty, rows.slice(0, first));
    const perPageCap = Math.max(1, Math.floor((d.H - 80) / rowH) - 1);
    for (let i = first; i < rows.length; ) {
      const n = takeRows(rows.slice(i), perPageCap);
      const start = ops.length;
      drawRows(40, rows.slice(i, i + n));
      extraPages.push(ops.splice(start).join("\n"));
      i += n;
    }
  }

  // Large text boxes: Remarks, plus Service Required on the service voucher
  const areas = d.remarks ? [{ label: "REMARKS", spec: d.remarks, value: data.remarks }] : [];
  if (d.service) areas.push({ label: "Service Required", spec: d.service, value: data.serviceRequired });
  for (const { label, spec, value } of areas) {
    text(label, spec.labelX, spec.labelBase, d.cardLabelSize, true, LABEL_COLOR);
    const b = spec.box;
    boxRect(b, VOUCHER_FILL);
    const fit = fitMultiLine(value, px(b[2]) - 2 * PAD_X_PT, px(b[3]) - 2 * PAD_Y_PT);
    fit.lines.forEach((line, i) => {
      if (!line) return;
      const base = b[1] + (PAD_Y_PT + fit.size * 0.92 + i * fit.lineHeight) / s;
      text(line, b[0] + PAD_X_PT / s, base, fit.size, false, VALUE_COLOR, "l", true);
    });
  }

  // Signature block — "Ms <signed-in user>" and "Date: <today>", cut with "…" if wider than the signature line.
  fillRect(d.signature.line, HEADING_COLOR);
  signatureLines(data).forEach((t, i) => {
    const sizePt = d.signature.size * s;
    text(ellipsize(t, px(d.signature.line[2]), sizePt), d.signature.x, d.signature.bases[i], d.signature.size, false, TEXT_COLOR);
  });

  // Footer bar
  fillRect(d.footer.rect, d.accent);
  text(d.footer.text, d.footer.rect[0] + d.footer.rect[2] / 2, d.footer.base, d.footer.size, true, "#FFFFFF", "c");

  // Logo
  const raster = await loadRaster(d.logo.src);
  {
    const [lx, ly, lw, lh] = d.logo.rect;
    ops.push(`q ${n3(px(lw))} 0 0 ${n3(px(lh))} ${n3(px(lx))} ${n3(PAGE_H_PT - (ly + lh) * s)} cm /Im0 Do Q`);
  }

  // ── Assemble the file ──────────────────────────────────────────────────────
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (u: Uint8Array) => {
    parts.push(u);
    len += u.length;
  };
  const str = (v: string) => push(enc.encode(v));
  const object = (num: number, dict: string, stream?: Uint8Array) => {
    offsets[num] = len;
    str(`${num} 0 obj\n${dict}\n`);
    if (stream) {
      str("stream\n");
      push(stream);
      str("\nendstream\n");
    }
    str("endobj\n");
  };

  const content = enc.encode(ops.join("\n"));
  const hasMask = !!raster.alpha;
  const imgNum = 7;
  const maskNum = 8;

  str("%PDF-1.4\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  const pageBase = hasMask ? 9 : 8;
  const kids = [3, ...extraPages.map((_, i) => pageBase + i * 2)];
  object(2, `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n3(PAGE_W_PT)} ${n3(PAGE_H_PT)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << /Im0 ${imgNum} 0 R >> >> /Contents 6 0 R >>`,
  );
  object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  object(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  object(6, `<< /Length ${content.length} >>`, content);

  const imageStream = async (raw: Uint8Array, dict: string, num: number) => {
    const packed = await deflate(raw);
    const body = packed ?? raw;
    object(num, `<< ${dict}${packed ? " /Filter /FlateDecode" : ""} /Length ${body.length} >>`, body);
  };
  await imageStream(
    raster.rgb,
    `/Type /XObject /Subtype /Image /Width ${raster.w} /Height ${raster.h} /ColorSpace /DeviceRGB /BitsPerComponent 8${hasMask ? ` /SMask ${maskNum} 0 R` : ""}`,
    imgNum,
  );
  if (hasMask && raster.alpha) {
    await imageStream(raster.alpha, `/Type /XObject /Subtype /Image /Width ${raster.w} /Height ${raster.h} /ColorSpace /DeviceGray /BitsPerComponent 8`, maskNum);
  }

  extraPages.forEach((page, i) => {
    const num = pageBase + i * 2;
    const body = enc.encode(page);
    object(num, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n3(PAGE_W_PT)} ${n3(PAGE_H_PT)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents ${num + 1} 0 R >>`);
    object(num + 1, `<< /Length ${body.length} >>`, body);
  });

  const count = pageBase + extraPages.length * 2;
  const xrefAt = len;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let i = 1; i < count; i++) xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  str(`${xref}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Bytes → base64 (chunked so a bigger file does not overflow the call stack). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}