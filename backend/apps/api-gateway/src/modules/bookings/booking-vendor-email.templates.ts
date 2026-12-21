import type { BookingPaxDetail } from './entities/booking.entity';
import { VendorEmailKind, VendorEmailSection } from './entities/booking-vendor-email.entity';
import { addDaysIso, nightsBetween, stayCheckOutOf, type VendorEmailLine, type VendorPackageService } from './utils/vendor-email-lines.util';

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
 *   Stay preliminary (group format): {{groupDetails}}  the Trip code / Pax / Rooms / Meal plan / Room category / Booking ref block,
 *   the Arrival / Departure dates of each visit and the Extra-night (pre / post) tables  ·  {{salesContacts}}  name and phone of
 *   the sales members assigned to the booking's agent (the stay Final email uses the same two fields)
 *   Flight (ticketing) fields: {{flightSectors}} {{flightDates}} {{pnr}} {{agentCompanyPan}}
 *   {{flightPaxTable}}  Name of the Client / Nationality  ·  {{flightPaxDetailsTable}}  the full pax list with passport details
 *   Transport fields: {{vehicleNumbers}} {{roadCaptains}}  the vehicle number(s) / road captain(s) selected on the itinerary table
 *   ("To be Advised" until selected)  ·  {{transportDetails}}  Vehicle Booked / Number / Road Captain of every vehicle, day by day
 *   (all empty for other sections)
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
  '{{groupDetails}}',
  '{{packageServices}}',
  '{{salesContacts}}',
  '{{fileAndReference}}',
  '{{flightSectors}}',
  '{{flightDates}}',
  '{{pnr}}',
  '{{agentCompanyPan}}',
  '{{flightPaxTable}}',
  '{{flightPaxDetailsTable}}',
  '{{transportDetails}}',
  '{{vehicleNumbers}}',
  '{{roadCaptains}}',
  '{{qtNoLine}}',
  '{{qtNoSubject}}',
  '{{bookingNoSubject}}',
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
 * Stay (hotel) variant of the preliminary booking email — the group "Preliminary booking" format:
 *   - {{agentCompany}}   the company that handles the booking's agent (Agent → Invoicing Company)
 *   - {{groupDetails}}   Trip code / No of pax / Rooms required / Meal plan / Room category / Booking ref no (and the
 *                        tour leader's name when the itinerary has one), then the Arrival / Departure dates of every
 *                        visit, then the Extra-night (pre / post) tables when the booking has such nights
 *   - {{salesContacts}}  the sales members assigned to the booking's agent — name and phone, one per line
 * No sign-off: the email ends with the sales contacts (the sender's signature image, if any, is added on send).
 * Amendment and final emails of the Stay section keep the standard text above.
 */
const STAY_PRELIMINARY_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Preliminary booking – stay (standard)',
  // "Preliminary Booking <Booking File Name> (<Booking Reference>)", e.g. "Preliminary Booking GPAANEA261204-O1 (GPAANEA262105)".
  subject: 'Preliminary Booking {{fileAndReference}}',
  bodyHtml: `<p>Dear Team,</p>
<p>Namaste and Warm Greeting from {{agentCompany}}!</p>
<p>Please kindly herewith find the Preliminary booking for the captioned group at {{vendorName}} as per the details mentioned below. Your confirmation on the same for the above booking at your earliest convenience would be highly appreciated.</p>
{{groupDetails}}
{{packageServices}}
<p>Please do not hesitate to contact us or write to us should you require more information. You may call us in our office numbers during office hours or in case of emergency, please do not hesitate to contact us at mobile numbers given below:</p>
{{salesContacts}}`,
};

/**
 * Stay (hotel) variant of the AMENDMENT email — exactly the content of the stay preliminary email (same opening,
 * trip details, visit dates, extra-night tables and sales contacts); wherever the preliminary email says
 * "Preliminary booking" this one says "Amended booking" (subject and opening sentence). Nothing else differs.
 */
const STAY_AMENDMENT_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Amendment – stay (standard)',
  // "Amended Booking <Booking File Name> (<Booking Reference>)".
  subject: 'Amended Booking {{fileAndReference}}',
  // The "Services:" block (selected hotel package) belongs to the preliminary email only.
  bodyHtml: STAY_PRELIMINARY_TEMPLATE.bodyHtml.replace('find the Preliminary booking for', 'find the Amended booking for').replace('{{packageServices}}\n', ''),
};

/**
 * Stay (hotel) variant of the FINAL booking email — the same group format as the preliminary one, with:
 *   - "final booking" in the opening sentence
 *   - QT REF NO and CLIENT NAME ("Attached Rooming List") in the trip block, and the tour leader's phone after the name
 *   - the same "Services:" block as the preliminary email (the selected hotel package(s), day by day; nothing when none)
 *   - the "Mode of Payment" line (billed to the agent's invoicing company) after the visits / extra-night tables
 *   - "Thank You," after the sales contacts
 * The service voucher(s) and the Rooming List (Excel) go along as attachments on send.
 */
const STAY_FINAL_TEMPLATE: BuiltInVendorTemplate = {
  name: 'Final booking – stay (standard)',
  subject: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL].subject,
  bodyHtml: `<p>Dear Team,</p>
<p>Namaste and Warm Greeting from {{agentCompany}}!</p>
<p>Please kindly herewith find the final booking for the captioned group at {{vendorName}} as per the details mentioned below. Your confirmation on the same for the above booking at your earliest convenience would be highly appreciated.</p>
{{groupDetails}}
{{packageServices}}
<p><strong>Mode of Payment: Bill to Company Name {{agentCompany}}.</strong></p>
<p>Please do not hesitate to contact us or write to us should you require more information. You may call us in our office numbers during office hours or in case of emergency, please do not hesitate to contact us at mobile numbers given below:</p>
{{salesContacts}}
<p><strong>Thank You,</strong></p>`,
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

/**
 * Transport variants of the three vendor emails. The subject names the email ("Preliminary Booking - (…)", "Amendment
 * Booking - (…)", "Final Booking - (…)"), and the body lists the vehicle number(s) and road captain(s) selected on the
 * booking's itinerary table, day by day (see buildTransportDetailsHtml):
 *   {{vehicleNumbers}} {{roadCaptains}}   "To be Advised" until they are selected
 */
const TRANSPORT_PRELIMINARY_TEMPLATE: BuiltInVendorTemplate = {
  ...DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.PRELIMINARY],
  name: 'Preliminary booking – transport (standard)',
  subject: 'Preliminary Booking - ({{bookingFileName}}{{bookingNoSubject}})',
  bodyHtml: `<p>Dear Sir/ Madam</p>
<p>We would like to request you to reserve and confirm transport and services for our clients as per details given below:</p>
{{qtNoLine}}<p>
  File Name - {{bookingFileName}}<br/>
  Pax Name - {{paxNames}}
</p>
{{transportDetails}}
<p>Your confirmation on the requested booking at your earliest convenience would be highly appreciated.</p>
<p>We will keep you updated with any changes to the booking on a timely basis. Service Voucher and billing information shall be shared with you nearer to service date.</p>
<p>With Best Regards,<br/>{{senderName}}<br/>{{senderEmail}}<br/>{{companyName}}</p>`,
};

