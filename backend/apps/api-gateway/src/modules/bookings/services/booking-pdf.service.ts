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

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmtMoney(n: number, currency: string): string {
  return `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

@Injectable()
export class BookingPdfService {
  /**
   * Renders the full itinerary document as HTML. This HTML is what is
   * previewed in the office editor AND what is rasterized to a PDF when
   * sending — keeping preview and email output identical.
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

    const dayBlocks = days
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((day) => {
        const ov = overrides[String(day.dayNumber)] ?? {};
        const title = ov.title ?? day.title ?? `Day ${day.dayNumber}`;
        const description = ov.description ?? day.notes ?? '';
        const dayImages = imagesByDay.get(day.dayNumber) ?? [];

        const activityRows = (day.activities ?? [])
          .map(
            (a: any) => `
              <li>
                ${a.time ? `<strong>${escapeHtml(a.time)}</strong> — ` : ''}${escapeHtml(a.title)}
                ${a.description ? `<div class="muted">${escapeHtml(a.description)}</div>` : ''}
              </li>`,
          )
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
          <section class="day">
            <h3>Day ${day.dayNumber}: ${escapeHtml(title)}</h3>
            ${description ? `<p class="day-desc">${escapeHtml(description)}</p>` : ''}
            ${activityRows ? `<ul class="activities">${activityRows}</ul>` : ''}
            ${imageGallery}
          </section>`;
      })
      .join('');

    const costingTable = booking.showCostingInPdf && booking.costing
      ? `
        <section class="costing">
          <h3>Cost Summary</h3>
          <table>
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
          </table>
        </section>`
      : '';

    return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1f2937; margin: 0; padding: 0; }
  .wrapper { max-width: 800px; margin: 0 auto; padding: 32px; }
  .cover { width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; margin-bottom: 24px; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  .subtitle { color: #6b7280; margin-bottom: 24px; }
  .intro, .outro { white-space: pre-wrap; line-height: 1.5; margin-bottom: 24px; }
  .meta { display: flex; gap: 24px; margin-bottom: 24px; flex-wrap: wrap; }
  .meta div { background: #f3f4f6; padding: 8px 14px; border-radius: 6px; font-size: 13px; }
  .day { border-top: 1px solid #e5e7eb; padding: 20px 0; }
  .day h3 { margin: 0 0 8px; font-size: 17px; }
  .day-desc { color: #374151; margin: 0 0 8px; white-space: pre-wrap; }
  .activities { margin: 0; padding-left: 18px; }
  .muted { color: #6b7280; font-size: 13px; }
  .gallery { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
  .gallery figure { margin: 0; width: 160px; }
  .gallery img { width: 160px; height: 110px; object-fit: cover; border-radius: 6px; }
  .gallery figcaption { font-size: 11px; color: #6b7280; text-align: center; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
  tfoot .grand-total td { font-weight: 700; border-top: 2px solid #111827; }
  .footer { margin-top: 32px; font-size: 12px; color: #9ca3af; text-align: center; }
</style>
</head>
<body>
  <div class="wrapper">
    ${coverImage ? `<img class="cover" src="${coverImage.imageUrl}" />` : ''}
    <h1>${escapeHtml(booking.itineraryTitle)}</h1>
    <div class="subtitle">${escapeHtml(booking.destination)} • ${days.length} Day${days.length === 1 ? '' : 's'}</div>

    <div class="meta">
      <div><strong>Booking #</strong> ${escapeHtml(booking.bookingNumber)}</div>
      <div><strong>Guest</strong> ${escapeHtml(booking.customerName)}</div>
      <div><strong>Travel Dates</strong> ${new Date(booking.departureDate).toLocaleDateString()} – ${new Date(booking.returnDate).toLocaleDateString()}</div>
      <div><strong>Pax</strong> ${booking.adultsCount} Adult${booking.adultsCount === 1 ? '' : 's'}${booking.childrenCount ? `, ${booking.childrenCount} Child` : ''}</div>
    </div>

    ${booking.pdfIntro ? `<div class="intro">${escapeHtml(booking.pdfIntro)}</div>` : ''}

    ${dayBlocks}

    ${costingTable}

    ${booking.pdfOutro ? `<div class="outro">${escapeHtml(booking.pdfOutro)}</div>` : ''}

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
        margin: { top: '20px', bottom: '20px', left: '0px', right: '0px' },
      });
      return Buffer.from(buffer);
    } finally {
      await browser.close();
    }
  }
}