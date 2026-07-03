import { Injectable } from '@nestjs/common';
import { Booking } from '../entities/booking.entity';
import { BookingPdfImage } from '../entities/booking-pdf-image.entity';

const CATEGORY_LABEL: Record<string, string> = {
  hotel: 'Accommodation',
  transport: 'Transport',
  airline: 'Flight',
  guide: 'Guide',
  permit: 'Permit',
  activity: 'Activity',
  custom: 'Other',
};

// ── Small helpers ─────────────────────────────────────────────────────────────

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtMoney(n: number, currency: string): string {
  return `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Lightweight formatter for the office-editable narrative fields (pdfIntro / pdfOutro).
 * Lets the office reproduce the same structure the Word template uses —
 * bold section headings, an underlined section title, "•" bullet lists, and
 * highlighted phrases — without hardcoding any company-specific copy here.
 *
 * Syntax (typed straight into the intro/outro textarea):
 *   ## Underlined Heading            -> underlined section title (e.g. "ITINERARY")
 *   **Bold Heading**  (whole line)   -> bold section heading (e.g. "Trip Summary")
 *   - bullet text                    -> bullet list item (rendered with a ● marker)
 *   ==highlighted phrase==           -> yellow-highlighted inline span
 *   **bold**, *italic*               -> inline bold / italic
 *   blank line                       -> paragraph break
 */
function renderRichText(raw: string | null | undefined): string {
  if (!raw) return '';
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let bulletBuf: string[] = [];

  const flushBullets = () => {
    if (!bulletBuf.length) return;
    out.push(`<ul class="bullets">${bulletBuf.map((li) => `<li>${li}</li>`).join('')}</ul>`);
    bulletBuf = [];
  };

  const inline = (text: string) => {
    let t = escapeHtml(text);
    t = t.replace(/==(.+?)==/g, '<span class="hl">$1</span>');
    t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/\*(.+?)\*/g, '<em>$1</em>');
    return t;
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) { flushBullets(); continue; }

    if (trimmed.startsWith('## ')) {
      flushBullets();
      out.push(`<h2 class="section-title-underline">${inline(trimmed.slice(3).trim())}</h2>`);
      continue;
    }

    if (/^\*\*(.+)\*\*$/.test(trimmed)) {
      flushBullets();
      out.push(`<h3 class="section-title">${inline(trimmed.slice(2, -2).trim())}</h3>`);
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('● ')) {
      bulletBuf.push(inline(trimmed.slice(2).trim()));
      continue;
    }

    flushBullets();
    out.push(`<p>${inline(trimmed)}</p>`);
  }
  flushBullets();
  return out.join('');
}

/**
 * Derives the "NO OF NIGHT / DESTINATION / ACCOMMODATION" summary table straight
 * from the itinerary snapshot — consecutive days sharing the same hotel/homestay
 * selection are grouped into a single row, exactly like the source template.
 */
function deriveNightsTable(days: any[]): Array<{ nights: number; destination: string; accommodation: string }> {
  const rows: Array<{ nights: number; destination: string; accommodation: string }> = [];
  let lastAccommodation: string | null = null;

  for (const day of [...days].sort((a, b) => a.dayNumber - b.dayNumber)) {
    const accommodation: string | null = day.hotelSelections?.[0]?.vendorName ?? lastAccommodation;
    if (!accommodation) continue;
    lastAccommodation = accommodation;
    const destination = (day.title ?? `Day ${day.dayNumber}`).trim();

    const prev = rows[rows.length - 1];
    if (prev && prev.accommodation === accommodation) {
      prev.nights += 1;
    } else {
      rows.push({ nights: 1, destination, accommodation });
    }
  }
  return rows;
}

/** Route line derived from the ordered, de-duplicated list of day titles. */
function deriveRoute(days: any[]): string {
  const titles = [...days]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((d) => (d.title ?? '').trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const t of titles) {
    if (deduped[deduped.length - 1] !== t) deduped.push(t);
  }
  return deduped.join(' - ');
}

@Injectable()
export class BookingPdfService {
  /**
   * Renders the full itinerary document as HTML. This HTML is what is
   * previewed in the office editor AND what is rasterized to a PDF when
   * sending — keeping preview and email output identical.
   *
   * Layout/typography mirrors the "Stories from our Himalayas" Word template:
   * a full-bleed cover photo page, followed by a flowing document with bold
   * section headings, plain labeled meta lines per day, a bordered nights/
   * accommodation table, and a bordered costing breakdown. The narrative
   * copy (company intro, trip summary, highlights, inclusions/exclusions,
   * general info) stays office-editable via pdfIntro/pdfOutro so it can be
   * written to read exactly like the source document per trip — everything
   * itinerary- and costing-specific is pulled live from booking data.
   */
  buildHtml(booking: Booking, images: BookingPdfImage[]): string {
    const days: any[] = booking.itinerarySnapshot ?? [];
    const overrides = booking.pdfDayOverrides ?? {};
    const coverImage = images.find((i) => i.dayNumber === null);
    const imagesByDay = new Map<number, BookingPdfImage[]>();
    for (const img of images) {
      if (img.dayNumber == null) continue;
      const list = imagesByDay.get(img.dayNumber) ?? [];
      list.push(img);
      imagesByDay.set(img.dayNumber, list);
    }

    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);

    // ── Trip meta ────────────────────────────────────────────────────────────
    const duration = sortedDays.length
      ? `${sortedDays.length} Days / ${Math.max(sortedDays.length - 1, 0)} Nights`
      : '';
    const route = deriveRoute(sortedDays);
    const nightsTable = deriveNightsTable(sortedDays);

    // ── Day-by-day itinerary ────────────────────────────────────────────────
    const dayBlocks = sortedDays
      .map((day) => {
        const ov = overrides[String(day.dayNumber)] ?? {};
        const title = (ov.title ?? day.title ?? `Day ${day.dayNumber}`).toUpperCase();
        const dayImages = imagesByDay.get(day.dayNumber) ?? [];

        const activities: any[] = day.activities ?? [];
        const experiential = activities.filter((a) => a.type === 'activity');
        const regular = activities.filter((a) => a.type !== 'activity');

        const activitiesLine = ov.description
          ? `<p class="day-line">${escapeHtml(ov.description)}</p>`
          : regular.length
            ? `<p class="day-line"><span class="label">Activities of the day: </span>${regular
                .map((a: any) => escapeHtml(a.title))
                .join(', ')}</p>`
            : '';

        const experientialLine = experiential.length
          ? `<p class="day-line"><em><span class="label">Experiential Activities: </span>${experiential
              .map((a: any) => escapeHtml(a.title))
              .join(', ')}</em></p>`
          : '';

        const accommodation = day.hotelSelections?.[0]?.vendorName;
        const accommodationLine = accommodation
          ? `<p class="day-line"><span class="label">Accommodation: </span>${escapeHtml(accommodation)}</p>`
          : '';

        // Free-form notes (elevation, drive/hiking duration, meals included, etc.)
        // are typed by the office per day and rendered line-for-line, same as
        // the source template's plain labeled meta lines.
        const notesLines = (day.notes ?? '')
          .split('\n')
          .map((l: string) => l.trim())
          .filter(Boolean)
          .map((l: string) => `<p class="day-line">${escapeHtml(l)}</p>`)
          .join('');

        const imageGallery = dayImages.length
          ? `<div class="gallery">${dayImages
              .map(
                (img) => `
                <figure>
                  <img src="${img.imageUrl}" />
                  ${img.caption ? `<figcaption>${escapeHtml(img.caption)}</figcaption>` : ''}
                </figure>`,
              )
              .join('')}</div>`
          : '';

        return `
          <div class="day-block">
            <p class="day-title">DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml(title)}</p>
            ${activitiesLine}
            ${experientialLine}
            ${notesLines}
            ${accommodationLine}
            ${imageGallery}
          </div>`;
      })
      .join('');

    // ── Costing ──────────────────────────────────────────────────────────────
    const paxCount = booking.adultsCount + (booking.childrenCount || 0);
    const perPersonByCurrency: Record<string, number> = {};
    if (booking.costing) {
      for (const [cur, total] of Object.entries(booking.costing.totalsByCurrency)) {
        perPersonByCurrency[cur] = paxCount > 0 ? total / paxCount : total;
      }
    }

    const costingSection = booking.showCostingInPdf && booking.costing
      ? `
        <h2 class="section-title-underline">QUOTES FOR LAND PACKAGE</h2>
        <p><span class="hl"><strong>BASED ON: ${booking.costing.groupSize ?? paxCount} Paying Pax Group</strong></span></p>
        ${Object.entries(perPersonByCurrency)
          .map(([cur, amt]) => `<p><strong>${fmtMoney(amt, cur)} per person</strong></p>`)
          .join('')}

        <table class="cost-table">
          <thead>
            <tr><th>Day</th><th>Category</th><th>Item</th><th>Qty</th><th>Amount</th></tr>
          </thead>
          <tbody>
            ${booking.costing.lines
              .map(
                (l) => `
              <tr>
                <td>${l.dayNumber ?? '-'}</td>
                <td>${CATEGORY_LABEL[l.category] ?? l.category}</td>
                <td>${escapeHtml(l.label)}</td>
                <td>${l.quantity}</td>
                <td>${fmtMoney(l.total, l.currency)}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
          <tfoot>
            ${Object.entries(booking.costing.totalsByCurrency)
              .map(
                ([cur, total]) => `
              <tr class="grand-total">
                <td colspan="4">Total (${cur})</td>
                <td>${fmtMoney(total, cur)}</td>
              </tr>`,
              )
              .join('')}
          </tfoot>
        </table>`
      : '';

    // ── Nights / Destination / Accommodation table ─────────────────────────────
    const nightsTableHtml = nightsTable.length
      ? `
        <table class="meta-table">
          <thead>
            <tr><th>NO OF NIGHT</th><th>DESTINATION</th><th>ACCOMMODATION</th></tr>
          </thead>
          <tbody>
            ${nightsTable
              .map(
                (r) => `
              <tr>
                <td>${r.nights}</td>
                <td>${escapeHtml(r.destination)}</td>
                <td>${escapeHtml(r.accommodation)}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>`
      : '';

    return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0; color: #000;
    font-family: Calibri, "Carlito", Arial, Helvetica, sans-serif;
    font-size: 11.5pt; line-height: 1.5;
  }

  /* Cover — full-bleed photo, no text, matches the source template's page 1 */
  .cover-page { width: 100%; height: 100vh; page-break-after: always; }
  .cover-page img { width: 100%; height: 100%; object-fit: cover; display: block; }

  .content { padding: 60px 70px 40px; }

  .section-title { font-size: 13pt; font-weight: 700; margin: 20px 0 8px; }
  .section-title-underline { font-size: 13pt; font-weight: 700; text-decoration: underline; margin: 24px 0 10px; }

  p { margin: 0 0 10px; }
  .hl { background: #FFFF00; padding: 0 2px; }

  ul.bullets { list-style: none; padding-left: 0; margin: 0 0 14px; }
  ul.bullets li { position: relative; padding-left: 18px; margin-bottom: 8px; }
  ul.bullets li::before { content: "●"; position: absolute; left: 0; font-size: 9pt; top: 2px; }

  .meta-block p { margin: 0 0 4px; }
  .meta-block .label { font-weight: 700; }

  table.meta-table, table.cost-table {
    width: 100%; border-collapse: collapse; margin: 10px 0 22px; font-size: 11pt;
  }
  table.meta-table th, table.meta-table td,
  table.cost-table th, table.cost-table td {
    border: 1px solid #000; padding: 6px 10px; text-align: left;
  }
  table.meta-table th, table.cost-table th { font-weight: 700; background: #fff; }
  table.cost-table tfoot .grand-total td { font-weight: 700; border-top: 2px solid #000; }

  .day-block { margin: 0 0 18px; page-break-inside: avoid; }
  .day-title { font-weight: 700; font-size: 12pt; margin: 0 0 6px; }
  .day-line { margin: 0 0 4px; }
  .day-line .label { font-weight: 700; }

  .gallery { display: flex; gap: 10px; flex-wrap: wrap; margin: 8px 0 10px; }
  .gallery figure { margin: 0; width: 160px; }
  .gallery img { width: 160px; height: 110px; object-fit: cover; }
  .gallery figcaption { font-size: 9pt; color: #444; text-align: center; margin-top: 4px; }

  .footer { margin-top: 32px; font-size: 9pt; color: #666; text-align: center; }
</style>
</head>
<body>

  ${coverImage ? `<div class="cover-page"><img src="${coverImage.imageUrl}" /></div>` : ''}

  <div class="content">

    ${renderRichText(booking.pdfIntro)}

    <p><span class="hl"><strong>TRIP NAME: ${escapeHtml(booking.itineraryTitle)}</strong></span></p>
    <p><strong>DURATION: </strong>${escapeHtml(duration)}</p>
    ${route ? `<p><strong>ROUTE: </strong>${escapeHtml(route)}</p>` : ''}

    ${nightsTableHtml}

    <h2 class="section-title-underline">ITINERARY</h2>
    ${dayBlocks}

    ${costingSection}

    ${renderRichText(booking.pdfOutro)}

    <div class="footer">Generated for ${escapeHtml(booking.customerName)} — ${escapeHtml(booking.bookingNumber)}</div>
  </div>
</body>
</html>`;
  }

  /**
   * Renders the HTML to a PDF buffer using Puppeteer (headless Chromium).
   * Requires `npm i puppeteer` on the backend. If you'd rather not ship a
   * full Chromium binary, swap this for `puppeteer-core` + an external
   * Chromium, or a service like Browserless/Gotenberg — the HTML produced
   * by buildHtml() above stays the same either way.
   *
   * Margins are handled inside the CSS (`@page { margin: 0 }` + a padded
   * `.content` wrapper) so the cover photo can bleed to the page edge while
   * the rest of the document keeps normal margins — so `page.pdf()` itself
   * is called with zero margin here.
   */
  async renderPdfBuffer(html: string): Promise<Buffer> {
    // Lazy-require so environments that haven't installed puppeteer yet
    // don't fail to boot the whole app — only fail when a PDF is requested.
    let puppeteer: any;
    try {
      puppeteer = require('puppeteer');
    } catch {
      throw new Error(
        "PDF rendering requires the 'puppeteer' package. Run `npm i puppeteer` in the backend.",
      );
    }

    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const buffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0px', bottom: '0px', left: '0px', right: '0px' },
      });
      return Buffer.from(buffer);
    } finally {
      await browser.close();
    }
  }
}