const TRANSPORT_AMENDMENT_TEMPLATE: BuiltInVendorTemplate = {
  ...DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.AMENDMENT],
  name: 'Amendment – transport (standard)',
  subject: 'Amendment Booking - ({{bookingFileName}}{{bookingNoSubject}})',
  // The amendment text has no "Services type" line, so the service blocks go right under the services table.
  bodyHtml: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.AMENDMENT].bodyHtml.replace(
    '{{servicesTable}}\n',
    `{{servicesTable}}\n{{transportDetails}}\n`,
  ).replace(
    '<p>The booking now stands as follows:</p>\n',
    '{{qtNoLine}}<p>The booking now stands as follows:</p>\n',
  ),
};

const TRANSPORT_FINAL_TEMPLATE: BuiltInVendorTemplate = {
  ...DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL],
  name: 'Final booking + voucher – transport (standard)',
  subject: 'Final Booking - ({{bookingFileName}}{{bookingNoSubject}})',
  // "Services type" and the "Service Required Date" (arrival / departure) block are replaced by the day-by-day service blocks.
  bodyHtml: DEFAULT_VENDOR_TEMPLATES[VendorEmailKind.FINAL].bodyHtml
    .replace('as per our previous conversation.</p>\n', 'as per our previous conversation.</p>\n{{qtNoLine}}')
    .replace('  Pax Name - {{paxNames}}<br/>\n  Services type: {{servicesList}}\n</p>', '  Pax Name - {{paxNames}}\n</p>\n{{transportDetails}}')
    .replace(
      /<p>\n  Service Required Date:<br\/>\n  \{\{preNightLine\}\}Date of Arrival: \{\{serviceArrivalDate\}\}<br\/>\n  Date of Departure: \{\{serviceDepartureDate\}\}\{\{postNightLine\}\}\n<\/p>\n/,
      '',
    ),
};

/** The built-in email text for this kind — the stay / flight / activity-supplier variants for those sections. */
export function defaultVendorTemplate(kind: VendorEmailKind, section: VendorEmailSection): BuiltInVendorTemplate {
  if (section === 'transport' && kind === VendorEmailKind.PRELIMINARY) return TRANSPORT_PRELIMINARY_TEMPLATE;
  if (section === 'transport' && kind === VendorEmailKind.AMENDMENT) return TRANSPORT_AMENDMENT_TEMPLATE;
  if (section === 'transport' && kind === VendorEmailKind.FINAL) return TRANSPORT_FINAL_TEMPLATE;
  if (section === 'stay' && kind === VendorEmailKind.PRELIMINARY) return STAY_PRELIMINARY_TEMPLATE;
  if (section === 'stay' && kind === VendorEmailKind.FINAL) return STAY_FINAL_TEMPLATE;
  if (section === 'stay' && kind === VendorEmailKind.AMENDMENT) return STAY_AMENDMENT_TEMPLATE;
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
  /** Raw HTML (already safe) — the stay preliminary's trip details, visit dates and extra-night tables (buildStayGroupDetailsHtml). */
  groupDetailsHtml: string;
  /** Raw HTML (already safe) — "Services:" block of the stay preliminary: the selected hotel package(s), day by day (buildStayPackageServicesHtml). '' when none. */
  packageServicesHtml: string;
  /** Raw HTML (already safe) — the sales members of the booking's agent, one "Name: phone" per line (buildSalesContactsHtml). */
  salesContactsHtml: string;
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
  /** Raw HTML (already safe) — transport emails: Vehicle Booked / Vehicle Number / Road Captain of each vehicle (buildTransportDetailsHtml). */
  transportDetailsHtml: string;
  /** Transport emails: the vehicle number(s) selected on the itinerary table, comma-separated ("To be Advised" when none). */
  vehicleNumbers: string;
  /** Transport emails: the road captain(s) selected on the itinerary table, comma-separated ("To be Advised" when none). */
  roadCaptains: string;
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
    groupDetails: '',
    packageServices: '',
    salesContacts: '',
    preNightDates: f.preNightDates,
    postNightDates: f.postNightDates,
    preNightLine: '',
    postNightLine: '',
    qtNoLine: '',
    // " / QT No: <ref>" for the subject line — nothing when the booking has no quotation.
    // " / <booking number>" for the subject line — nothing when the booking number is the file name itself.
    bookingNoSubject: f.bookingNumber && f.bookingNumber !== f.bookingFileName ? ` / ${f.bookingNumber}` : '',
    qtNoSubject: f.qtRefNo ? ` / QT No: ${f.qtRefNo}` : '',
    senderSignature: '',
    flightSectors: f.flightSectors,
    flightDates: f.flightDates,
    pnr: f.pnr,
    agentCompanyPan: f.agentCompanyPan,
    flightPaxTable: '',
    flightPaxDetailsTable: '',
    transportDetails: '',
    vehicleNumbers: f.vehicleNumbers,
    roadCaptains: f.roadCaptains,
  };
  return subject.replace(PLACEHOLDER_RE, (m, k) => (k in plain ? plain[k] : m)).replace(/\s{2,}/g, ' ').trim();
}

/**
 * Transport emails: makes sure the booking's number (the one the "Email vendor" window shows in its title, e.g.
 * "027QT0070") sits right after the file name in the subject — "File name / 027QT0070" — whatever template (built-in or
 * saved) the subject came from. Skipped when the subject already shows it, or when it IS the file name. When the file name
 * is not in the subject, the number is added at its end.
 */
