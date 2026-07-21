import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { Itinerary } from '../entities/itinerary.entity';

// ── Brand assets for the repeating header/footer bands ──────────────────────
// Same "Stories from our Himalayas" template assets used by the booking PDF
// editor (backend/assets/pdf-template), reused here so the itinerary-level
// document looks identical before it's ever attached to a booking.
const ASSET_DIR = join(__dirname, '..', '..', 'assets', 'pdf-template');
const assetCache = new Map<string, string>();

function assetDataUri(filename: string, mime: string): string {
  if (assetCache.has(filename)) return assetCache.get(filename)!;
  const p = join(ASSET_DIR, filename);
  const uri = existsSync(p) ? `data:${mime};base64,${readFileSync(p).toString('base64')}` : '';
  assetCache.set(filename, uri);
  return uri;
}

const HEADER_LOGO_LEFT = () => assetDataUri('header-logo-left.png', 'image/png');
const HEADER_LOGO_RIGHT = () => assetDataUri('header-logo-right.png', 'image/png');
const FOOTER_STRIP = () => assetDataUri('footer-strip.jpg', 'image/jpeg');

// ── Small helpers ─────────────────────────────────────────────────────────────

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Derives the "NO OF NIGHT / DESTINATION / ACCOMMODATION" summary table straight
 * from the itinerary days — consecutive days sharing the same hotel selection
 * are grouped into a single row, exactly like the source template.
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
export class ItineraryPdfService {
  /**
   * Builds the seed content for the CKEditor "Edit PDF" tab the first time an
   * itinerary is opened there — a fully-editable rich-text document assembled
   * from the live itinerary, structured like the source Word template (trip
   * meta, nights table, day-by-day itinerary, footer note). The office can
   * then rewrite any part of it freely; it's just a starting point. Unlike
   * the booking version, there's no customer name or finalized costing yet
   * at this stage — those get authored once a booking exists.
   */
  buildDefaultBodyHtml(itinerary: Itinerary, days: any[]): string {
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

    return `
      <p>Namaste from Nepal!</p>
      <p>Thank you for considering us for this personalised journey.</p>

      <h3>Trip Summary</h3>
      <p>Write a short overview of the trip here — what it covers, the pace, and what makes it special.</p>

      <h3>Why This Trip Matters</h3>
      <ul><li>Highlight one</li><li>Highlight two</li><li>Highlight three</li></ul>

      <p><mark><strong>TRIP NAME: ${escapeHtml(itinerary.title)}</strong></mark></p>
      <p><strong>DURATION: </strong>${escapeHtml(duration)}</p>
      ${route ? `<p><strong>ROUTE: </strong>${escapeHtml(route)}</p>` : ''}
      <p><strong>GROUP SIZE: </strong>${itinerary.groupSize} pax</p>

      ${nightsTableHtml}

      <h2>ITINERARY</h2>
      ${dayBlocks}

      <h2>SERVICES INCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's included…</li></ul>

      <h2>SERVICES EXCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's excluded…</li></ul>

      <p>We look forward to hosting you. Please reach out with any questions.</p>
    `;
  }

  /** Shared typography so CKEditor's plain h2/h3/table/ul output matches the template look. */
  private bodyStyles(): string {
    return `
      * { box-sizing: border-box; }
      body { margin: 0; padding: 0; color: #000; font-family: Calibri, "Carlito", Arial, Helvetica, sans-serif; font-size: 11.5pt; line-height: 1.5; }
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
  buildCoverHtml(itinerary: Itinerary, coverImageUrl?: string | null): string {
    const title = escapeHtml(itinerary.coverTitle || 'STORIES FROM OUR HIMALAYAS');
    const subtitle = escapeHtml(itinerary.coverSubtitle || 'Stories from our');
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; }
  .cover { position: relative; width: 100%; height: 100vh; overflow: hidden; background: #0c1420; }
  .cover img.bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .cover-logos { position: absolute; top: 36px; left: 0; right: 0; display: flex; justify-content: space-between; align-items: center; padding: 0 48px; z-index: 2; }
  .cover-logos img { height: 46px; object-fit: contain; }
  .cover-text { position: absolute; left: 48px; right: 48px; bottom: 100px; z-index: 2; color: #fff; }
  .cover-text .kicker { font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 26pt; color: #6c7dfb; text-shadow: 2px 2px 0 #fff; margin: 0 0 4px; }
  .cover-text .title { font-family: Arial Black, Arial, sans-serif; font-weight: 900; font-size: 58pt; line-height: 0.95; color: #f2894e; text-shadow: 3px 3px 0 #fff; margin: 0; text-transform: uppercase; word-break: break-word; }
</style>
</head>
<body>
  <div class="cover">
    ${coverImageUrl ? `<img class="bg" src="${coverImageUrl}" />` : ''}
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
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { size: A4; margin: 0; }
  ${this.bodyStyles()}
</style>
</head>
<body><div class="doc">${bodyHtml || ''}</div></body></html>`;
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
   * Renders the WYSIWYG document (cover + body) to a single merged PDF buffer.
   * Two separate Puppeteer renders are used so only the body pages carry the
   * repeating header/footer — the cover page stays clean, matching the source
   * template — then they're stitched together with pdf-lib.
   */
  async renderWysiwygPdfBuffer(itinerary: Itinerary, coverImageUrl?: string | null): Promise<Buffer> {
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

    const coverHtml = this.buildCoverHtml(itinerary, coverImageUrl);
    const bodyHtml = this.buildBodyDocumentHtml(itinerary.pdfBodyHtml || '');

    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    try {
      const coverPage = await browser.newPage();
      await coverPage.setContent(coverHtml, { waitUntil: 'networkidle0' });
      const coverBuffer = await coverPage.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0px', bottom: '0px', left: '0px', right: '0px' },
      });

      const bodyPage = await browser.newPage();
      await bodyPage.setContent(bodyHtml, { waitUntil: 'networkidle0' });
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
}