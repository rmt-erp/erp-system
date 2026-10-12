import { escapeHtml, formatEmailDate } from './booking-vendor-email.templates';

/**
 * The email Ticketing sends to an airline for STOL and INTERNATIONAL sectors.
 *
 * Deliberately the same shape as Reservation's "Final booking" email (plain letter, File Name / Pax Name
 * block, bordered table, "Invoicing Details" footer, same sign-off) — so airlines see one consistent voice
 * from the company — with three additions per sector: PNR, the ACTUAL ticketed fare and the ticketing time limit.
 */

export interface TicketingEmailLine {
  dayNumber: number;
  travelDate: string | null;
  sectorName: string | null;
  flightNumber: string | null;
  sectorClass: 'stol' | 'international' | 'other';
  pnr: string | null;
  actualFare: number | null;
  fareCurrency: string;
  /** ISO date-time or null. */
  ticketingTimeLimit: string | null;
}

export interface TicketingEmailFields {
  airlineName: string;
  contactPerson: string;
  bookingNumber: string;
  bookingFileName: string;
  qtRefNo: string;
  fileRef: string;
  paxNames: string;
  senderName: string;
  senderEmail: string;
  companyName: string;
  lines: TicketingEmailLine[];
}

export const TICKETING_EMAIL_TEMPLATE_NAME = 'Airline ticketing (standard)';

const money = (n: number | null, cur: string) =>
  n == null ? '—' : `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "12 Oct 2026, 14:30" in Nepal time — the airline's clock, and the one the reminder uses. */
export function formatTimeLimit(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '—';
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kathmandu' });
  return `${date}, ${time} NPT`;
}

/** Same table look as the Reservation services table. */
export function buildTicketingTableHtml(lines: TicketingEmailLine[]): string {
  const th = 'padding:8px 10px;border:1px solid #CBD5E1;background:#F1F5F9;text-align:left;font-size:12px;color:#334155;';
  const td = 'padding:8px 10px;border:1px solid #E2E8F0;font-size:13px;vertical-align:top;color:#1E293B;';

  const rows = lines
    .map(
      (l) => `<tr>
  <td style="${td}white-space:nowrap;">${escapeHtml(formatEmailDate(l.travelDate))}</td>
  <td style="${td}"><strong>${escapeHtml(l.sectorName ?? '—')}</strong>${l.flightNumber ? `<br/><span style="color:#64748B;font-size:11px;">Flight ${escapeHtml(l.flightNumber)}</span>` : ''}</td>
  <td style="${td}"><strong>${escapeHtml(l.pnr ?? '—')}</strong></td>
  <td style="${td}white-space:nowrap;text-align:right;">${escapeHtml(money(l.actualFare, l.fareCurrency))}</td>
  <td style="${td}white-space:nowrap;">${escapeHtml(formatTimeLimit(l.ticketingTimeLimit))}</td>
</tr>`,
    )
    .join('\n');

  // One total per currency — never add two currencies together.
  const totals = new Map<string, number>();
  for (const l of lines) if (l.actualFare != null) totals.set(l.fareCurrency, (totals.get(l.fareCurrency) ?? 0) + l.actualFare);
  const totalRow =
    lines.length > 1 && totals.size > 0
      ? `<tr>
  <td style="${td}background:#F8FAFC;text-align:right;" colspan="3"><strong>Total fare</strong></td>
  <td style="${td}background:#F8FAFC;text-align:right;white-space:nowrap;"><strong>${[...totals.entries()].map(([c, v]) => escapeHtml(money(v, c))).join('<br/>')}</strong></td>
  <td style="${td}background:#F8FAFC;"></td>
</tr>`
      : '';

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:12px 0;">
  <thead><tr>
    <th style="${th}">Date</th>
    <th style="${th}">Sector</th>
    <th style="${th}">PNR</th>
    <th style="${th}text-align:right;">Fare</th>
    <th style="${th}">Ticketing time limit</th>
  </tr></thead>
  <tbody>
${rows}
${totalRow}
  </tbody>
</table>`;
}

export function buildTicketingSubject(f: TicketingEmailFields): string {
  const pnrs = [...new Set(f.lines.map((l) => l.pnr).filter((p): p is string => !!p))];
  return `Ticketing - (${f.fileRef})${pnrs.length ? ` - PNR ${pnrs.join(', ')}` : ''}`;
}

export function buildTicketingBodyHtml(f: TicketingEmailFields): string {
  const classes = [...new Set(f.lines.map((l) => l.sectorClass))];
  const kind =
    classes.length === 1 && classes[0] === 'stol'
      ? 'STOL sector'
      : classes.length === 1 && classes[0] === 'international'
        ? 'international sector'
        : 'sector';
  const plural = f.lines.length > 1 ? `${kind}s` : kind;

  return `<p>Dear Sir/ Madam</p>
<p>Please herewith find the ticketing details of our clients for the ${escapeHtml(plural)} as per our previous conversation.</p>
<p>
  File Name - ${escapeHtml(f.bookingFileName)}<br/>
  Pax Name - ${escapeHtml(f.paxNames)}
</p>
${buildTicketingTableHtml(f.lines)}
<p>Kindly ensure the tickets are issued within the ticketing time limit shown above, and send us the e-ticket(s) and your invoice once issued.</p>
<p>
  Invoicing Details:<br/>
  Please address your invoice to:<br/>
  Royal Mountain Travel / RM Tours &amp; Trek
</p>
<p>With Best Regards,<br/>${escapeHtml(f.senderName)}<br/>${escapeHtml(f.senderEmail)}<br/>${escapeHtml(f.companyName)}</p>`;
}