export function ensureBookingNoInSubject(subject: string, fileName: string, bookingNumber: string): string {
  const name = (fileName ?? '').trim();
  const no = (bookingNumber ?? '').trim();
  if (!no || no === name || subject.includes(no)) return subject;
  const at = name ? subject.indexOf(name) : -1;
  if (at >= 0) return subject.slice(0, at + name.length) + ` / ${no}` + subject.slice(at + name.length);
  return `${subject.trim()} / ${no}`;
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
    groupDetails: f.groupDetailsHtml,
    packageServices: f.packageServicesHtml,
    salesContacts: f.salesContactsHtml,
    preNightDates: escapeHtml(f.preNightDates),
    postNightDates: escapeHtml(f.postNightDates),
    // Own line above the arrival date / below the departure date — only when the stay has extra Pre / Post nights.
    preNightLine: f.preNightDates ? `Pre-night: ${escapeHtml(f.preNightDates)}<br/>` : '',
    postNightLine: f.postNightDates ? `<br/>Post-night: ${escapeHtml(f.postNightDates)}` : '',
    // Own paragraph "QT No: <ref>" — dropped when the booking has no quotation.
    bookingNoSubject: f.bookingNumber && f.bookingNumber !== f.bookingFileName ? ` / ${escapeHtml(f.bookingNumber)}` : '',
    qtNoSubject: f.qtRefNo ? ` / QT No: ${escapeHtml(f.qtRefNo)}` : '',
    qtNoLine: f.qtRefNo ? `<p>QT No: ${escapeHtml(f.qtRefNo)}</p>\n` : '',
    senderSignature: f.senderSignatureHtml,
    flightSectors: escapeHtml(f.flightSectors),
    flightDates: escapeHtml(f.flightDates),
    pnr: escapeHtml(f.pnr),
    agentCompanyPan: escapeHtml(f.agentCompanyPan),
    flightPaxTable: f.flightPaxTableHtml,
    flightPaxDetailsTable: f.flightPaxDetailsTableHtml,
    transportDetails: f.transportDetailsHtml,
    vehicleNumbers: escapeHtml(f.vehicleNumbers),
    roadCaptains: escapeHtml(f.roadCaptains),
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

/**
 * Transport emails: the vehicle numbers (or road captains) selected on the itinerary table for this vendor's lines, each
 * listed once, comma-separated. "To be Advised" while none is selected; '' for other sections is handled by the caller.
 */
export function buildTransportVehicleText(lines: VendorEmailLine[], field: 'vehicleNumber' | 'roadCaptain'): string {
  const values = [...new Set(lines.flatMap((l) => (l.vehicles ?? []).map((v) => v[field].trim())).filter(Boolean))];
  return values.join(', ') || 'To be Advised';
}

/**
 * Transport emails (preliminary / amendment / final): one bulleted block per selected service line, in date order —
 *
 *   • Date of service: 15 Nov 2026
 *     <b>Service / item name</b>
 *     Day title (the text before the day's activities — never the activities themselves)
 *     Accommodation: <hotel name(s) of the itinerary table's Accommodation column on that date>
 *     Vehicle booked: …
 *     Vehicle number: …
 *     Road captain: …
 *     Pickup time: …
 *     Flight number: … / Departure time: … / Arrival time: …   (only when the itinerary has a flight on that date)
 *
 * followed by a blank line and the next bullet. A service with several vehicles repeats the three vehicle lines. The
 * same service on different dates gives one bullet per date. Anything not filled in yet on the itinerary table reads
 * "To be Advised". '' when no line carries a vehicle.
 */
export function buildTransportDetailsHtml(lines: VendorEmailLine[]): string {
  const tba = 'To be Advised';
  const sorted = [...lines].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.dayNumber - b.dayNumber);
  const blocks: string[] = [];
  for (const l of sorted) {
    const vehicles = l.vehicles ?? [];
    if (vehicles.length === 0) continue;
    const rows: string[] = [`<strong>&bull;&nbsp;Date of service: ${l.date ? escapeHtml(fmtDate(l.date)) : tba}</strong>`];
    if (l.service) rows.push(`<strong>${escapeHtml(l.service)}</strong>`);
    if (l.dayTitle) rows.push(escapeHtml(l.dayTitle));
    // The hotel(s) of the itinerary table's Accommodation column on this date; "—" when the day has none (same as the table).
    rows.push(`Accommodation: ${l.accommodation ? escapeHtml(l.accommodation) : '—'}`);
    vehicles.forEach((v) => {
      rows.push(
        `Vehicle booked: ${escapeHtml(v.vehicleBooked || tba)}`,
        `Vehicle number: ${escapeHtml(v.vehicleNumber || tba)}`,
        `Road captain: ${escapeHtml(v.roadCaptain || tba)}`,
      );
    });
    // The pick-up time of the line as the itinerary table shows it, then the flight(s) of the itinerary on the same date.
    rows.push(`Pickup time: ${escapeHtml(l.pickupTime || tba)}`);
    (l.flights ?? []).forEach((f) => {
      rows.push(
        `Flight number: ${escapeHtml(f.flightNumber || tba)}`,
        `Departure time: ${escapeHtml(f.departureTime || tba)}`,
        `Arrival time: ${escapeHtml(f.arrivalTime || tba)}`,
      );
    });
    blocks.push(`<p>${rows.join('<br/>')}</p>`);
  }
  return blocks.join('\n');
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

/** One continuous stay at a hotel: check-in / check-out and everything booked for it. */
interface StayVisit {
  checkIn: string | null;
  checkOut: string | null;
  rooms: Map<string, number>;
  /** Room CATEGORIES (the hotel's room inventory names) the rooms come from — not room types. */
  categories: Set<string>;
  meals: Set<string>;
}

/**
 * Splits a hotel's lines into visits (back-to-back nights = one visit; a later return = another) and works out the
 * text of the extra Pre / Post nights. The itinerary's own nights drive the visits; Pre / Post nights stay out of them.
 */
function groupStayVisits(lines: VendorEmailLine[]): {
  visits: StayVisit[];
  preLines: VendorEmailLine[];
  postLines: VendorEmailLine[];
  preText: string;
  postText: string;
} {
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

  const visits: StayVisit[] = [];
  for (const n of nights) {
    const last = visits[visits.length - 1];
    // Same visit when this night starts on / before the day the previous night(s) check out (or neither has a date).
    const continues =
      !!last &&
      (last.checkIn === null
        ? n.checkIn === null
        : n.checkIn !== null && last.checkOut !== null && n.checkIn <= last.checkOut);
    let v: StayVisit;
    if (continues) {
      v = last!;
      if (n.checkOut && (!v.checkOut || n.checkOut > v.checkOut)) v.checkOut = n.checkOut;
    } else {
      v = { checkIn: n.checkIn, checkOut: n.checkOut, rooms: new Map(), categories: new Set(), meals: new Set() };
      visits.push(v);
    }
    // Same room type on several nights of one visit is the same rooms, not extra rooms.
    for (const r of n.l.stay?.rooms ?? []) v.rooms.set(r.name, Math.max(v.rooms.get(r.name) ?? 0, r.count));
    if (n.l.stay?.category) v.categories.add(n.l.stay.category);
    for (const m of n.l.stay?.mealPlans ?? []) v.meals.add(m);
  }

  // Rooms / meal plan of the extra nights still belong to the hotel's request: add them to the first / last visit.
  const addExtras = (v: StayVisit | undefined, extra: VendorEmailLine[]) => {
    if (!v) return;
    for (const l of extra) {
      for (const r of l.stay?.rooms ?? []) v.rooms.set(r.name, Math.max(v.rooms.get(r.name) ?? 0, r.count));
      if (l.stay?.category) v.categories.add(l.stay.category);
      for (const m of l.stay?.mealPlans ?? []) v.meals.add(m);
    }
  };
  addExtras(visits[0], preLines);
  addExtras(visits[visits.length - 1], postLines);
  const preText = nightExtensionText(preLines, 'pre');
  const postText = nightExtensionText(postLines, 'post');
  return { visits, preLines, postLines, preText, postText };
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
  const { visits, preText, postText } = groupStayVisits(lines);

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
        ['Room Category', [...st.categories].join(' + ') || '—'],
        ['No. of Guests', ctx.guests || '—'],
        ['Meal Plan', [...st.meals].join(', ') || '—'],
      ];
      const heading = visits.length > 1 ? `<p><strong>${ordinal(i + 1)} Visit</strong></p>` : '';
      return heading + table(rows);
    })
    .join('\n');
}

