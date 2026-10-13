import type { Booking } from './entities/booking.entity';
import { escapeHtml, formatEmailDate } from './booking-vendor-email.templates';
import type { GuideAssignment } from './utils/guide-email-lines.util';

/**
 * Built-in email to ONE guide / staff member. It carries only what that guide needs:
 *   • the booking file name, the pax count and the dates the guide is needed,
 *   • the guide's OWN days (date · role · program of the day, with activities and activity suppliers),
 *   • the pax list (name · nationality · dietary needs).
 * The rest of the itinerary is never included.
 */

const TH = 'padding:8px 10px;border:1px solid #CBD5E1;background:#F1F5F9;text-align:left;font-size:12px;color:#334155;';
const TD = 'padding:8px 10px;border:1px solid #E2E8F0;font-size:13px;vertical-align:top;color:#1E293B;';
const TABLE = 'border-collapse:collapse;width:100%;margin:12px 0;';

export interface GuideEmailSender {
  name: string;
  email: string;
  companyName: string;
}

const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))];

export function buildGuideEmailSubject(booking: Booking): string {
  const fileName = booking.bookingFileName?.trim() || booking.bookingNumber;
  return `Guide assignment - (${fileName})`;
}

export function buildGuideEmailBody(booking: Booking, a: GuideAssignment, sender: GuideEmailSender): string {
  const fileName = booking.bookingFileName?.trim() || booking.bookingNumber;
  const days = [...a.days].sort((x, y) => x.dayNumber - y.dayNumber);
  const dates = days.map((d) => d.date).filter((d): d is string => !!d).sort();
  const dateText =
    dates.length === 0
      ? ''
      : dates[0] === dates[dates.length - 1]
        ? formatEmailDate(dates[0])
        : `${formatEmailDate(dates[0])} – ${formatEmailDate(dates[dates.length - 1])}`;
  const roles = uniq(days.map((d) => d.roleName));
  const pax = booking.paxDetails ?? [];
  const paxCount = booking.paxSize ?? (pax.length || 0);

  const dayRows = days
    .map((d) => {
      const program = [
        `<strong>${escapeHtml(d.program)}</strong>`,
        ...(d.activities.length ? [`Activities: ${d.activities.map(escapeHtml).join('; ')}`] : []),
        ...(d.suppliers.length ? [`Activity suppliers: ${d.suppliers.map(escapeHtml).join('; ')}`] : []),
      ].join('<br/>');
      return `<tr>
  <td style="${TD}white-space:nowrap;">${escapeHtml(d.date ? formatEmailDate(d.date) : `Day ${d.dayNumber}`)}</td>
  <td style="${TD}">${escapeHtml(d.roleName || '—')}</td>
  <td style="${TD}">${program}</td>
</tr>`;
    })
    .join('\n');

  const dayTable = `<table role="presentation" cellpadding="0" cellspacing="0" style="${TABLE}">
  <thead><tr>
    <th style="${TH}">Date</th>
    <th style="${TH}">Role</th>
    <th style="${TH}">Program of the day</th>
  </tr></thead>
  <tbody>
${dayRows}
  </tbody>
</table>`;

  const paxRows = pax.length
    ? pax
        .map(
          (p, i) => `<tr>
  <td style="${TD}">${escapeHtml(p.label || String(i + 1))}</td>
  <td style="${TD}">${escapeHtml(p.paxName || '—')}</td>
  <td style="${TD}">${escapeHtml(p.nationality || '—')}</td>
  <td style="${TD}">${escapeHtml(p.dietaryRestriction || '—')}</td>
</tr>`,
        )
        .join('\n')
    : '';
  const paxTable = pax.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="${TABLE}">
  <thead><tr>
    <th style="${TH}">#</th>
    <th style="${TH}">Pax name</th>
    <th style="${TH}">Nationality</th>
    <th style="${TH}">Dietary needs</th>
  </tr></thead>
  <tbody>
${paxRows}
  </tbody>
</table>`
    : `<p>Guest: ${escapeHtml(booking.customerName?.trim() || 'Guest')}</p>`;

  return `<p>Dear ${escapeHtml(a.staff.guideName)},</p>
<p>Greetings from ${escapeHtml(sender.companyName)}.</p>
<p>We would like to confirm your services${roles.length ? ` as <strong>${roles.map(escapeHtml).join(', ')}</strong>` : ''} for our clients as per the details below:</p>
<p>
  File Name - ${escapeHtml(fileName)}<br/>
  Number of Pax - ${escapeHtml(String(paxCount))}${dateText ? `<br/>\n  Service Required Date - ${escapeHtml(dateText)}` : ''}
</p>
<p><strong>Your program</strong></p>
${dayTable}
<p><strong>Pax details</strong></p>
${paxTable}
<p>Kindly confirm your availability for the above by reply at your earliest convenience.</p>
<p>With Best Regards,<br/>${escapeHtml(sender.name)}<br/>${escapeHtml(sender.email)}<br/>${escapeHtml(sender.companyName)}</p>`;
}