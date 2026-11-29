import type { BookingPaxDetail } from './entities/booking.entity';
import { VendorEmailKind, VendorEmailSection } from './entities/booking-vendor-email.entity';
import { nightsBetween, stayCheckOutOf, type VendorEmailLine } from './utils/vendor-email-lines.util';

/**
 * The three vendor emails the Reservation department sends, as built-in defaults.
 *
 * Offices can replace any of them in Itinerary → Email Templates by creating a template in one of
 * the categories below (mark it "Default" to make it the one that is pre-selected). When no saved
 * template exists for a category, the built-in text here is used — so the feature works from day one.
 *
 * Merge fields use the same {{name}} style as the itinerary emails:
 *   {{vendorName}} {{contactPerson}} {{bookingNumber}} {{guestName}} {{destination}} {{pax}}
 *   {{arrivalDate}} {{departureDate}} {{servicesTable}} {{voucherNumbers}} {{amendmentNote}}
 *   {{senderName}} {{senderEmail}} {{companyName}}
 *   Preliminary-booking fields: {{bookingFileName}} {{qtRefNo}} {{fileRef}} {{paxNames}} {{servicesList}}
 *   {{serviceArrivalDate}} {{serviceDepartureDate}} {{serviceDates}}
 *   Stay (hotel) booking-request fields: {{agentCompany}} {{stayDetails}} {{senderSignature}}
 *   {{preNightDates}} {{postNightDates}}  dates of the extra Pre / Post nights (empty when there are none; the arrival /
 *   departure dates and the night count never include them)
 *   {{fileAndReference}}  "<file name> (<booking reference>)" — just the file name when both are the same
 *   Flight (ticketing) fields: {{flightSectors}} {{flightDates}} {{pnr}} {{agentCompanyPan}}
 *   {{flightPaxTable}}  Name of the Client / Nationality  ·  {{flightPaxDetailsTable}}  the full pax list with passport details
 */

export const VENDOR_EMAIL_CATEGORY: Record<VendorEmailKind, string> = {
  [VendorEmailKind.PRELIMINARY]: 'vendor_preliminary',
  [VendorEmailKind.AMENDMENT]: 'vendor_amendment',
  [VendorEmailKind.FINAL]: 'vendor_final',
};

export const VENDOR_EMAIL_KIND_LABEL: Record<VendorEmailKind, string> = {
  [VendorEmailKind.PRELIMINARY]: 'Preliminary booking',
  [VendorEmailKind.AMENDMENT]: 'Amendment',
  [VendorEmailKind.FINAL]: 'Final booking',
};

/** Merge fields offered in the template editor for these categories. */
export const VENDOR_EMAIL_PLACEHOLDERS = [
  '{{vendorName}}',
  '{{contactPerson}}',
  '{{bookingNumber}}',
  '{{guestName}}',
  '{{destination}}',
  '{{pax}}',
  '{{arrivalDate}}',
  '{{departureDate}}',
  '{{servicesTable}}',
  '{{voucherNumbers}}',
  '{{amendmentNote}}',
  '{{senderName}}',
  '{{senderEmail}}',
  '{{companyName}}',
  '{{bookingFileName}}',
  '{{qtRefNo}}',
  '{{fileRef}}',
  '{{paxNames}}',
  '{{servicesList}}',
  '{{serviceArrivalDate}}',
  '{{serviceDepartureDate}}',
  '{{serviceDates}}',
  '{{agentCompany}}',
  '{{stayDetails}}',
  '{{preNightDates}}',
  '{{postNightDates}}',
  '{{senderSignature}}',
  '{{fileAndReference}}',
  '{{flightSectors}}',
  '{{flightDates}}',
  '{{pnr}}',
  '{{agentCompanyPan}}',
  '{{flightPaxTable}}',
  '{{flightPaxDetailsTable}}',
];

/** Left in the body of an amendment email until the sender replaces it with what actually changed. */
export const AMENDMENT_NOTE_MARKER = '[Describe the change here]';

export interface BuiltInVendorTemplate {
  name: string;
  subject: string;
  bodyHtml: string;
}