// ── Stay: group preliminary body (Trip code / Rooms required / Visits / Extra nights) ──

/** The tour leader of a booking whose itinerary includes one (see BookingVendorEmailService#tourLeaderFor). */
export interface TourLeaderInfo {
  /** How many tour leaders travel with the group (at least 1). */
  count: number;
  /** The title of the guide selected for the trip, e.g. "CEO" / "Tour Leader". */
  title: string;
  /** Name of the guide who was selected; '' while none is chosen yet. */
  name: string;
  /** Phone number of that guide (Inventory → Guides); '' when unknown. Shown after the name on the Final email. */
  contact?: string;
  /** Rooms held for the tour leader(s) — "SGL" × 1 — they are on FOC. */
  rooms: { code: string; count: number }[];
}

/** One sales member of the booking's agent. */
export interface SalesContact {
  name: string;
  /** Phone number (the email when no phone is on file); '' when neither is known. */
  contact: string;
}

export interface StayGroupContext {
  /** Booking file name — the trip code. */
  bookingFileName: string;
  /** QT reference number (the booking's own number when there is no quotation). */
  bookingReference: string;
  /** Pax count of the group, tour leader not included. */
  paxCount: number;
  tourLeader: TourLeaderInfo | null;
  /** Room type name → pax names sleeping in that room type (the booking's rooming list). */
  membersByRoomType: Map<string, string[]>;
  /** Room type name → most pax sharing one such room (rooming list) — tells Single / Twin when the name does not. */
  occupancyByRoomType: Map<string, number>;
  /** Pax id → name, so the extra-night tables can name the pax who share each room of a night. */
  paxNameById?: Map<string, string>;
  /** 'final' adds CLIENT NAME, calls the reference "QT REF NO" and shows the tour leader's phone. Default 'preliminary'. */
  variant?: 'preliminary' | 'final';
}

/** 6 → "06". */
const pad2 = (n: number): string => String(Math.max(0, Math.floor(n) || 0)).padStart(2, '0');

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-01-09" → "09 Jan 2026" (built by hand — locale data spells September "Sept" in some runtimes). */
export function formatEmailDateDmy(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return '—';
  return `${m[3]} ${MONTHS_SHORT[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/**
 * Short room code used on the "ROOMS REQUIRED" line: TWN / DBL / SGL / TRPL. Read from the room type's name; when the
 * name says nothing, from how many guests share the room; otherwise the room type's own name in capitals.
 */
export function roomCodeOf(name: string, occupancy?: number | null): string {
  const n = name ?? '';
  if (/\b(twin|twn)\b/i.test(n)) return 'TWN';
  if (/\b(double|dbl)\b/i.test(n)) return 'DBL';
  if (/\b(single|sgl)\b/i.test(n)) return 'SGL';
  if (/\b(triple|trpl)\b/i.test(n)) return 'TRPL';
  if (occupancy === 1) return 'SGL';
  if (occupancy === 2) return 'TWN';
  if (occupancy === 3) return 'TRPL';
  return n.trim().toUpperCase();
}

const ROOM_CODE_ORDER = ['TWN', 'DBL', 'SGL', 'TRPL'];

/** Meal plan as the hotel's group sheet writes it: a bare plan code gets "BASIS" ("EP" → "EP BASIS"). */
function mealPlanText(plan: string): string {
  const p = plan.trim();
  return (/^(CP|MAP|AP|EP|BB|HB|FB|AI|RO)$/i.test(p) ? `${p} BASIS` : p).toUpperCase();
}

// Extra-night table: black grid, blue title row, bold column headings, centred cells.
const EXTRA_TABLE_STYLE = 'border-collapse:collapse;width:100%;margin:0 0 14px 0;border:2px solid #000000;';
const EXTRA_TITLE_STYLE =
  'padding:6px 8px;border:2px solid #000000;background:#3B7DDD;color:#1B2B4B;text-align:center;font-size:14px;font-weight:bold;text-transform:uppercase;';
const EXTRA_HEAD_STYLE = 'padding:6px 8px;border:2px solid #000000;background:none;color:#000000;text-align:center;font-size:14px;font-weight:bold;';
const EXTRA_CELL_STYLE =
  'padding:6px 8px;border:2px solid #000000;background:none;color:#000000;text-align:center;font-size:14px;font-weight:normal;vertical-align:middle;';

/** The extra-night table is recognised by its title cell — the editor drops classes / data attributes. */
const EXTRA_TABLE_MARKER = /<t[hd](?:\s[^>]*)?>\s*(?:<[^>]+>\s*)*EXTRA NIGHT BOOKINGS\b/i;

/**
 * One block of the extra-night table: the group members of ONE room, its room type and its dates. Only members that have a
 * name get a row — a room nobody (named) sleeps in has no block at all ('' is returned).
 */
function extraNightBlockHtml(members: string[], roomType: string, dateText: string): string {
  const names = members.map((m) => (m ?? '').trim()).filter(Boolean);
  if (names.length === 0) return '';
  const rowCount = names.length;
  const span = rowCount > 1 ? ` rowspan="${rowCount}"` : '';
  return Array.from({ length: rowCount }, (_, i) => {
    const member = `<td style="${EXTRA_CELL_STYLE}">${escapeHtml(names[i])}</td>`;
    const merged =
      i === 0
        ? `<td${span} style="${EXTRA_CELL_STYLE}">${roomType ? escapeHtml(roomType.toUpperCase()) : '—'}</td><td${span} style="${EXTRA_CELL_STYLE}">${escapeHtml(dateText)}</td>`
        : '';
    return `<tr>${member}${merged}</tr>`;
  }).join('');
}

/**
 * Blocks for nights that know who sleeps in which room: one block per room (pax of the same room share one room-type
 * cell and one date cell). The same room with the same pax on back-to-back nights is ONE block with the whole date
 * range; pax who stay on different dates, or in different rooms, get their own blocks.
 */
function extraNightRoomData(nightLines: VendorEmailLine[]) {
  interface Entry { date: string | null; roomNo: number; roomType: string; paxIds: string[] }
  const groups = new Map<string, Entry[]>();
  for (const l of nightLines) {
    for (const r of l.nightRooms ?? []) {
      const key = `${r.roomTypeName}|${r.paxIds.length ? [...r.paxIds].sort().join(',') : `empty-${r.roomNo}`}`;
      const list = groups.get(key) ?? [];
      list.push({ date: l.date, roomNo: r.roomNo, roomType: r.roomTypeName, paxIds: r.paxIds });
      groups.set(key, list);
    }
  }

  const blocks: { start: string; roomNo: number; roomType: string; paxIds: string[]; dateText: string }[] = [];
  for (const list of groups.values()) {
    const dates = [...new Set(list.map((e) => e.date).filter((d): d is string => !!d))].sort();
    const first = list[0];
    if (dates.length === 0) {
      blocks.push({ start: '9999-99-99', roomNo: first.roomNo, roomType: first.roomType, paxIds: first.paxIds, dateText: '—' });
      continue;
    }
    // Back-to-back nights are one run; a gap starts another.
    const runs: string[][] = [];
    for (const d of dates) {
      const run = runs[runs.length - 1];
      if (run && addDaysIso(run[run.length - 1], 1) === d) run.push(d);
      else runs.push([d]);
    }
    for (const run of runs) {
      const entry = list.find((e) => e.date === run[0]) ?? first;
      blocks.push({
        start: run[0],
        roomNo: entry.roomNo,
        roomType: entry.roomType,
        paxIds: entry.paxIds,
        dateText: `${run[0]} to ${addDaysIso(run[run.length - 1], 1)}`,
      });
    }
  }
  return blocks.sort((a, b) => a.start.localeCompare(b.start) || a.roomNo - b.roomNo);
}

function extraNightRoomBlocks(nightLines: VendorEmailLine[], ctx: StayGroupContext): string[] {
  return extraNightRoomData(nightLines)
    .map((b) =>
      extraNightBlockHtml(
        // A pax without a name (or an id that no longer exists) gets no row.
        b.paxIds.map((id) => ctx.paxNameById?.get(id)?.trim() ?? ''),
        b.roomType,
        b.dateText,
      ),
    )
    .filter(Boolean);
}

/**
 * "EXTRA NIGHT BOOKINGS - PRE NIGHT" (or POST NIGHT): the group members sleeping in each room (one row per named member —
 * rows without a name are left out), the room type and the dates ("2026-01-08 to 2026-01-09": first night's check-in to last night's check-out).
 * Nights that carry no room-by-room pax list (older bookings) keep the old layout: one block per room type listing the
 * booking's rooming list.
 */
function extraNightTableHtml(kind: 'pre' | 'post', nightLines: VendorEmailLine[], ctx: StayGroupContext): string {
  if (nightLines.length === 0) return '';
  // A night with its own room list is listed with the group members sleeping in its rooms. The "Finalize Booking" step
  // (`nightFinalized`) is switched off for now, so it no longer decides whether a night is listed — to bring it back, add
  // `&& l.nightFinalized === true` to this filter. Older nights without a room list keep the old layout below.
  const withRooms = nightLines.filter((l) => (l.nightRooms ?? []).length > 0);
  const legacyLines = nightLines.filter((l) => l.nightRooms == null);

  const blocks: string[] = withRooms.length ? extraNightRoomBlocks(withRooms, ctx) : [];

  if (legacyLines.length > 0) {
    const dates = [...new Set(legacyLines.map((l) => l.date).filter((d): d is string => !!d))].sort();
    const dateText = dates.length ? `${dates[0]} to ${addDaysIso(dates[dates.length - 1], 1)}` : '—';
    const roomTypes = [...new Set(legacyLines.flatMap((l) => (l.stay?.rooms ?? []).map((r) => r.name)))];
    for (const name of roomTypes.length ? roomTypes : ['']) {
      const block = extraNightBlockHtml(name ? ctx.membersByRoomType.get(name) ?? [] : [], name, dateText);
      if (block) blocks.push(block);
    }
  }

  // No group member with a name to list → no table.
  if (blocks.length === 0) return '';

  const title = `EXTRA NIGHT BOOKINGS - ${kind === 'pre' ? 'PRE' : 'POST'} NIGHT`;
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="${EXTRA_TABLE_STYLE}">` +
    `<thead><tr><th colspan="2" style="${EXTRA_TITLE_STYLE}">${title}</th><th style="${EXTRA_TITLE_STYLE}">HOTEL</th></tr>` +
    `<tr><th style="${EXTRA_HEAD_STYLE}">NAME OF GROUP MEMBER</th><th style="${EXTRA_HEAD_STYLE}">ROOM TYPE</th><th style="${EXTRA_HEAD_STYLE}">DATES</th></tr></thead>` +
    `<tbody>${blocks.join('')}</tbody></table>`
  );
}

