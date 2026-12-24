import { Injectable } from '@nestjs/common';
import { Booking } from '../entities/booking.entity';
import { BookingPdfImage } from '../entities/booking-pdf-image.entity';
import { resolveImageSrcForRender, rewriteHtmlImgSrcsForRender, waitForImagesToLoad, setPdfPageContent, pdfTemplateAssetDataUri, downscaleOversizedImages } from '../../shared/pdf-render.util';

// ── Brand assets for the repeating header/footer bands ──────────────────────
// Extracted once from the "Stories from our Himalayas" Word template:
// header-logo-left.png  = Royal Mountain Travel wordmark
// header-logo-right.png = Travelife Certified badge
// footer-strip.jpg      = the row of destination photos along the page foot
//
// Resolution now goes through pdfTemplateAssetDataUri() (pdf-render.util.ts),
// which tries several plausible asset-directory layouts instead of one
// hardcoded guess — see that function's doc comment for why the old
// single-guess path was the actual cause of "header/footer not showing up
// in the downloaded PDF" (it silently resolved to a missing file in
// production and rendered as `<img src="">`, i.e. nothing).
function assetDataUri(filename: string, mime: string): string {
  return pdfTemplateAssetDataUri(__dirname, filename, mime);
}

const HEADER_LOGO_LEFT = () => assetDataUri('header-logo-left.png', 'image/png');
const HEADER_LOGO_RIGHT = () => assetDataUri('header-logo-right.png', 'image/png');
const FOOTER_STRIP = () => assetDataUri('footer-strip.jpg', 'image/jpeg');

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

  // The final day of the itinerary is a checkout/departure day — the group
  // leaves that morning without staying an additional night there, so it
  // must be excluded from the night count. This mirrors the "X Days / Y
  // Nights" header elsewhere in this file, which is always
  // `sortedDays.length - 1` nights. Without this exclusion, a hotel/lodge
  // that also has a (same-name) accommodation entry on the last day gets
  // counted for one night too many (e.g. a 2N3D program showing 3 nights).
  const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const nightDays = sortedDays.slice(0, -1);

  for (const day of nightDays) {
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
                  <img src="${resolveImageSrcForRender(img.imageUrl)}" />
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
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0; color: #000;
    font-family: "Playfair Display", Georgia, "Times New Roman", serif;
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

  ${coverImage ? `<div class="cover-page"><img src="${resolveImageSrcForRender(coverImage.imageUrl)}" /></div>` : ''}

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

  // ── New WYSIWYG editor (CKEditor) ───────────────────────────────────────
  //
  // The office now authors one continuous rich-text document (booking.pdfBodyHtml)
  // in the "Edit PDF" page instead of separate intro/day/outro fields. This
  // section renders that document as: (1) a full-bleed cover page carrying the
  // editable title/subtitle over the cover photo, with no header/footer — same
  // as the source Word template's page 1 — followed by (2) the flowing body
  // pages, each repeating the Royal Mountain Travel / Travelife header logos
  // and the destination-photo footer strip, exactly like every other page of
  // the template. The cover and body are rendered as two separate Puppeteer
  // PDFs (so only the body pages get the repeating header/footer) and merged.

  /** Shared typography so CKEditor's plain h2/h3/table/ul output matches the template look. */
  private bodyStyles(): string {
    return `
      * { box-sizing: border-box; }
      body { margin: 0; padding: 0; color: #000; font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-size: 11.5pt; line-height: 1.5; }
      .doc { padding: 8px 4px; }
      h2 { font-size: 13pt; font-weight: 700; text-decoration: underline; margin: 22px 0 10px; }
      h3 { font-size: 12pt; font-weight: 700; margin: 18px 0 6px; }
      h4 { font-size: 11.5pt; font-weight: 700; margin: 16px 0 6px; }
      p { margin: 0 0 10px; }
      mark { background: #FFFF00; padding: 0 2px; }
      ul, ol { margin: 0 0 14px; padding-left: 20px; }
      li { margin-bottom: 6px; }
      table { width: 100%; border-collapse: collapse; margin: 10px 0 20px; font-size: 11pt; }
      table th, table td { border: 1px solid #000; padding: 6px 10px; text-align: left; }
      table th { font-weight: 700; }
      figure { margin: 10px 0; }
      figure img, img { max-width: 100%; }
      figcaption { font-size: 9pt; color: #444; text-align: center; margin-top: 4px; }
      hr { border: none; border-top: 1px solid #ccc; margin: 24px 0; }
      a { color: inherit; }
    `;
  }

  /** Cover page: full-bleed photo with the editable title/subtitle overlaid, no header/footer. */
  buildCoverHtml(booking: Booking, coverImageUrl?: string | null): string {
    const title = escapeHtml(booking.coverTitle || 'STORIES FROM OUR HIMALAYAS');
    const subtitle = escapeHtml(booking.coverSubtitle || 'Stories from our');
    const resolvedCoverImageUrl = resolveImageSrcForRender(coverImageUrl);
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; }
  .cover { position: relative; width: 100%; height: 100vh; overflow: hidden; background: #0c1420; }
  .cover img.bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .cover-logos { position: absolute; top: 36px; left: 0; right: 0; display: flex; justify-content: space-between; align-items: center; padding: 0 48px; z-index: 2; }
  .cover-logos img { height: 46px; object-fit: contain; }
  .cover-text { position: absolute; left: 48px; right: 48px; bottom: 100px; z-index: 2; color: #fff; }
  .cover-text .kicker { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-style: italic; font-size: 26pt; color: #6c7dfb; text-shadow: 2px 2px 0 #fff; margin: 0 0 4px; }
  .cover-text .title { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-weight: 900; font-size: 58pt; line-height: 0.95; color: #f2894e; text-shadow: 3px 3px 0 #fff; margin: 0; text-transform: uppercase; word-break: break-word; }
</style>
</head>
<body>
  <div class="cover">
    ${resolvedCoverImageUrl ? `<img class="bg" src="${resolvedCoverImageUrl}" />` : ''}
    <div class="cover-logos">
      <img src="${HEADER_LOGO_LEFT()}" />
      <img src="${HEADER_LOGO_RIGHT()}" />
    </div>
    <div class="cover-text">
      <p class="kicker">${subtitle}</p>
      <p class="title">${title}</p>
    </div>
  </div>
</body></html>`;
  }

  /** Body pages: the office-authored CKEditor HTML, styled to match the template's flowing pages. */
  buildBodyDocumentHtml(bodyHtml: string): string {
    // Any content image the office drops into the CKEditor body is stored
    // as an absolute "https://<this-server>/static/booking-pdf-images/..."
    // URL, which resolves fine in the browser preview but is exactly the
    // kind of request that silently fails when Puppeteer (running on this
    // same server) tries to fetch it back over the network. Read it
    // straight off disk as a data URI instead — see
    // backend/modules/shared/pdf-render.util.ts for the full reasoning.
    const resolvedBodyHtml = rewriteHtmlImgSrcsForRender(bodyHtml || '');
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 0; }
  ${this.bodyStyles()}
</style>
</head>
<body><div class="doc">${resolvedBodyHtml}</div></body></html>`;
  }

  /** Header/footer templates repeated on every body page by Puppeteer's page.pdf(). */
  private headerTemplate(): string {
    return `
      <div style="width:100%; padding:0 48px; margin:0; display:flex; justify-content:space-between; align-items:center; -webkit-print-color-adjust:exact;">
        <img src="${HEADER_LOGO_LEFT()}" style="height:28px; object-fit:contain;" />
        <img src="${HEADER_LOGO_RIGHT()}" style="height:28px; object-fit:contain;" />
      </div>`;
  }

  private footerTemplate(): string {
    return `
      <div style="width:100%; padding:0; margin:0; -webkit-print-color-adjust:exact;">
        <img src="${FOOTER_STRIP()}" style="display:block; width:100%; height:34px; object-fit:cover;" />
      </div>`;
  }

  /**
   * Builds the seed content for the CKEditor "Edit PDF" page the first time a
   * booking is opened there — a fully-editable rich-text document assembled
   * from the live itinerary, structured exactly like the source Word template
   * (trip meta, nights table, day-by-day itinerary, costing, footer note). The
   * office can then rewrite any part of it freely; it's just a starting point.
   */
  buildDefaultBodyHtml(booking: Booking, days: any[]): string {
    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const duration = sortedDays.length
      ? `${sortedDays.length} Days / ${Math.max(sortedDays.length - 1, 0)} Nights`
      : '';
    const route = deriveRoute(sortedDays);
    const nightsTable = deriveNightsTable(sortedDays);

    const dayBlocks = sortedDays
      .map((day) => {
        const activities: any[] = day.activities ?? [];
        const experiential = activities.filter((a) => a.type === 'activity');
        const regular = activities.filter((a) => a.type !== 'activity');
        const accommodation = day.hotelSelections?.[0]?.vendorName;

        const lines: string[] = [];
        if (regular.length) lines.push(`<p><strong>Activities of the day: </strong>${regular.map((a: any) => escapeHtml(a.title)).join(', ')}</p>`);
        if (experiential.length) lines.push(`<p><em><strong>Experiential Activities: </strong>${experiential.map((a: any) => escapeHtml(a.title)).join(', ')}</em></p>`);
        if (day.notes) {
          for (const l of String(day.notes).split('\n').map((x: string) => x.trim()).filter(Boolean)) {
            lines.push(`<p>${escapeHtml(l)}</p>`);
          }
        }
        if (accommodation) lines.push(`<p><strong>Accommodation: </strong>${escapeHtml(accommodation)}</p>`);

        return `<h3>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</h3>${lines.join('')}`;
      })
      .join('');

    const nightsTableHtml = nightsTable.length
      ? `<table><thead><tr><th>NO OF NIGHT</th><th>DESTINATION</th><th>ACCOMMODATION</th></tr></thead><tbody>${nightsTable
          .map((r) => `<tr><td>${r.nights}</td><td>${escapeHtml(r.destination)}</td><td>${escapeHtml(r.accommodation)}</td></tr>`)
          .join('')}</tbody></table>`
      : '';

    const costingHtml = booking.costing
      ? `<h2>QUOTES FOR LAND PACKAGE</h2>
         <p><mark><strong>BASED ON: ${booking.costing.groupSize ?? booking.adultsCount + booking.childrenCount} Paying Pax Group</strong></mark></p>
         ${Object.entries(booking.costing.totalsByCurrency)
           .map(([cur, total]) => `<p><strong>${cur} ${Number(total / Math.max(booking.costing!.groupSize || 1, 1)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per person</strong></p>`)
           .join('')}
         <table>
           <thead><tr><th>Day</th><th>Category</th><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
           <tbody>${booking.costing.lines
             .map((l) => `<tr><td>${l.dayNumber ?? '-'}</td><td>${CATEGORY_LABEL[l.category] ?? l.category}</td><td>${escapeHtml(l.label)}</td><td>${l.quantity}</td><td>${fmtMoney(l.total, l.currency)}</td></tr>`)
             .join('')}</tbody>
           <tfoot>${Object.entries(booking.costing.totalsByCurrency)
             .map(([cur, total]) => `<tr><td colspan="4"><strong>Total (${cur})</strong></td><td><strong>${fmtMoney(total, cur)}</strong></td></tr>`)
             .join('')}</tfoot>
         </table>`
      : '';

    return `
      <p>Namaste from Nepal!</p>
      <p>Thank you for the opportunity to put together this personalised journey for ${escapeHtml(booking.customerName || 'you')}.</p>

      <h3>Trip Summary</h3>
      <p>Write a short overview of the trip here — what it covers, the pace, and what makes it special.</p>

      <h3>Why This Trip Matters</h3>
      <ul><li>Highlight one</li><li>Highlight two</li><li>Highlight three</li></ul>

      <p><mark><strong>TRIP NAME: ${escapeHtml(booking.itineraryTitle)}</strong></mark></p>
      <p><strong>DURATION: </strong>${escapeHtml(duration)}</p>
      ${route ? `<p><strong>ROUTE: </strong>${escapeHtml(route)}</p>` : ''}

      ${nightsTableHtml}

      <h2>ITINERARY</h2>
      ${dayBlocks}

      ${costingHtml}

      <h2>SERVICES INCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's included…</li></ul>

      <h2>SERVICES EXCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's excluded…</li></ul>

      <p>We look forward to hosting you. Please reach out with any questions.</p>
    `;
  }

  /**
   * Renders the WYSIWYG document (cover + body) to a single merged PDF buffer.
   * Two separate Puppeteer renders are used so only the body pages carry the
   * repeating header/footer — the cover page stays clean, matching the source
   * template — then they're stitched together with pdf-lib.
   */
  async renderWysiwygPdfBuffer(booking: Booking, coverImageUrl?: string | null): Promise<Buffer> {
    let puppeteer: any;
    let PDFLib: any;
    try {
      puppeteer = require('puppeteer');
    } catch {
      throw new Error("PDF rendering requires the 'puppeteer' package. Run `npm i puppeteer` in the backend.");
    }
    try {
      PDFLib = require('pdf-lib');
    } catch {
      throw new Error("PDF rendering requires the 'pdf-lib' package. Run `npm i pdf-lib` in the backend.");
    }

    const coverHtml = this.buildCoverHtml(booking, coverImageUrl);
    const bodyHtml = this.buildBodyDocumentHtml(booking.pdfBodyHtml || '');

    const browser = await puppeteer.launch({
      headless: 'new',
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    try {
      const coverPage = await browser.newPage();
      await setPdfPageContent(coverPage, coverHtml);
      await waitForImagesToLoad(coverPage);
      const coverBuffer = await coverPage.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0px', bottom: '0px', left: '0px', right: '0px' },
      });

      const bodyPage = await browser.newPage();
      await setPdfPageContent(bodyPage, bodyHtml);
      await waitForImagesToLoad(bodyPage);
      const bodyBuffer = await bodyPage.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: this.headerTemplate(),
        footerTemplate: this.footerTemplate(),
        margin: { top: '90px', bottom: '70px', left: '60px', right: '60px' },
      });

      const merged = await PDFLib.PDFDocument.create();
      for (const src of [coverBuffer, bodyBuffer]) {
        const doc = await PDFLib.PDFDocument.load(src);
        const pages = await merged.copyPages(doc, doc.getPageIndices());
        pages.forEach((p: any) => merged.addPage(p));
      }
      return Buffer.from(await merged.save());
    } finally {
      await browser.close();
    }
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
      headless: 'new',
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    try {
      const page = await browser.newPage();
      await setPdfPageContent(page, html);
      await waitForImagesToLoad(page);
      await downscaleOversizedImages(page);
      const buffer = await page.pdf({
        timeout: 90_000,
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