export const DEFAULT_VENDOR_TEMPLATES: Record<VendorEmailKind, BuiltInVendorTemplate> = {
  [VendorEmailKind.PRELIMINARY]: {
    name: 'Preliminary booking (standard)',
    // "Booking for - (<Booking File Name> / <QT Ref No>)" — QT Ref No is dropped when the booking has no quotation.
    subject: 'Booking for - ({{fileRef}})',
    bodyHtml: `<p>Dear Sir/ Madam</p>
<p>We would like to request you to reserve and confirm accommodation and services for our clients as per details given below:</p>
<p>
  File Name - {{bookingFileName}}<br/>
  Pax Name - {{paxNames}}<br/>
  Services type: {{servicesList}}
</p>
<p>
  Service Required Date:<br/>
  {{preNightLine}}Date of Arrival: {{serviceArrivalDate}}<br/>
  Date of Departure: {{serviceDepartureDate}}{{postNightLine}}
</p>
<p>Your confirmation on the requested booking at your earliest convenience would be highly appreciated.</p>
<p>We will keep you updated with any changes to the booking on a timely basis. Service Voucher and billing information shall be shared with you nearer to service date.</p>
<p>With Best Regards,<br/>{{senderName}}<br/>{{senderEmail}}<br/>{{companyName}}</p>`,
  },

  [VendorEmailKind.AMENDMENT]: {
    name: 'Amendment (standard)',
    subject: 'Amendment – {{bookingNumber}} – {{guestName}}',
    bodyHtml: `<p>Dear {{contactPerson}},</p>
<p>Greetings from {{companyName}}.</p>
<p>Please note the following <strong>amendment</strong> to our booking <strong>{{bookingNumber}}</strong> for {{guestName}}:</p>
<p>{{amendmentNote}}</p>
<p>The booking now stands as follows:</p>
{{servicesTable}}
<p>Kindly confirm the amended arrangements by reply. If anything cannot be accommodated, please let us know right away.</p>
<p>Thank you for your understanding.</p>
<p>Warm regards,<br/>{{senderName}}<br/>{{companyName}}</p>`,
  },

  [VendorEmailKind.FINAL]: {
    name: 'Final booking + voucher (standard)',
    // A reply into the preliminary email's thread. When this vendor already got a preliminary email,
    // the compose step uses that email's exact subject with "Re: " in front instead of this text.
    subject: 'Re: Booking for - ({{fileRef}})',
    bodyHtml: `<p>Dear Sir/ Madam</p>
<p>Please herewith find the Final Bookings for our clients as per our previous conversation.</p>
<p>
  File Name - {{bookingFileName}}<br/>
  Pax Name - {{paxNames}}<br/>
  Services type: {{servicesList}}
</p>
<p>
  Service Required Date:<br/>
  {{preNightLine}}Date of Arrival: {{serviceArrivalDate}}<br/>
  Date of Departure: {{serviceDepartureDate}}{{postNightLine}}
</p>
<p>Attached herewith, please find our Service Voucher.</p>
<p>
  Invoicing Details:<br/>
  Please attach our service voucher along with your invoice addressed to:<br/>
  Royal Mountain Travel / RM Tours &amp; Trek
</p>
<p>With Best Regards,<br/>{{senderName}}<br/>{{senderEmail}}<br/>{{companyName}}</p>`,
  },
};

/**
 * Activity-supplier variants of the preliminary / final emails. Suppliers are not hotels, so the
 * opening sentence says "services" only, and "Service Required Date" shows the date(s) the supplier
 * is needed on one line — no Arrival / Departure pair. Hotel, transport and flight emails keep the
 * standard text above.
 */
const SUPPLIER_DATE_BLOCK = `<p>Service Required Date: {{serviceDates}}</p>`;

export const DEFAULT_SUPPLIER_VENDOR_TEMPLATES: Partial<Record<VendorEmailKind, BuiltInVendorTemplate>> = {
  [VendorEmailKind.PRELIMINARY]: {
    ...DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.PRELIMINARY],
    name: 'Preliminary booking – activity supplier (standard)',
    bodyHtml: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.PRELIMINARY].bodyHtml
      .replace('reserve and confirm accommodation and services', 'reserve and confirm services')
      .replace(/<p>\s*Service Required Date:<br\/>[\s\S]*?<\/p>/, SUPPLIER_DATE_BLOCK),
  },
  [VendorEmailKind.FINAL]: {
    ...DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL],
    name: 'Final booking – activity supplier (standard)',
    bodyHtml: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL].bodyHtml.replace(
      /<p>\s*Service Required Date:<br\/>[\s\S]*?<\/p>/,
      SUPPLIER_DATE_BLOCK,
    ),
  },
};

/**
 * Stay (hotel) variant of the preliminary booking email — the "Reservation Team" booking request:
 *   - {{agentCompany}}   the company that handles the booking's agent (Agent → Invoicing Company)
 *   - {{stayDetails}}    the borderless Particulars / Details table (QT reference, file name, check-in /
 *                        check-out, nights, rooms, room category, guests, meal plan)
 *   - {{senderSignature}} empty when the sender has an email-signature image (that image is added at the
 *                        end on send), otherwise the sender's name / email / company
 * Amendment and final emails of the Stay section keep the standard text above.
 */
const STAY_PRELIMINARY_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Preliminary booking – stay (standard)',
  // "Preliminary Booking <Booking File Name> (<Booking Reference>)", e.g. "Preliminary Booking GPAANEA261204-O1 (GPAANEA262105)".
  subject: 'Preliminary Booking {{fileAndReference}}',
  bodyHtml: `<p>Dear Reservation Team,</p>
<p>Greetings from {{agentCompany}}</p>
<p>We would like to request you to kindly book and confirm the accommodation for our clients as per the details outlined below.</p>
<p><strong>BOOKING DETAILS</strong></p>
{{stayDetails}}
<p>We would be thankful if you could kindly check availability and confirm the reservation at your earliest convenience.</p>
<p>We will keep you updated with any changes to the booking on a timely basis.</p>
<p>Service Voucher and billing information shall be shared with you nearer to service date.</p>
<p>Warm Regards,</p>
{{senderSignature}}`,
};