/**
 * The "ROOMS REQUIRED" value of the stay email — "03 TWN + 01 SGL (CEO ON FOC)": rooms by short code (TWN / DBL / SGL / TRPL),
 * with the tour leader's room added (and "ON FOC") only when the stay email has a tour leader. '—' when there are no rooms.
 * Shared by the email body and the Service Order Voucher, so both always say the same thing.
 */
function stayRoomsRequiredText(
  roomsByName: Map<string, number>,
  occupancyByRoomType: Map<string, number>,
  tl: TourLeaderInfo | null,
): string {
  const countByCode = new Map<string, number>();
  for (const [name, count] of roomsByName) {
    const code = roomCodeOf(name, occupancyByRoomType.get(name));
    countByCode.set(code, (countByCode.get(code) ?? 0) + count);
  }
  const codes = [...countByCode.keys()].sort((a, b) => {
    const ia = ROOM_CODE_ORDER.indexOf(a);
    const ib = ROOM_CODE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  const roomParts = codes.map((c) => `${pad2(countByCode.get(c)!)} ${c}`);
  if (tl) for (const r of tl.rooms) roomParts.push(`${pad2(r.count)} ${r.code}`);
  const title = tl ? tl.title.trim().toUpperCase() || 'TOUR LEADER' : '';
  return roomParts.length ? `${roomParts.join(' + ')}${tl ? ` (${title} ON FOC)` : ''}` : '—';
}

/**
 * The "ROOMS REQUIRED" value of the stay EMAIL body (preliminary / amendment / final) — the rooms exactly as the booking
 * page's itinerary table shows them in Stay → "No. of Rooms" ("1 × Double Room + 1 × Single EP": count × room type name, in the
 * table's order), followed by the tour leader's room as before ("+ 01 SGL (CEO ON FOC)"; the tour leader logic is unchanged).
 * '—' when there are no rooms. (The Service Order Voucher keeps using `stayRoomsRequiredText`.)
 */
function stayRoomsRequiredEmailText(roomsByName: Map<string, number>, tl: TourLeaderInfo | null): string {
  const roomParts = [...roomsByName.entries()].filter(([name]) => name.trim()).map(([name, count]) => `${count} × ${name.trim()}`);
  if (tl) for (const r of tl.rooms) roomParts.push(`${pad2(r.count)} ${r.code}`);
  const title = tl ? tl.title.trim().toUpperCase() || 'TOUR LEADER' : '';
  return roomParts.length ? `${roomParts.join(' + ')}${tl ? ` (${title} ON FOC)` : ''}` : '—';
}

/**
 * The rooms of a hotel stay as the itinerary table's "No. of Rooms" shows them, night by night. Different nights are NEVER
 * added into one list (a room type that only one night has would otherwise sit on top of the other nights' rooms):
 *   - every night holds the same rooms → ONE entry (dates empty);
 *   - nights differ → one entry per different room list, with the date(s) it applies to.
 * Pre / Post nights are left out (they have their own extra-night tables). Empty when no night of the itinerary has rooms.
 */
function stayRoomLists(lines: VendorEmailLine[]): { dates: string[]; rooms: Map<string, number> }[] {
  const ownLines = lines.filter((l) => !l.nightKind);
  const byDate = new Map<string, Map<string, number>>();
  for (const l of ownLines.length > 0 ? ownLines : lines) {
    const date = l.date ?? '';
    for (const r of l.stay?.rooms ?? []) {
      const rooms = byDate.get(date) ?? new Map<string, number>();
      rooms.set(r.name, Math.max(rooms.get(r.name) ?? 0, r.count));
      byDate.set(date, rooms);
    }
  }
  const lists = new Map<string, { dates: string[]; rooms: Map<string, number> }>();
  for (const [date, rooms] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const key = JSON.stringify([...rooms.entries()].sort(([a], [b]) => a.localeCompare(b)));
    const list = lists.get(key) ?? { dates: [], rooms };
    list.dates.push(date);
    lists.set(key, list);
  }
  const out = [...lists.values()];
  return out.length === 1 ? [{ dates: [], rooms: out[0].rooms }] : out;
}

/** "03 Jan 2027, 04 Jan 2027: " in front of a room list that holds for some nights only; '' when it holds for all. */
const roomDatesPrefix = (dates: string[]): string =>
  dates.length ? `${dates.map((d) => formatEmailDateDmy(d || null)).join(', ')}: ` : '';

/**
 * The middle of the stay preliminary email, from "TRIP CODE" down to the extra-night tables:
 *
 *   TRIP CODE: <file name>
 *   NO OF PAX: 06 + 01 (CEO)                       "+ 01 (title)" only when the itinerary has a tour leader
 *   ROOMS REQUIRED: 1 × Double Room + 1 × Single EP + 01 SGL (CEO ON FOC)   rooms as in the itinerary table's "No. of Rooms"; the tour leader's room is added only with a tour leader
 *   MEAL PLAN: EP BASIS
 *   ROOM CATEGORY: <the hotel's room category (room inventory) the rooms were picked from — not the room types>
 *   BOOKING REF NO: <QT number>
 *   NAME OF CEO: To be Advised                     only with a tour leader — the selected guide, else "To be Advised"
 *
 * The Final email (variant 'final') calls the reference "QT REF NO", adds "CLIENT NAME: Attached Rooming List" after it, and puts
 * the tour leader's phone after the name.
 *
 *   Date of 1st Visit:  Arrival Date / Departure Date   (the "Date of … Visit" heading only when the hotel is visited more than once)
 *
 * A hotel with NO room selected on the itinerary leaves out ROOMS REQUIRED and ROOM CATEGORY, and each visit shows
 * "Date of Service" and "Time of Service: TBA" instead of the Arrival / Departure dates.
 *   EXTRA NIGHT BOOKINGS - PRE NIGHT / POST NIGHT tables (only when the booking has extra nights)
 */
export function buildStayGroupDetailsHtml(lines: VendorEmailLine[], ctx: StayGroupContext): string {
  const { visits, preLines, postLines } = groupStayVisits(lines);
  const e = escapeHtml;

  // Whole-trip room list: the most rooms of a type any visit needs (the same room type on two visits is the same rooms).
  const roomsByName = new Map<string, number>();
  const meals: string[] = [];
  // Room CATEGORIES (the hotel's room inventory the rooms were picked from) — the room types sit inside them.
  const categories: string[] = [];
  for (const v of visits) {
    for (const [name, count] of v.rooms) roomsByName.set(name, Math.max(roomsByName.get(name) ?? 0, count));
    for (const m of v.meals) if (!meals.includes(m)) meals.push(m);
    for (const c of v.categories) if (!categories.includes(c)) categories.push(c);
  }
  // No room selected on this hotel (on any visit, pre / post nights included): no room lines, and the dates read
  // "Date of Service" / "Time of Service" instead of Arrival / Departure.
  const hasRooms = roomsByName.size > 0;

  const tl = ctx.tourLeader;
  const title = tl ? tl.title.trim().toUpperCase() || 'TOUR LEADER' : '';
  // Final email only: the selected tour leader's phone follows the name ("Tirtha Bahadur Thapa Maski +977 980-1039001").
  const isFinal = ctx.variant === 'final';
  const leaderContact = isFinal && tl?.name.trim() ? tl.contact?.trim() ?? '' : '';
  // ROOMS REQUIRED follows the itinerary table night by night (see stayRoomLists); only a stay whose rooms sit on
  // Pre / Post nights alone falls back to the whole-trip list.
  const roomLists = stayRoomLists(lines);
  const roomTexts = (roomLists.length ? roomLists : [{ dates: [], rooms: roomsByName }]).map(
    (l) => `${roomDatesPrefix(l.dates)}${stayRoomsRequiredEmailText(l.rooms, tl)}`,
  );
  const paxText = `${pad2(ctx.paxCount)}${tl ? ` + ${pad2(tl.count)} (${title})` : ''}`;

  const details = [
    `<strong>TRIP CODE: ${e(ctx.bookingFileName || '—')}</strong>`,
    `NO OF PAX: ${e(paxText)}`,
    // A hotel with no room selected on the itinerary has no room details to show.
    // One room list sits on the label's line; nights with different rooms are listed one per line under it.
    ...(hasRooms ? [roomTexts.length === 1 ? `ROOMS REQUIRED: ${e(roomTexts[0])}` : ['ROOMS REQUIRED:', ...roomTexts.map(e)].join('<br/>')] : []),
    `MEAL PLAN: ${e(meals.map(mealPlanText).join(', ') || '—')}`,
    ...(hasRooms ? [`ROOM CATEGORY: ${e(categories.join(' + ') || '—')}`] : []),
    `${isFinal ? 'QT REF NO' : 'BOOKING REF NO'}: ${e(ctx.bookingReference || '—')}`,
    ...(isFinal ? ['CLIENT NAME: Attached Rooming List'] : []),
    ...(tl ? [`NAME OF ${e(title)}: ${e(tl.name.trim() || 'To be Advised')}${leaderContact ? ` ${e(leaderContact)}` : ''}`] : []),
  ].join('<br/>');

  const visitBlocks = visits.map((v, i) => {
    const heading = visits.length > 1 ? `<strong>Date of ${ordinal(i + 1)} Visit:</strong><br/>` : '';
    // Time of service is not known yet — "TBA" for now.
    if (!hasRooms) return `<p>${heading}Date of Service: ${e(formatEmailDateDmy(v.checkIn))}<br/>Time of Service: TBA</p>`;
    return `<p>${heading}Arrival Date: ${e(formatEmailDateDmy(v.checkIn))}<br/>Departure Date: ${e(formatEmailDateDmy(v.checkOut))}</p>`;
  });

  return [`<p>${details}</p>`, ...visitBlocks, extraNightTableHtml('pre', preLines, ctx), extraNightTableHtml('post', postLines, ctx)]
    .filter(Boolean)
    .join('\n');
}

/**
 * "Services:" block of the stay preliminary email — the hotel package(s) selected on the stay, day by day:
 *
 *   Services:
 *   Heritage Escape (2N/3D)
 *   Day 1: Airport pickup, Welcome drink, Check-in
 *   Day 2: Valley walk, Cultural show
 *
 * Each day is one line: the day's title (when it has one) followed by its content (the activities inside that day), comma-separated.
 * '' when the stay has no package (the placeholder then leaves nothing behind). The same package picked on several nights is listed once.
 */
export function buildStayPackageServicesHtml(lines: VendorEmailLine[]): string {
  const seen = new Set<string>();
  const packages: VendorPackageService[] = [];
  for (const l of lines) {
    for (const p of l.packageServices ?? []) {
      if (seen.has(p.packageId)) continue;
      seen.add(p.packageId);
      packages.push(p);
    }
  }
  if (packages.length === 0) return '';
  const blocks = packages.map((p) => {
    const head = `<strong>${escapeHtml(p.duration ? `${p.name} (${p.duration})` : p.name)}</strong>`;
    const roomText = p.room ? [p.room.roomName, p.room.roomType].filter(Boolean).join(' · ') : '';
    const roomLine = roomText ? [`Room included: ${escapeHtml(roomText)}`] : [];
    const days = p.days.map((d) => {
      const content = [d.title, ...(d.activities ?? [])].map((s) => String(s ?? '').trim()).filter(Boolean).join(', ');
      return `Day ${d.dayIndex}${content ? `: ${escapeHtml(content)}` : ''}`;
    });
    return [head, ...roomLine, ...days].join('<br/>');
  });
  return `<p><strong>Services:</strong><br/>${blocks.join('<br/><br/>')}</p>`;
}

/**
 * Plain-text twin of buildStayPackageServicesHtml — the same "Services:" block (package name, then one line per day), used as
 * the Remarks of the Service Order Voucher. '' when the stay has no package.
 */
export function buildStayPackageServicesText(lines: VendorEmailLine[]): string {
  const seen = new Set<string>();
  const packages: VendorPackageService[] = [];
  for (const l of lines) {
    for (const p of l.packageServices ?? []) {
      if (seen.has(p.packageId)) continue;
      seen.add(p.packageId);
      packages.push(p);
    }
  }
  if (packages.length === 0) return '';
  const blocks = packages.map((p) => {
    const head = p.duration ? `${p.name} (${p.duration})` : p.name;
    const roomText = p.room ? [p.room.roomName, p.room.roomType].filter(Boolean).join(' · ') : '';
    const roomLine = roomText ? [`Room included: ${roomText}`] : [];
    const days = p.days.map((d) => {
      const content = [d.title, ...(d.activities ?? [])].map((s) => String(s ?? '').trim()).filter(Boolean).join(', ');
      return `Day ${d.dayIndex}${content ? `: ${content}` : ''}`;
    });
    return [head, ...roomLine, ...days].join('\n');
  });
  return `Services:\n${blocks.join('\n\n')}`;
}

/** What the Service Order Voucher (final hotel email) is pre-filled with. Every value is plain text the sender can still edit. */
export interface NightVoucherRow {
  name: string;
  checkIn: string;
  checkOut: string;
  nights: string;
  roomType: string;
}

export interface StayServiceVoucherPrefill {
  /** Stay only: the guests of the Pre / Post night vouchers. */
  preNightRows?: NightVoucherRow[];
  postNightRows?: NightVoucherRow[];
  /** Set only on the Activity Supplier voucher. */
  variant?: 'service';
  serviceRequired?: string;
  dateOfService?: string;
  /** Our Reference Number — the QT reference (the booking's own number when there is no quotation). */
  referenceNumber: string;
  /** Trip Code / Group Name — the booking's file name, the same trip code the email shows. */
  tripCode: string;
  /** Name of the Service Provider — the booking's agent. */
  serviceProvider: string;
  /** Name of the TL — empty when the booking has no tour leader / none is chosen yet. */
  tourLeader: string;
  /** Total Number of Pax — the booking's pax. */
  totalPax: string;
  /** Room Required — the email's "ROOMS REQUIRED" value, e.g. "03 TWN + 01 SGL (CEO ON FOC)". '' when the hotel has no rooms. */
  roomRequired: string;
  /** Room Type — the email's "ROOM CATEGORY" value (the hotel's room inventory the rooms come from). */
  roomType: string;
  /** Room Plan — the room type(s) selected on this hotel (what Room Type used to show). */
  roomPlan: string;
  /** Visits of this hotel (dd Mon yyyy, '' when unknown), in date order — the voucher has room for two. */
  visits: { checkIn: string; checkOut: string }[];
  /** Remarks — the hotel package(s), exactly like the email's "Services:" block ('' when none). */
  remarks: string;
  /** The booking agent's invoicing company — used to pre-select which company's voucher design is used. */
  agentCompany: string;
}

export function buildStayServiceVoucherPrefill(
  lines: VendorEmailLine[],
  ctx: {
    bookingReference: string;
    tripCode: string;
    serviceProvider: string;
    tourLeaderName: string;
    paxCount: number;
    agentCompany: string;
    /** The tour leader the stay email names (adds the leader's room to "Room Required"). */
    tourLeader?: TourLeaderInfo | null;
    /** Room type name → most pax sharing one such room — lets "Room Required" tell Single / Twin like the email does. */
    occupancyByRoomType?: Map<string, number>;
  },
): StayServiceVoucherPrefill {
  const { visits } = groupStayVisits(lines);
  // Whole-trip room list: the most rooms of a type any visit needs (the same room type on two visits is the same rooms).
  const roomsByName = new Map<string, number>();
  const categories: string[] = [];
  for (const v of visits) {
    for (const [name, count] of v.rooms) roomsByName.set(name, Math.max(roomsByName.get(name) ?? 0, count));
    for (const c of v.categories) if (!categories.includes(c)) categories.push(c);
  }
  const hasRooms = roomsByName.size > 0;
  // Same night-by-night rule as the email body, so "Room Required" never adds different nights together either.
  const roomLists = stayRoomLists(lines);
  const roomRequired = (roomLists.length ? roomLists : [{ dates: [], rooms: roomsByName }])
    .map((l) => `${roomDatesPrefix(l.dates)}${stayRoomsRequiredText(l.rooms, ctx.occupancyByRoomType ?? new Map(), ctx.tourLeader ?? null)}`)
    .join('; ');
  const dmy = (iso: string | null): string => (iso ? formatEmailDateDmy(iso).replace('—', '') : '');
  return {
    referenceNumber: ctx.bookingReference || '',
    tripCode: ctx.tripCode || '',
    serviceProvider: ctx.serviceProvider || '',
    tourLeader: ctx.tourLeaderName || '',
    totalPax: ctx.paxCount > 0 ? String(ctx.paxCount) : '',
    roomRequired: hasRooms ? roomRequired : '',
    roomType: hasRooms ? categories.join(' + ') : '',
    roomPlan: [...roomsByName.keys()].join(', '),
    // A hotel with no room selected has no check-out: its visit is just the service date.
    visits: visits.map((v) => ({ checkIn: dmy(v.checkIn), checkOut: hasRooms ? dmy(v.checkOut) : '' })),
    remarks: buildStayPackageServicesText(lines),
    agentCompany: ctx.agentCompany || '',
  };
}

/** The sales members of the booking's agent — bold, "Name: phone", one per line. '' when the agent has none. */
export function buildSalesContactsHtml(contacts: SalesContact[]): string {
  const rows = contacts.filter((c) => c.name?.trim()).map((c) => escapeHtml(c.contact?.trim() ? `${c.name.trim()}: ${c.contact.trim()}` : c.name.trim()));
  return rows.length ? `<p><strong>${rows.join('<br/>')}</strong></p>` : '';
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
 * A table pasted from another e-mail (or from the Memo tab) carries its own look: borders / cellpadding / bgcolor on
 * the <table> tag, or inline styles on its cells. Such a table is sent exactly as it was written. Only "bare"
 * tables — inserted with the editor's toolbar, so with no look of their own — get the grid styling below.
 */
const hasOwnLook = (tableBlock: string): boolean => {
  const open = tableBlock.match(/^<table\b[^>]*>/i)?.[0] ?? '';
  if (/\s(?:border|cellpadding|bgcolor)\s*=/i.test(open)) return true;
  return /<(?:td|th)\b[^>]*\sstyle\s*=/i.test(tableBlock);
};

/**
 * The compose dialog's rich-text editor drops inline styles from tables made with its toolbar, so such a table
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

  /** Stay "Extra night bookings" table: black grid, blue title row, bold headings row, centred cells. */
  const styleExtraNight = (block: string): string => {
    let row = -1;
    return block
      .replace(/<table((?:\s[^>]*)?)>/i, add('table', EXTRA_TABLE_STYLE))
      .replace(/<tr(?:\s[^>]*)?>[\s\S]*?<\/tr>/gi, (tr) => {
        row += 1;
        const style = row === 0 ? EXTRA_TITLE_STYLE : row === 1 ? EXTRA_HEAD_STYLE : EXTRA_CELL_STYLE;
        return tr.replace(/<(th|td)((?:\s[^>]*)?)>/gi, (m: string, tag: string, attrs: string) =>
          /\sstyle\s*=/i.test(attrs) ? m : `<${tag}${attrs} style="${style}">`,
        );
      });
  };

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
        EXTRA_TABLE_MARKER.test(block)
          ? styleExtraNight(block)
          : DETAILS_TABLE_MARKER.test(block)
            ? styleDetails(block)
            : FLIGHT_TABLE_MARKER.test(block)
              ? styleFlight(block)
              : hasOwnLook(block)
                ? block
                : styleGeneric(block),
      )
  );
}
/** Activity Supplier voucher: "Service Required" is each selected service's description from the vendor's rate list. */
export function buildActivityServiceVoucherPrefill(
  lines: VendorEmailLine[],
  rates: Array<{ name?: string | null; description?: string | null }>,
  ctx: { bookingReference: string; tripCode: string; serviceProvider: string; tourLeaderName: string; paxCount: number; agentCompany: string },
): StayServiceVoucherPrefill {
  const key = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
  const plain = (v: string) =>
    v.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n\s*\n+/g, '\n').trim();
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
  const names = unique(lines.map((l) => l.service));
  const required = names.map((name) => {
    const body = plain(rates.find((r) => key(r.name) === key(name) && r.description?.trim())?.description ?? '');
    if (!body) return name;
    return names.length > 1 ? `${name}: ${body}` : body;
  });
  return {
    variant: 'service',
    serviceRequired: required.join('\n'),
    dateOfService: unique(lines.map((l) => (l.date ? formatEmailDateDmy(l.date).replace('—', '') : ''))).join(', '),
    referenceNumber: ctx.bookingReference,
    tripCode: ctx.tripCode,
    serviceProvider: ctx.serviceProvider,
    tourLeader: ctx.tourLeaderName,
    totalPax: ctx.paxCount > 0 ? String(ctx.paxCount) : '',
    roomRequired: '',
    roomType: '',
    roomPlan: '',
    visits: [],
    remarks: unique(lines.map((l) => (l.notes ?? '').trim())).join('\n'),
    agentCompany: ctx.agentCompany,
  };
}