/**
 * Flight (airline ticketing) variants of the preliminary / final emails — the Ticketing Department's formats:
 *   - {{agentCompany}}            the company that handles the booking's agent (Agent → Invoicing Company)
 *   - {{flightPaxTable}}          "Name of the Client / Nationality", one row per pax of the booking's pax list
 *   - {{flightSectors}} / {{flightDates}}   sector and date of this airline's flights on the itinerary
 *   - {{pnr}}                     the PNR Ticketing inserted
 *   - {{flightPaxDetailsTable}}   Pax Name / Date of Birth / Nationality / Passport Number / Passport Expiry date
 *   - {{agentCompanyPan}}         PAN No of that invoicing company (Settings → Company)
 *   - {{senderSignature}}         empty when the sender has an email-signature image (added on send)
 * The subject lines are the standard ones (the final email replies into the preliminary email's thread).
 */
const FLIGHT_PRELIMINARY_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Preliminary booking – flight (standard)',
  subject: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.PRELIMINARY].subject,
  bodyHtml: `<p>Dear Team,</p>
<p>Greetings from {{agentCompany}}</p>
<p>Kindly make reservation as per details given below for your kind perusal.</p>
{{flightPaxTable}}
<p>Bookings for</p>
<p>
  Flight Sector: {{flightSectors}}<br/>
  Flight Date: {{flightDates}}
</p>
<p>We look forward for your confirmation at the earliest</p>
<p>Best Regards</p>
{{senderSignature}}`,
};

const FLIGHT_FINAL_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Final booking – flight (standard)',
  subject: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL].subject,
  bodyHtml: `<p>Dear Team,</p>
<p>Greetings from {{agentCompany}}</p>
<p>
  Kindly issue flight ticket as per details given below for your kind perusal.<br/>
  Required pax details &amp; documents is attached here for your kind reference
</p>
<p>
  Booking File Name: {{bookingFileName}}<br/>
  Number of Pax: {{pax}}<br/>
  PNR: {{pnr}}<br/>
  Flight Date: {{flightDates}}<br/>
  Flight Sector: {{flightSectors}}
</p>
{{flightPaxDetailsTable}}
<p>
  We kindly request you to send us your invoice in favor of<br/>
  {{agentCompany}}<br/>
  PAN No: {{agentCompanyPan}}
</p>
<p>Thank You</p>
<p>Best Regards</p>
{{senderSignature}}`,
};

/** The built-in email text for this kind — the stay / flight / activity-supplier variants for those sections. */
export function defaultVendorTemplate(kind: VendorEmailKind, section: VendorEmailSection): BuiltInVendorTemplate {
  if (section === 'stay' && kind === VendorEmailKind.PRELIMINARY) return STAY_PRELIMINARY_TEMPLATE;
  if (section === 'flight' && kind === VendorEmailKind.PRELIMINARY) return FLIGHT_PRELIMINARY_TEMPLATE;
  if (section === 'flight' && kind === VendorEmailKind.FINAL) return FLIGHT_FINAL_TEMPLATE;
  if (section === 'suppliers') return DEFAULT_SUPPLIER_VENDOR_TEMPLATES[kind] ?? DEFAULT_VENDOR_TEMPLATES[kind];
  return DEFAULT_VENDOR_TEMPLATES[kind];
}

// ── Merge ───────────────────────────────────────────────────────────────────

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PLACEHOLDER_RE = /\{\{\s*(\w+)\s*\}\}/g;

/** Placeholders still present in `text` after merging (typos, or fields we do not know). */
export function leftoverPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER_RE)].map((m) => `{{${m[1]}}}`))];
}

export interface VendorEmailMergeFields {
  vendorName: string;
  contactPerson: string;
  bookingNumber: string;
  guestName: string;
  destination: string;
  pax: string;
  arrivalDate: string;
  departureDate: string;
  voucherNumbers: string;
  senderName: string;
  senderEmail: string;
  companyName: string;
  /** Booking file name (falls back to the booking number). */
  bookingFileName: string;
  /** Quotation (QT) reference of the booking — empty when it has none. */
  qtRefNo: string;
  /** "File name / QT ref" — the part of the preliminary subject line inside the brackets. */
  fileRef: string;
  /** "File name (booking reference)" — the Stay preliminary subject; just the file name when it IS the reference. */
  fileAndReference: string;
  /** Names of every pax on the booking file. */
  paxNames: string;
  /** Plain-text service types of this vendor (room types etc.), one per line, joined with newlines. */
  servicesListText: string;
  /** First / last date this vendor is required (check-in / check-out for hotels). */
  serviceArrivalDate: string;
  serviceDepartureDate: string;
  /** Every distinct date this vendor is needed on, comma-separated (one date for a single-day service). */
  serviceDates: string;
  /** Raw HTML (already safe) — built by buildServicesTableHtml. */
  servicesTableHtml: string;
  /** Company that handles the booking's agent (Agent → Invoicing Company); falls back to companyName. */
  agentCompany: string;
  /** Raw HTML (already safe) — the stay email's Particulars / Details table, built by buildStayDetailsHtml. */
  stayDetailsHtml: string;
  /** Stay emails: date(s) of the extra Pre-nights, e.g. "8 November 2026 to 9 November 2026 (2 nights)"; '' when none. */
  preNightDates: string;
  /** Stay emails: date(s) of the extra Post-nights; '' when none. */
  postNightDates: string;
  /** Raw HTML (already safe) — the sender's text sign-off; '' when their signature image is added on send instead. */
  senderSignatureHtml: string;
  /** Flight emails: the sector of every flight line of this airline ("KTM → PKR; PKR → KTM"), in itinerary order. */
  flightSectors: string;
  /** Flight emails: the date of each of those flights, in the same order ("10 Nov 2026; 15 Nov 2026"). */
  flightDates: string;
  /** Flight emails: the PNR Ticketing entered for these flights ('' when none yet). */
  pnr: string;
  /** PAN / VAT number of the agent's invoicing company (Settings → Company); '' when it cannot be found. */
  agentCompanyPan: string;
  /** Raw HTML (already safe) — "Name of the Client / Nationality" table of the preliminary flight email. */
  flightPaxTableHtml: string;
  /** Raw HTML (already safe) — pax name / date of birth / nationality / passport table of the final flight email. */
  flightPaxDetailsTableHtml: string;
}

/** Subject line: plain text, so values are NOT html-escaped and the table placeholder is dropped. */
export function mergeVendorSubject(subject: string, f: VendorEmailMergeFields): string {
  const plain: Record<string, string> = {
    vendorName: f.vendorName,
    contactPerson: f.contactPerson,
    bookingNumber: f.bookingNumber,
    guestName: f.guestName,
    destination: f.destination,
    pax: f.pax,
    arrivalDate: f.arrivalDate,
    departureDate: f.departureDate,
    voucherNumbers: f.voucherNumbers,
    senderName: f.senderName,
    senderEmail: f.senderEmail,
    companyName: f.companyName,
    bookingFileName: f.bookingFileName,
    qtRefNo: f.qtRefNo,
    fileRef: f.fileRef,
    fileAndReference: f.fileAndReference,
    paxNames: f.paxNames,
    servicesList: f.servicesListText.replace(/\n/g, '; '),
    serviceArrivalDate: f.serviceArrivalDate,
    serviceDepartureDate: f.serviceDepartureDate,
    serviceDates: f.serviceDates,
    servicesTable: '',
    amendmentNote: '',
    agentCompany: f.agentCompany,
    stayDetails: '',
    preNightDates: f.preNightDates,
    postNightDates: f.postNightDates,
    preNightLine: '',
    postNightLine: '',
    senderSignature: '',
    flightSectors: f.flightSectors,
    flightDates: f.flightDates,
    pnr: f.pnr,
    agentCompanyPan: f.agentCompanyPan,
    flightPaxTable: '',
    flightPaxDetailsTable: '',
  };
  return subject.replace(PLACEHOLDER_RE, (m, k) => (k in plain ? plain[k] : m)).replace(/\s{2,}/g, ' ').trim();
}