/**
 * One row per ROOM of the extra Pre / Post nights — same source and grouping as the email's night tables. Guests who share
 * a room are ONE row: their names go in `name`, one per line (separated by "\n"); check-in, check-out, nights and room
 * type are single values for the whole room.
 */
export function buildNightVoucherRows(
  lines: VendorEmailLine[],
  kind: 'pre' | 'post',
  ctx: { membersByRoomType: Map<string, string[]>; paxNameById: Map<string, string> },
): NightVoucherRow[] {
  const nightLines = lines.filter((l) => l.nightKind === kind);
  const dmy = (iso: string) => formatEmailDateDmy(iso).replace('—', '');
  const row = (name: string, start: string | null, end: string | null, roomType: string): NightVoucherRow => ({
    name,
    checkIn: start ? dmy(start) : '',
    checkOut: end ? dmy(end) : '',
    nights: start && end ? String(Math.round((Date.parse(end) - Date.parse(start)) / 86400000)) : '',
    roomType: roomType.toUpperCase(),
  });
  const rows = extraNightRoomData(nightLines.filter((l) => (l.nightRooms ?? []).length > 0)).flatMap((b) => {
    const [start, end] = b.dateText.includes(' to ') ? b.dateText.split(' to ') : [null, null];
    const names = b.paxIds.map((id) => ctx.paxNameById.get(id)?.trim() ?? '').filter(Boolean);
    // A room nobody (named) sleeps in has no row.
    return names.length ? [row(names.join('\n'), start, end, b.roomType)] : [];
  });
  // Older nights without a room list: the rooming list's guests, first check-in to last check-out.
  const legacy = nightLines.filter((l) => l.nightRooms == null);
  const dates = [...new Set(legacy.map((l) => l.date).filter((d): d is string => !!d))].sort();
  for (const type of new Set(legacy.flatMap((l) => (l.stay?.rooms ?? []).map((r) => r.name)))) {
    for (const name of ctx.membersByRoomType.get(type) ?? []) {
      if (name.trim()) rows.push(row(name.trim(), dates[0] ?? null, dates.length ? addDaysIso(dates[dates.length - 1], 1) : null, type));
    }
  }
  return rows;
}