/** Body: values are escaped, the services table is inserted as HTML. */
export function mergeVendorBody(body: string, f: VendorEmailMergeFields, kind: VendorEmailKind): string {
  const safe: Record<string, string> = {
    vendorName: escapeHtml(f.vendorName),
    contactPerson: escapeHtml(f.contactPerson),
    bookingNumber: escapeHtml(f.bookingNumber),
    guestName: escapeHtml(f.guestName),
    destination: escapeHtml(f.destination),
    pax: escapeHtml(f.pax),
    arrivalDate: escapeHtml(f.arrivalDate),
    departureDate: escapeHtml(f.departureDate),
    voucherNumbers: escapeHtml(f.voucherNumbers),
    senderName: escapeHtml(f.senderName),
    senderEmail: escapeHtml(f.senderEmail),
    companyName: escapeHtml(f.companyName),
    bookingFileName: escapeHtml(f.bookingFileName),
    qtRefNo: escapeHtml(f.qtRefNo),
    fileRef: escapeHtml(f.fileRef),
    fileAndReference: escapeHtml(f.fileAndReference),
    paxNames: escapeHtml(f.paxNames),
    servicesList: f.servicesListText
      .split('\n')
      .filter(Boolean)
      .map((l) => escapeHtml(l))
      .join('<br/>'),
    serviceArrivalDate: escapeHtml(f.serviceArrivalDate),
    serviceDepartureDate: escapeHtml(f.serviceDepartureDate),
    serviceDates: escapeHtml(f.serviceDates),
    servicesTable: f.servicesTableHtml,
    agentCompany: escapeHtml(f.agentCompany),
    stayDetails: f.stayDetailsHtml,
    preNightDates: escapeHtml(f.preNightDates),
    postNightDates: escapeHtml(f.postNightDates),
    // Own line above the arrival date / below the departure date — only when the stay has extra Pre / Post nights.
    preNightLine: f.preNightDates ? `Pre-night: ${escapeHtml(f.preNightDates)}<br/>` : '',
    postNightLine: f.postNightDates ? `<br/>Post-night: ${escapeHtml(f.postNightDates)}` : '',
    senderSignature: f.senderSignatureHtml,
    flightSectors: escapeHtml(f.flightSectors),
    flightDates: escapeHtml(f.flightDates),
    pnr: escapeHtml(f.pnr),
    agentCompanyPan: escapeHtml(f.agentCompanyPan),
    flightPaxTable: f.flightPaxTableHtml,
    flightPaxDetailsTable: f.flightPaxDetailsTableHtml,
    amendmentNote:
      kind === VendorEmailKind.AMENDMENT
        ? `<span style="background:#FEF3C7;">${escapeHtml(AMENDMENT_NOTE_MARKER)}</span>`
        : '',
  };
  return body.replace(PLACEHOLDER_RE, (m, k) => (k in safe ? safe[k] : m));
}

// ── Services table ──────────────────────────────────────────────────────────

const SECTION_COLUMN_LABEL: Record<VendorEmailSection, string> = {
  stay: 'Stay',
  transport: 'Service',
  flight: 'Flight',
  suppliers: 'Activity',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export { fmtDate as formatEmailDate };

/**
 * Plain-text "service types" of one vendor for the preliminary email — one line per distinct
 * service, with its details (room type × count, meal plan, vehicle …). Lines are separated by "\n".
 */
export function buildServicesListText(lines: VendorEmailLine[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) {
    // A hotel line lists just the booked room type(s) — "Accommodation – Deluxe Room" — not room counts, guest names or
    // meal-plan text. Other sections keep their detail rows (vehicle, flight number …).
    const roomNames = (l.stay?.rooms ?? []).map((r) => r.name).filter(Boolean);
    const detail = l.service && roomNames.length ? roomNames.join(' + ') : l.details.length ? l.details.join('; ') : '';
    const text = [l.service, detail].filter(Boolean).join(' – ');
    if (text && !seen.has(text)) {
      seen.add(text);
      out.push(text);
    }
  }
  return out.join('\n');
}

/** Email-safe table of the lines this email is about. */
export function buildServicesTableHtml(lines: VendorEmailLine[], section: VendorEmailSection): string {
  if (lines.length === 0) return '';
  const th = 'padding:8px 10px;border:1px solid #CBD5E1;background:#F1F5F9;text-align:left;font-size:12px;color:#334155;';
  const td = 'padding:8px 10px;border:1px solid #E2E8F0;font-size:13px;vertical-align:top;color:#1E293B;';
  const showPackage = lines.some((l) => !!l.itineraryTitle);

  const rows = lines
    .map((l) => {
      // A stay line shows its range when it has an explicit check-out or spans several nights (multi-day hotel package).
      const when =
        section === 'stay' && (l.endDate || (l.stayNights ?? 1) > 1)
          ? `${fmtDate(l.date)} → ${fmtDate(stayCheckOutOf(l))}`
          : fmtDate(l.date);
      const detail = [
        ...l.details.map((d) => escapeHtml(d)),
        ...(l.notes ? [`<em>Note: ${escapeHtml(l.notes)}</em>`] : []),
      ].join('<br/>');
      return `<tr>
  <td style="${td}white-space:nowrap;">${escapeHtml(when)}</td>
  <td style="${td}"><strong>${escapeHtml(l.service)}</strong>${showPackage && l.itineraryTitle ? `<br/><span style="color:#64748B;font-size:11px;">${escapeHtml(l.itineraryTitle)}</span>` : ''}</td>
  <td style="${td}">${detail || '—'}</td>
</tr>`;
    })
    .join('\n');

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:12px 0;">
  <thead><tr>
    <th style="${th}">${section === 'stay' ? 'Check-in → Check-out' : 'Date'}</th>
    <th style="${th}">${SECTION_COLUMN_LABEL[section]}</th>
    <th style="${th}">Details</th>
  </tr></thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

/** "10 November 2026" — the long form the stay booking-request email uses. */
export function formatEmailDateLong(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// ── Stay: "Booking details" table (Particulars / Details) ───────────────────

const DETAILS_TABLE_STYLE = 'border-collapse:collapse;width:auto;margin:0 0 14px 0;';
const DETAILS_CELL_BASE = 'border:none;background:none;text-align:left;vertical-align:top;font-size:14px;line-height:1.6;color:#1E293B;';
const detailsCellStyle = (tag: 'th' | 'td', first: boolean): string =>
  `${DETAILS_CELL_BASE}${tag === 'th' ? 'padding:0 28px 4px 0;font-weight:bold;' : 'padding:1px 28px 1px 0;font-weight:normal;'}${first ? 'white-space:nowrap;' : ''}`;

/** The stay table is recognised by its "Particulars" header cell — the editor drops classes / data attributes. */
const DETAILS_TABLE_MARKER = /<t[hd](?:\s[^>]*)?>\s*(?:<[^>]+>\s*)*Particulars\b/i;

export interface StayDetailsContext {
  /** QT reference number of the booking (falls back to the booking number when there is no quotation). */
  bookingReference: string;
  bookingFileName: string;
  /** "4 Adults" / "2 Adults + 1 Child". */
  guests: string;
}

/** 1 → "1st", 2 → "2nd", 3 → "3rd", 4 → "4th" … 11 → "11th", 21 → "21st". */
function ordinal(n: number): string {
  const v = n % 100;
  const suffix = ['th', 'st', 'nd', 'rd'];
  return `${n}${suffix[(v - 20) % 10] || suffix[v] || suffix[0]}`;
}

/**
 * Check-out of one stay line. A hotel is picked per night on the itinerary, so a line normally carries
 * only its check-in date (the night it covers); its check-out is then the next day. A line that carries a
 * multi-day hotel package ("2N/3D") checks out after all of the package's nights, and an explicit check-out
 * later than that is kept as is (see stayCheckOutOf).
 */
function stayCheckOut(l: VendorEmailLine): string | null {
  return stayCheckOutOf(l);
}

/**
 * The extra Pre-nights / Post-nights of a stay, in words: "8 November 2026 (1 night)" or
 * "8 November 2026 to 9 November 2026 (2 nights)". Each date is a night the guests sleep at the hotel. '' when none.
 */
export function nightExtensionText(lines: VendorEmailLine[], kind: 'pre' | 'post'): string {
  const dates = [...new Set(lines.filter((l) => l.nightKind === kind).map((l) => l.date).filter((d): d is string => !!d))].sort();
  if (dates.length === 0) return '';
  const range = dates.length === 1 ? formatEmailDateLong(dates[0]) : `${formatEmailDateLong(dates[0])} to ${formatEmailDateLong(dates[dates.length - 1])}`;
  return `${range} (${dates.length} night${dates.length === 1 ? '' : 's'})`;
}

/**
 * The stay booking-request table — Particulars / Details, no borders:
 * Booking Reference · Booking File Name · Check-in · Check-out · No. of Nights · No. of Rooms ·
 * Room Category · No. of Guests · Meal Plan.
 * Back-to-back nights at the same hotel are ONE visit: check-in is the first night and check-out the
 * day after the last night (i.e. the day the guests move on — the next hotel's check-in). A hotel that
 * is used again later on the trip (e.g. Kathmandu at the start and at the end) gets a separate table,
 * headed "1st Visit", "2nd Visit" … in date order.
 *
 * Extra Pre-nights / Post-nights (lines with nightKind) are kept OUT of all of that: check-in is the itinerary's own first
 * night, check-out the day after its own last night, and No. of Nights counts only the itinerary's nights. They get their
 * own "Pre-night Date" row (above the arrival date, first visit) and "Post-night Date" row (below the departure date,
 * last visit), each with its own night count.
 */
export function buildStayDetailsHtml(lines: VendorEmailLine[], ctx: StayDetailsContext): string {
  interface Visit {
    checkIn: string | null;
    checkOut: string | null;
    rooms: Map<string, number>;
    meals: Set<string>;
  }

  // The itinerary's own nights drive check-in / check-out / nights; Pre- and Post-nights are handled separately below.
  // (Only when there is no own night at all — never in practice — everything is treated as before.)
  const ownLines = lines.filter((l) => !l.nightKind);
  const splitExtras = ownLines.length > 0;
  const baseLines = splitExtras ? ownLines : lines;
  const preLines = splitExtras ? lines.filter((l) => l.nightKind === 'pre') : [];
  const postLines = splitExtras ? lines.filter((l) => l.nightKind === 'post') : [];

  const nights = baseLines
    .map((l) => ({ l, checkIn: l.date, checkOut: stayCheckOut(l) }))
    .sort((a, b) => (a.checkIn ?? '').localeCompare(b.checkIn ?? ''));

  const visits: Visit[] = [];
  for (const n of nights) {
    const last = visits[visits.length - 1];
    // Same visit when this night starts on / before the day the previous night(s) check out (or neither has a date).
    const continues =
      !!last &&
      (last.checkIn === null
        ? n.checkIn === null
        : n.checkIn !== null && last.checkOut !== null && n.checkIn <= last.checkOut);
    let v: Visit;
    if (continues) {
      v = last!;
      if (n.checkOut && (!v.checkOut || n.checkOut > v.checkOut)) v.checkOut = n.checkOut;
    } else {
      v = { checkIn: n.checkIn, checkOut: n.checkOut, rooms: new Map(), meals: new Set() };
      visits.push(v);
    }
    // Same room type on several nights of one visit is the same rooms, not extra rooms.
    for (const r of n.l.stay?.rooms ?? []) v.rooms.set(r.name, Math.max(v.rooms.get(r.name) ?? 0, r.count));
    for (const m of n.l.stay?.mealPlans ?? []) v.meals.add(m);
  }

  // Rooms / meal plan of the extra nights still belong to the hotel's request: add them to the first / last visit.
  const addExtras = (v: Visit | undefined, extra: VendorEmailLine[]) => {
    if (!v) return;
    for (const l of extra) {
      for (const r of l.stay?.rooms ?? []) v.rooms.set(r.name, Math.max(v.rooms.get(r.name) ?? 0, r.count));
      for (const m of l.stay?.mealPlans ?? []) v.meals.add(m);
    }
  };
  addExtras(visits[0], preLines);
  addExtras(visits[visits.length - 1], postLines);
  const preText = nightExtensionText(preLines, 'pre');
  const postText = nightExtensionText(postLines, 'post');

  const table = (rows: [string, string][]): string => {
    const head = `<thead><tr><th style="${detailsCellStyle('th', true)}">Particulars</th><th style="${detailsCellStyle('th', false)}">Details</th></tr></thead>`;
    const body = rows
      .map(([k, v]) => `<tr><td style="${detailsCellStyle('td', true)}">${escapeHtml(k)}</td><td style="${detailsCellStyle('td', false)}">${escapeHtml(v)}</td></tr>`)
      .join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="${DETAILS_TABLE_STYLE}">${head}<tbody>${body}</tbody></table>`;
  };

  return visits
    .map((st, i) => {
      const nightCount = nightsBetween(st.checkIn, st.checkOut);
      const roomCount = [...st.rooms.values()].reduce((a, b) => a + b, 0);
      // Pre-nights sit on the first visit, Post-nights on the last one.
      const pre = i === 0 ? preText : '';
      const post = i === visits.length - 1 ? postText : '';
      const hasExtras = !!(preText || postText);
      const rows: [string, string][] = [
        ['Booking Reference', ctx.bookingReference || '—'],
        ['Booking File Name', ctx.bookingFileName || '—'],
        ...(pre ? [['Pre-night Date', pre] as [string, string]] : []),
        [hasExtras ? 'Date of Arrival (Check-in)' : 'Check-in', formatEmailDateLong(st.checkIn)],
        [hasExtras ? 'Date of Departure (Check-out)' : 'Check-out', formatEmailDateLong(st.checkOut)],
        ...(post ? [['Post-night Date', post] as [string, string]] : []),
        [hasExtras ? 'No. of Nights (excl. pre/post-night)' : 'No. of Nights', nightCount ? String(nightCount) : '—'],
        ['No. of Rooms', roomCount ? String(roomCount) : '—'],
        ['Room Category', [...st.rooms.entries()].map(([n, c]) => `${c} ${n}`).join(' + ') || '—'],
        ['No. of Guests', ctx.guests || '—'],
        ['Meal Plan', [...st.meals].join(', ') || '—'],
      ];
      const heading = visits.length > 1 ? `<p><strong>${ordinal(i + 1)} Visit</strong></p>` : '';
      return heading + table(rows);
    })
    .join('\n');
}

// ── Flight: pax tables ──────────────────────────────────────────────────────

const FLIGHT_TABLE_STYLE = 'border-collapse:collapse;width:100%;margin:12px 0;';
const FLIGHT_TH_STYLE = 'padding:4px 8px;border:1px solid #000000;background:#C5D0E6;text-align:left;font-size:13px;font-weight:normal;color:#000000;';
const FLIGHT_TD_STYLE = 'padding:4px 8px;border:1px solid #000000;font-size:13px;vertical-align:top;color:#000000;';

/** The flight pax tables are recognised by their first header cell — the editor drops classes / data attributes. */
const FLIGHT_TABLE_MARKER = /<t[hd](?:\s[^>]*)?>\s*(?:<[^>]+>\s*)*(?:Name of the Client|Pax Name)\b/i;

/** yyyy-MM-dd (or a longer ISO string) → "10 Nov 2026"; '—' when empty or not a date. */
function paxDate(v: string | null | undefined): string {
  const iso = String(v ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? fmtDate(iso) : '—';
}

const paxLabel = (p: BookingPaxDetail): string => p.paxName?.trim() || (p.label ? `Pax ${p.label}` : '—');
const orDash = (v: string | null | undefined): string => v?.trim() || '—';

function flightTable(headers: string[], rows: string[][]): string {
  const head = `<thead><tr>${headers.map((h) => `<th style="${FLIGHT_TH_STYLE}">${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
  const body = rows
    .map((r) => `<tr>${r.map((c) => `<td style="${FLIGHT_TD_STYLE}">${c}</td>`).join('')}</tr>`)
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="${FLIGHT_TABLE_STYLE}">${head}<tbody>${body}</tbody></table>`;
}

/**
 * Preliminary flight email — "Name of the Client / Nationality", one row per pax of the booking's pax list.
 * A booking without any pax yet gets two empty rows to fill in by hand.
 */
export function buildFlightPaxTableHtml(pax: BookingPaxDetail[]): string {
  const named = (pax ?? []).filter((p) => p && (p.paxName?.trim() || p.nationality?.trim()));
  const rows = named.length
    ? named.map((p) => [escapeHtml(paxLabel(p)), escapeHtml(orDash(p.nationality))])
    : [['&nbsp;', '&nbsp;'], ['&nbsp;', '&nbsp;']];
  return flightTable(['Name of the Client', 'Nationality'], rows);
}

/**
 * Final flight email — Pax Name / Date of Birth / Nationality / Passport Number / Passport Expiry date,
 * one row per pax of the booking's pax list.
 */
export function buildFlightPaxDetailsTableHtml(pax: BookingPaxDetail[]): string {
  const named = (pax ?? []).filter((p) => p && (p.paxName?.trim() || p.passportNo?.trim() || p.nationality?.trim()));
  const rows = named.length
    ? named.map((p) => [
        escapeHtml(paxLabel(p)),
        escapeHtml(paxDate(p.dob)),
        escapeHtml(orDash(p.nationality)),
        escapeHtml(orDash(p.passportNo)),
        escapeHtml(paxDate(p.passportExpiry)),
      ])
    : [['&nbsp;', '&nbsp;', '&nbsp;', '&nbsp;', '&nbsp;']];
  return flightTable(['Pax Name', 'Date of Birth', 'Nationality', 'Passport Number', 'Passport Expiry date'], rows);
}

// ── Table styling after the rich-text editor ────────────────────────────────

const TABLE_STYLE = 'border-collapse:collapse;width:100%;margin:12px 0;';
const TH_STYLE = 'padding:8px 10px;border:1px solid #CBD5E1;background:#F1F5F9;text-align:left;font-size:12px;color:#334155;';
const TD_STYLE = 'padding:8px 10px;border:1px solid #E2E8F0;font-size:13px;vertical-align:top;color:#1E293B;';

/**
 * The compose dialog's rich-text editor drops inline styles from tables, so the services table
 * would reach the vendor as an unstyled grid. Before sending, give every table / header cell /
 * cell that has no style of its own the same look buildServicesTableHtml() produces.
 */
export function styleBareTables(html: string): string {
  const add = (tag: string, style: string) => (m: string, attrs: string) =>
    /\sstyle\s*=/i.test(attrs) ? m : `<${tag}${attrs} style="${style}">`;

  /** Services table etc.: grid with a grey header row. */
  const styleGeneric = (block: string): string =>
    block
      .replace(/<table((?:\s[^>]*)?)>/gi, add('table', TABLE_STYLE))
      .replace(/<th((?:\s[^>]*)?)>/gi, add('th', TH_STYLE))
      .replace(/<td((?:\s[^>]*)?)>/gi, add('td', TD_STYLE));

  /** Flight pax tables: black grid, light-blue header row. */
  const styleFlight = (block: string): string =>
    block
      .replace(/<table((?:\s[^>]*)?)>/gi, add('table', FLIGHT_TABLE_STYLE))
      .replace(/<th((?:\s[^>]*)?)>/gi, add('th', FLIGHT_TH_STYLE))
      .replace(/<td((?:\s[^>]*)?)>/gi, add('td', FLIGHT_TD_STYLE));

  /** Stay "Booking details" table: no borders, bold header, labels on one line. */
  const styleDetails = (block: string): string =>
    block
      .replace(/<table((?:\s[^>]*)?)>/i, add('table', DETAILS_TABLE_STYLE))
      .replace(/<tr(?:\s[^>]*)?>[\s\S]*?<\/tr>/gi, (row) => {
        let cell = 0;
        return row.replace(/<(th|td)((?:\s[^>]*)?)>/gi, (m: string, tag: string, attrs: string) => {
          const first = cell++ === 0;
          return /\sstyle\s*=/i.test(attrs) ? m : `<${tag}${attrs} style="${detailsCellStyle(tag.toLowerCase() as 'th' | 'td', first)}">`;
        });
      });

  return (
    html
      // The editor wraps tables in <figure class="table">, which browsers indent by default.
      .replace(/<figure((?:\s[^>]*)?\sclass\s*=\s*"[^"]*\btable\b[^"]*"[^>]*)>/gi, add('figure', 'margin:0;'))
      .replace(/<table(?:\s[^>]*)?>[\s\S]*?<\/table>/gi, (block) =>
        DETAILS_TABLE_MARKER.test(block) ? styleDetails(block) : FLIGHT_TABLE_MARKER.test(block) ? styleFlight(block) : styleGeneric(block),
      )
  );
}