import { BadRequestException, Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Itinerary, ItineraryDay } from '../entities/itinerary.entity';
import type { ItineraryPdfImage } from '../entities/itinerary-pdf-image.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Service } from '../../services/entities/service.entity';
import { Activity, Agent } from '../../inventory/entities/inventory.entity';
import { FinancialPolicy, Currency, FiscalYear, ExchangeRate } from '@app/settings';
import { ItineraryAiService, buildRouteMapPrompt } from './itinerary-ai.service';
import { buildLandPackageQuotes, DEFAULT_NPR_PER_USD } from '../utils/land-package-pricing.util';
import { tidyDayByDayHtml } from '../utils/tidy-day-by-day.util';
import { isPartnerInboundSelection } from '../utils/partner-inbound.util';
import { buildRouteMapSvg, routeFromDays, routeFromPlan, routeMapDataUri } from '../utils/itinerary-route-map.util';
import type { RoutePlanInput } from '../utils/itinerary-route-map.util';
import { resolveImageSrcForRender, rewriteHtmlImgSrcsForRender, waitForImagesToLoad, setPdfPageContent, pdfTemplateAssetDataUri, downscaleOversizedImages } from '../../shared/pdf-render.util';

/** Which body variant buildDefaultBodyHtml() assembles — see the dropdown next to "Regenerate from Itinerary" in ItineraryPdfEditor.tsx. */
export type BodyDetailLevel = 'full' | 'short';

/** One room of a hotel stay, with the names of the pax sleeping in it (Office Itinerary only). */
export interface OfficeStayRoom {
  roomNo: number;
  roomTypeName: string;
  paxNames: string[];
}

/** One hotel of a day, with its room sharing (Office Itinerary only). */
export interface OfficeDayStay {
  hotelName: string;
  /** Room by room, who sleeps where. Empty when the stay has no room list (package stay, no rooms picked…). */
  rooms: OfficeStayRoom[];
  /** Room types as text ("2 × Twin") — only used when `rooms` is empty. */
  roomLines: string[];
  /** Pax who are not in any room of this stay. Only filled when `rooms` is not empty. */
  notInRoom: string[];
  /** True for a pre / post night with its own room list (pax in no room are "not staying" rather than "not in a room yet"). */
  isNight: boolean;
}

/** One pax flight landing on a day's date (Office Itinerary only). */
export interface OfficeDayFlight {
  kind: 'arrival' | 'departure';
  paxName: string;
  paxLabel: string;
  flightNumber: string;
  time: string;
}

/** One day of the Office Itinerary's Trip Overview table — built from the booking by buildOfficeOverviewRows(). */
export interface OfficeDayRow {
  dayNumber: number;
  /** yyyy-MM-dd of the day, resolved like the booking's Itinerary tab does. Null when the booking has no dates. */
  dateIso: string | null;
  /** The day accordion's title — this is what the Trip Overview's ITINERARY/ACTIVITY cell shows. */
  title: string;
  activities: string[];
  stays: OfficeDayStay[];
  flights: OfficeDayFlight[];
}

// Time allowed for one page.pdf() call (Puppeteer's default is 30s, too short for a long, photo-heavy document).
// Kept below the frontend's 120s PDF_RENDER_TIMEOUT_MS.
const PDF_PRINT_TIMEOUT_MS = 90_000;

// ── Brand assets for the repeating header/footer bands ──────────────────────
function assetDataUri(filename: string, mime: string): string {
  return pdfTemplateAssetDataUri(__dirname, filename, mime);
}

// Logos used in BOTH the repeating page header and the cover page: Royal
// Mountain Travel Nepal + Travelife Certified, centred side by side at the
// same height. The repeating page footer is the static footer-strip.jpg band.
const HEADER_LOGO_LEFT = () => assetDataUri('itinerary-header-left.png', 'image/png');
const HEADER_LOGO_RIGHT = () => assetDataUri('itinerary-header-right.png', 'image/png');

/** Custom header/cover logos uploaded in the Edit PDF "Logos" section (stored
 *  as ItineraryPdfImage rows with dayNumber = -2; sortOrder 1 = left, 2 =
 *  right). Either may be absent — the built-in logo is used for that side. */
export interface HeaderLogoUrls {
  left?: string | null;
  right?: string | null;
}
export function headerLogosFromImages(images: Pick<ItineraryPdfImage, 'dayNumber' | 'imageUrl' | 'sortOrder'>[]): HeaderLogoUrls {
  const find = (slot: number) => images.find((i) => i.dayNumber === -2 && i.sortOrder === slot)?.imageUrl ?? null;
  return { left: find(1), right: find(2) };
}
/** Uploaded logo (inlined for Puppeteer, like every other image) or the built-in one. */
const resolveHeaderLogo = (url: string | null | undefined, fallback: () => string): string =>
  resolveImageSrcForRender(url) || fallback();

// Static footer strip painted at the foot of every body page (the cover has none).
const FOOTER_STRIP = () => assetDataUri('footer-strip.jpg', 'image/jpeg');

const WEATHER_GRAPHIC = () => assetDataUri('weather.png', 'image/png');
// Background photo shown on the cover when no cover image has been uploaded.
const COVER_DEFAULT_BG = () => assetDataUri('cover-bg-default.jpg', 'image/jpeg');
// Grey italic route line under the cover title — hidden. Set to true to bring it back (also set
// SHOW_COVER_SUBTITLE in ItineraryCoverPreview.tsx).
const SHOW_COVER_SUBTITLE = false;
// Height of the cover photo band — must match PHOTO_H in ItineraryCoverPreview.tsx
// (650 with the proposal block and no subtitle, 580 when the subtitle is shown).
const COVER_PHOTO_HEIGHT = SHOW_COVER_SUBTITLE ? 580 : 650;

// Top page margin reserved for the repeating header (orange bar + logos). Logos
// are 52px tall, so with the 10px orange bar this leaves ~34px of clear space
// above AND below them. MUST match the @page top margin in
// public/pdf-assets/pdf-body-print.css (live preview).
const HEADER_BAND_HEIGHT = 130;
// Bottom page band reserved for the repeating footer strip: white space above
// it, the strip itself (footer-strip.jpg is 1830x200, shown at the 673px
// content width = ~74px tall), then white space below it. MUST match the @page
// bottom margin in public/pdf-assets/pdf-body-print.css (live preview).
const FOOTER_GAP_ABOVE = 20;
const FOOTER_IMAGE_HEIGHT = 74;
const FOOTER_GAP_BELOW = 24;
const FOOTER_BAND_HEIGHT = FOOTER_GAP_ABOVE + FOOTER_IMAGE_HEIGHT + FOOTER_GAP_BELOW; // 118
const SIDE_MARGIN = 60;
const HEADER_LOGO_HEIGHT = 52;

/**
 * Fixed height, in CSS px, for every `pdf-bleed-top`/`pdf-bleed-bottom`/
 * `pdf-bleed-center` gallery/day photo banner — roughly 27% of the ~1120px
 * A4 page height, inside the requested 20-30% band. Deliberately NOT a
 * full page: a bleed photo shares its page with ordinary content (heading,
 * paragraphs, etc. above or below it), it only claims this fixed-height
 * band at the page's top/bottom/middle edge. See the "Bleed variants" rule
 * in bodyStyles() for how top/bottom still bleed past .doc's padding on
 * their ONE bleeding side (covering that page's header or footer band)
 * while leaving the other side's margin normal so content flows right up
 * to (or right after) the photo instead of being pushed off the page.
 */
const BANNER_HEIGHT_PX = 300;

const FRONTEND_WEATHER_IMAGE_SRC = '/pdf-assets/weather.png';

function resolveWeatherImageForRender(html: string): string {
  if (!html.includes(FRONTEND_WEATHER_IMAGE_SRC)) return html;
  return html.split(FRONTEND_WEATHER_IMAGE_SRC).join(WEATHER_GRAPHIC());
}

/** "Services Excluded" shares the page where "Services Included" ends only when that page is less than half full
 *  and the section fits there, else it starts a new page (see h2.chn-excluded-title). Bodies saved before that class
 *  existed, or rewritten by AI, get it here at render time. */
function markServicesExcludedTitle(html: string): string {
  if (!html || !/excluded/i.test(html)) return html;
  const $ = cheerio.load(html, null, false);
  let changed = false;
  $('h2').each((_, el) => {
    const heading = $(el);
    if (heading.hasClass('chn-excluded-title')) return;
    if (!/^services\s+excluded\b/i.test(heading.text().replace(/\s+/g, ' ').trim())) return;
    heading.addClass('chn-excluded-title');
    changed = true;
  });
  return changed ? $.html() : html;
}

/** The "Weather Information" text section (heading + its paragraphs) has been removed from every itinerary —
 *  only the weather graphic stays. Older saved bodies still carry it, so it is dropped here at render time.
 *  Returns `html` untouched (same string) when there is no such section. */
function stripWeatherInformationSection(html: string): string {
  if (!html || !/weather/i.test(html)) return html;
  const $ = cheerio.load(html, null, false);
  let changed = false;
  $('h2').each((_, el) => {
    const heading = $(el);
    if (!/^weather\s+information$/i.test(heading.text().replace(/\s+/g, ' ').trim())) return;
    // Its text lives in the plain paragraphs right after the heading; the weather graphic (a figure) is kept.
    let next = heading.next();
    while (next.length && next.is('p')) {
      const after = next.next();
      next.remove();
      next = after;
    }
    heading.remove();
    changed = true;
  });
  return changed ? $.html() : html;
}

function withDefaultWeatherImage(html: string): string {
  if (!html) return `<figure class="image"><img src="${FRONTEND_WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
  if (html.includes(FRONTEND_WEATHER_IMAGE_SRC)) return html;
  return `${html}<figure class="image"><img src="${FRONTEND_WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
}

// ── Auto per-day photo ────────────────────────────────────────────────────────
// A day block gets a system-managed image ONLY when a real photo has
// actually been uploaded for that day (dayNumber > 0 row in
// ItineraryPdfImage) — the office can no longer drop arbitrary images into
// the body via the CKEditor toolbar (see RichTextEditor.tsx's
// `disableImageInsert` prop, wired on from ItineraryPdfEditor.tsx).
//
// Previously this ALWAYS rendered — falling back to a small gray "Day
// photo" placeholder box, floated left/right/center in a fixed rotation,
// for every single day of every itinerary, because no upload control for
// this slot has ever shipped in ItineraryPdfEditor.tsx (dayNumber > 0 is
// never written by any frontend flow — only dayNumber: null (cover) and
// dayNumber: 0 (gallery) are). The result: every generated document ships
// with an ugly placeholder box wrapped tightly by text on every day,
// which is nothing like the full-bleed cover / full-width gallery-banner
// placement the source template actually uses. Since there's currently no
// way for the office to ever replace it, the fix is to stop rendering
// anything for a day that has no real photo, and — for the day that does
// get a real one someday — render it as the same full-width banner style
// already used for gallery images (see buildGalleryImageFigureHtml in
// ItineraryPdfEditor.tsx) instead of a small floated thumbnail with text
// wrapping around it.
//
// Legacy documents that were generated before this fix and already have
// the old placeholder baked into their persisted `pdfBodyHtml` are cleaned
// up by stripDayPhotoPlaceholderFigures() below, applied wherever stored
// body HTML is read back out (buildBodyDocumentHtml for the downloaded
// PDF; ItineraryPdfEditor.tsx's load path for the editor + live preview).

/**
 * Builds the `<figure>` for one day's real, uploaded photo. Deliberately
 * NOT `class="image"` — that's the exact class CKEditor's Image plugin
 * matches to turn a `<figure>` into an editable/resizable/movable/
 * deletable Image widget (see ckeditor5-image's image data-schema
 * converter), which is precisely what this must NOT become. Using a
 * different class name keeps CKEditor from ever recognizing it as an Image
 * widget; GeneralHtmlSupport (loaded only when `disableImageInsert` is set
 * — see RichTextEditor.tsx) instead passes it through as inert,
 * non-editable raw HTML, `contenteditable="false"` and all.
 *
 * Full-width banner, matching the gallery images' already-correct
 * placement (see .day-photo-row / .day-photo-img below) — never a small
 * floated thumbnail with text wrapping around it. `position` ("top" or
 * "bottom", from dayImagePosition() below) picks the `pdf-bleed-top` /
 * `pdf-bleed-bottom` modifier class — the same shared bleed classes the
 * gallery images use (see galleryBleedVariantForSlot() in
 * ItineraryPdfEditor.tsx and the "Bleed variants" rules in bodyStyles()
 * below) — so the day photo actually reaches its page's edge and covers
 * that page's header/footer band instead of sitting as a plain contained
 * banner.
 */
function buildDayImageFigure(dayNumber: number, imageUrl: string, position: DayImagePosition): string {
  const bleedClass = position === 'bottom' ? 'pdf-bleed-bottom' : 'pdf-bleed-top';
  return `<figure class="day-photo-row ${bleedClass}" data-day-photo="${dayNumber}" contenteditable="false"><img class="day-photo-img" src="${escapeHtml(imageUrl)}" alt="Day ${dayNumber} photo"></figure>`;
}

// Alternates where a day's photo sits within its section — matching the
// sample template's own pattern of a full-bleed photo either sitting right
// under a heading (top of that section) or as the last thing before the
// next section starts (bottom) — never dumped in the exact same spot every
// time. Pure function of the day number, not stored anywhere, so it's
// stable across reloads/regenerates and never reshuffles already-placed
// content.
const DAY_IMAGE_POSITIONS = ['top', 'bottom'] as const;
type DayImagePosition = (typeof DAY_IMAGE_POSITIONS)[number];

function dayImagePosition(dayNumber: number): DayImagePosition {
  const n = Number.isFinite(dayNumber) && dayNumber > 0 ? dayNumber : 1;
  return DAY_IMAGE_POSITIONS[(n - 1) % DAY_IMAGE_POSITIONS.length];
}

/**
 * Removes any legacy auto-inserted per-day placeholder figure from
 * previously-generated/persisted body HTML. Real uploaded day photos are
 * always a "/static/..." (or now data:) URL; the placeholder was always
 * exactly this inline SVG data URI, so matching on that marker can never
 * accidentally strip a genuine photo — only ever the gray "Day photo" box.
 * Safe / a no-op on content that never had one.
 */
function stripDayPhotoPlaceholderFigures(html: string): string {
  if (!html || !html.includes('data-day-photo')) return html;
  return html.replace(
    /<figure[^>]*\bdata-day-photo=["']\d+["'][^>]*>(?:(?!<\/figure>)[\s\S])*?data:image\/svg\+xml[\s\S]*?<\/figure>/gi,
    '',
  );
}

/**
 * Upgrades an already-persisted per-day photo figure — saved before the
 * edge-to-edge bleed redesign, so it's still the plain
 * `class="day-photo-row"` buildDayImageFigure() used to emit before it
 * started adding a `pdf-bleed-top`/`pdf-bleed-bottom` modifier — to carry
 * that modifier now. Without this, an itinerary saved before that change
 * keeps downloading with its day photo as a plain contained banner
 * forever, even though every NEWLY generated day photo already gets the
 * bleed treatment. Mirrors upgradeDayPhotoFigures() in
 * ItineraryPdfEditor.tsx exactly, so the editor/live-preview and the
 * downloaded PDF upgrade the same stored HTML the same way. Matching only
 * the exact `class="day-photo-row"` (no extra classes yet) makes this
 * naturally idempotent — an already-upgraded figure's class attribute no
 * longer matches, so this is always safe to re-run on every download.
 */
function upgradeDayPhotoFigures(html: string): string {
  if (!html || !html.includes('data-day-photo')) return html;
  return html.replace(
    /<figure class="day-photo-row"( data-day-photo="(\d+)")/gi,
    (_match: string, attrs: string, dayNumberStr: string) => {
      const position = dayImagePosition(Number(dayNumberStr));
      return `<figure class="day-photo-row pdf-bleed-${position}"${attrs}`;
    },
  );
}

// Mirrors GALLERY_BLEED_SEQUENCE / galleryBleedVariantForSlot() in
// ItineraryPdfEditor.tsx exactly — used only by upgradeGalleryPhotoFigures()
// below to recompute which variant a given gallery slot originally got, for
// figures that never got to keep their pdf-bleed-* class in the first place
// (see that function's doc comment). 3-step top/bottom/center rotation:
// slot 1 top, slot 2 bottom, slot 3 center, slot 4 top again, and so on.
// MUST stay numerically identical to the frontend copy or a slot's bleed
// edge could flip between the live preview and the downloaded PDF.
const GALLERY_BLEED_SEQUENCE = ['top', 'bottom', 'center'] as const;
function galleryBleedVariantForSlot(slotIndex: number): (typeof GALLERY_BLEED_SEQUENCE)[number] {
  return GALLERY_BLEED_SEQUENCE[(slotIndex - 1) % GALLERY_BLEED_SEQUENCE.length];
}

/**
 * Upgrades an already-persisted gallery photo figure that's missing its
 * `pdf-bleed-*` modifier — which, until the matching RichTextEditor.tsx fix,
 * was EVERY gallery figure ever saved, not just old ones.
 * buildGalleryImageFigureHtml() (ItineraryPdfEditor.tsx) always generated
 * the class, but CKEditor's GeneralHtmlSupport allow-list never included
 * `pdf-bleed-*` for `figure.gallery-photo-row`, so it was silently stripped
 * the first time the document ever round-tripped through the editor — the
 * gallery sizing class (gallery-photo-row--lg/md/sm) survived (it WAS
 * allow-listed), which is exactly why affected photos downloaded as
 * correctly-sized-but-flat banners: contained, padded on every side, never
 * reaching a page edge, never covering a header/footer logo, no matter how
 * correct this file's own bleed CSS was — the class it keys off of just
 * wasn't in the saved HTML. Mirrors upgradeGalleryPhotoFigures() in
 * ItineraryPdfEditor.tsx exactly (same galleryBleedVariantForSlot mapping,
 * from the same `data-gallery-photo` slot number already stored on the
 * figure), so the live preview and the downloaded PDF upgrade the same
 * stored HTML the same way. Matches `pdf-bleed-` in the figure's own class
 * attribute (not just anywhere in `html`), so this is naturally idempotent —
 * always safe to re-run on every download.
 */
function upgradeGalleryPhotoFigures(html: string): string {
  if (!html || !html.includes('data-gallery-photo')) return html;
  return html.replace(
    /<figure class="([^"]*\bgallery-photo-row\b[^"]*)"( data-gallery-photo="(\d+)")/gi,
    (match: string, classAttr: string, attrs: string, slotStr: string) => {
      // Page-aware layout figures (galleryPagePlanner.ts on the frontend) must never get a bleed class.
      if (/\bgallery-photo-row--layout\b/.test(classAttr)) return match;
      if (/\bpdf-bleed-(top|bottom|center)\b/.test(classAttr)) return match;
      const variant = galleryBleedVariantForSlot(Number(slotStr));
      return `<figure class="${classAttr} pdf-bleed-${variant}"${attrs}`;
    },
  );
}

/** dayNumber -> imageUrl, for the single (per addImage's replace-on-upload
 *  behavior — see ItineraryService#addImage) photo attached to that day.
 *  Ignores `dayNumber: null` (the cover) and the legacy `dayNumber: 0`
 *  sentinel (old free-floating inline content images — see
 *  ItineraryPdfImage's doc comment) — neither is a real day. */
function dayImageMap(images: Pick<ItineraryPdfImage, 'dayNumber' | 'imageUrl'>[]): Map<number, string> {
  const map = new Map<number, string>();
  for (const img of images) {
    if (img.dayNumber != null && img.dayNumber > 0) map.set(img.dayNumber, img.imageUrl);
  }
  return map;
}

// ── Small helpers ─────────────────────────────────────────────────────────────

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ── Hyperlinks back into the app's own master-data records ──────────────────
// Same FRONTEND_URL convention auth.service.ts uses to build the
// reset-password/verify-email links — the base origin the Next.js frontend
// is actually served from, so a link clicked from the PDF lands on the
// correct environment (local/dev/uat/prod) instead of a hardcoded host.
const FRONTEND_BASE_URL = (process.env.FRONTEND_URL ?? 'http://localhost:3005').replace(/\/+$/, '');

function appUrl(path: string): string {
  return `${FRONTEND_BASE_URL}${path}`;
}

/**
 * Wraps a display name in a hyperlink back to its underlying master-data
 * record (vendor/service/itinerary edit page) when an id is available, so
 * office staff reading the PDF can click straight through to that hotel/
 * airline/transport/guide/permit/activity-supplier/itinerary record instead
 * of searching for it. Falls back to plain escaped text when there's no id
 * to link to (e.g. a day's generic "Activity" selection, which only
 * references the shared activity-type list, not a specific vendor/service
 * record with its own edit page).
 */
function linkedName(label: string | null | undefined, href: string | null | undefined): string {
  const text = escapeHtml(label);
  if (!text || !href) return text;
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
}

function vendorLink(vendorId: string | null | undefined): string | null {
  return vendorId ? appUrl(`/vendors/edit/${vendorId}`) : null;
}

function serviceLink(serviceId: string | null | undefined): string | null {
  return serviceId ? appUrl(`/services/edit/${serviceId}`) : null;
}

function itineraryLink(itineraryId: string | null | undefined): string | null {
  return itineraryId ? appUrl(`/itinerary/plan/${itineraryId}`) : null;
}

function fmtMoney(n: number, currency: string): string {
  return `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Whole-dollar version of fmtMoney — matches the Pricing page's green
 * "QUOTE {year}" row convention of showing no decimals (e.g. "$264", not
 * "$263.40"), but rounds UP (`Math.ceil`) rather than to the nearest dollar
 * so a fractional-cent total (e.g. USD 199.20) is never displayed a dollar
 * lower than what it actually costs — quoting under the real price on the
 * PDF undercharges the client. Used for the "QUOTES FOR LAND PACKAGE" PDF
 * section so the displayed figures never fall below the true computed cost.
 */
function fmtMoneyRounded(n: number, currency: string): string {
  return `${currency} ${Math.ceil(Number(n) || 0).toLocaleString()}`;
}

/**
 * Land-package rows ("01 Paying Pax Group … per person"): the Pricing sheet's
 * green "Total" row shows `Math.round(total)` (e.g. "$264"), and the PDF must
 * print exactly that number — so this rounds to the nearest dollar like the
 * sheet, instead of fmtMoneyRounded's round-up (which would show $265 for a
 * sheet total of $264.4).
 */
function fmtMoneyWhole(n: number, currency: string): string {
  return `${currency} ${Math.round(Number(n) || 0).toLocaleString()}`;
}

function fmtValidityDate(d: string | null | undefined): string {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '';
  const day = dt.getDate();
  const suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
  const monthYear = dt.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  return `${String(day).padStart(2, '0')}${suffix} ${monthYear}`;
}

interface ResolvedDescriptions {
  vendorById: Map<string, Vendor>;
  serviceById: Map<string, Service>;
  activityById: Map<string, Activity>;
}

function roomTypeDescription(vendor: Vendor | undefined, roomTypeName: string | undefined): string | null {
  if (!vendor) return null;
  const custom = roomTypeName
    ? vendor.customRoomTypes?.find((r) => r.roomName === roomTypeName)
    : undefined;
  if (custom?.description) return custom.description;
  return vendor.description ?? null;
}

function transportDescription(service: Service | undefined, vehicleTypeId?: string | null): string | null {
  if (!service?.transportVendorRates?.length) return null;
  const match = vehicleTypeId
    ? service.transportVendorRates.find((r) => r.vehicleTypeId === vehicleTypeId)
    : undefined;
  return (match ?? service.transportVendorRates[0])?.description ?? null;
}

function permitDescription(service: Service | undefined, permitName?: string | null): string | null {
  if (!service?.permitRates?.length) return null;
  const match = permitName
    ? service.permitRates.find((r) => r.name === permitName)
    : undefined;
  return (match ?? service.permitRates[0])?.shortDescription ?? null;
}

function guideDescription(service: Service | undefined): string | null {
  return service?.notes ?? null;
}

function activityDescription(activity: Activity | undefined): string | null {
  return activity?.description ?? null;
}

function airlineDescription(service: Service | undefined, vendor: Vendor | undefined): string | null {
  return service?.notes ?? vendor?.description ?? null;
}

function activitySupplierDescription(vendor: Vendor | undefined, activityName?: string | null): string | null {
  if (!vendor?.activityVendorRates) return null;
  const match = activityName
    ? vendor.activityVendorRates.find((r) => r.name === activityName)
    : vendor.activityVendorRates[0];
  return match?.description ?? null;
}

/**
 * Activity NAMES of a day, for the "ACTIVITIES" column of the Day by Day Itinerary: the activities picked
 * from inventory (activity name), the activity suppliers (activity name, falling back to the vendor name)
 * and the custom items typed on the plan page — in the same order and with the same de-dupe as the plan
 * page's day accordion (see buildDayItemTitles). Hotels, transport, guides, permits and airlines are not
 * activities and are left out.
 */
function buildDayActivityNames(day: any): string[] {
  const clean = (v: unknown): string => String(v ?? '').replace(/\r/g, '').trim();
  const items: { id: string; title: string }[] = [];
  const add = (id: string, title: unknown) => {
    const t = clean(title);
    if (t) items.push({ id, title: t });
  };

  for (const ac of (day?.activitySelections ?? []) as any[]) {
    if (!ac?.activityId) continue;
    add(ac._instanceKey ? `ac-${ac._instanceKey}` : `ac-${ac.activityId}`, ac.activityName);
  }
  for (const sup of (day?.activitySupplierSelections ?? []) as any[]) {
    if (!sup?.vendorId) continue;
    if (sup._isPartnerInbound === true) continue; // partner inbound is a commercial line, not an activity
    const id = sup._instanceKey
      ? `as-${sup._instanceKey}`
      : sup._rateKey != null
        ? `as-${sup.vendorId}-${sup._rateKey}`
        : `as-${sup.vendorId}`;
    add(id, sup.activityName || sup.vendorName);
  }

  const savedOrder: string[] | null | undefined = day?._itemOrder;
  let ordered = items;
  if (savedOrder && savedOrder.length > 0) {
    const orderMap = new Map(savedOrder.map((id, idx) => [id, idx]));
    ordered = [...items].sort((a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999));
  }
  const seen = new Set<string>();
  const out: string[] = [];

  // Custom items typed on the plan page (day.activities) come first.
  for (const a of (day?.activities ?? []) as any[]) {
    if (a?.type && a.type !== 'custom') continue;
    const t = clean(a?.title);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  const seenIds = new Set<string>();
  for (const it of ordered) {
    if (seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    if (seen.has(it.title)) continue;
    seen.add(it.title);
    out.push(it.title);
  }
  return out;
}

/** Distinct hotel names picked on a day (the ACCOMMODATION column of the Day by Day Itinerary). */
function dayHotelNames(day: any): string[] {
  return [...new Set(((day?.hotelSelections ?? []) as any[]).map((h) => String(h?.vendorName ?? '').trim()).filter(Boolean))];
}

/**
 * Built-in text for a day's three paragraphs, used only when the AI step is unavailable for that day (no
 * ChatGPT key, call failed, or the answer was not three paragraphs of a usable length). Takes the first
 * ~150 words of the day's item descriptions, by whole sentences, and spreads them over three paragraphs.
 * Returns fewer than three paragraphs only when the descriptions hold fewer than three sentences, and
 * none when the day has no description at all.
 */
function fallbackDayNarrative(details: string[]): string[] {
  const text = details.join(' ').replace(/\s+/g, ' ').trim();
  const sentences = (text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? []).map((x) => x.trim()).filter(Boolean);
  const picked: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const n = sentence.split(/\s+/).length;
    if (picked.length && words + n > 150) break;
    picked.push(sentence);
    words += n;
  }
  if (!picked.length) return [];
  // Three paragraphs of about equal length: a paragraph is closed where it lands closest to a third of the words,
  // always leaving at least one sentence for every paragraph still to come.
  const groups = Math.min(3, picked.length);
  const target = words / groups;
  const out: string[] = [];
  let current: string[] = [];
  let currentWords = 0;
  picked.forEach((sentence, i) => {
    current.push(sentence);
    currentWords += sentence.split(/\s+/).length;
    const sentencesLeft = picked.length - i - 1;
    const groupsLeft = groups - out.length - 1;
    const nextWords = sentencesLeft > 0 ? picked[i + 1].split(/\s+/).length : 0;
    const closerToStop = currentWords + nextWords - target > target - currentWords;
    if (out.length < groups - 1 && (closerToStop || sentencesLeft === groupsLeft)) {
      out.push(current.join(' '));
      current = [];
      currentWords = 0;
    }
  });
  if (current.length) out.push(current.join(' '));
  return out;
}

/** Date of a day as "16 May 2027" from a yyyy-MM-dd string ('' when missing / invalid). */
function formatIsoDayDate(iso: string | null | undefined): string {
  const d = parseIsoDateUtc(iso);
  return d ? `${d.getUTCDate()} ${MONTHS_SHORT_TITLE[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
}

/** Extra input for the Day by Day Itinerary section of the Descriptive Itinerary. */
interface DayByDayOptions {
  /** Date of each day (yyyy-MM-dd) — only the booking PDF page passes this; without it no date is shown. */
  dayDatesIso?: Map<number, string | null>;
  /** The AI-written three paragraphs per day (ItineraryAiService.generateDayNarratives). */
  narratives?: Map<number, string[]>;
}

/**
 * The day accordion's TITLE (the name shown on the day's header on the plan / booking page, e.g.
 * "Kathmandu"). A leading "Day 1:" style prefix is dropped because the DAY column already shows the
 * number. Returns '' when the day has no title.
 */
function dayAccordionTitle(rawTitle: unknown): string {
  return String(rawTitle ?? '').replace(/^\s*day\s*\d+\s*[:\-–—]?\s*/i, '').trim();
}

/**
 * Pick-up time(s) of a day's transport, read from each transport line's Service record
 * (Service.pickupTime, "HH:mm", set on the service's add / edit page). Only transport lines that point
 * at a service with a valid time count; duplicates are dropped, plan order kept. Empty = nothing to show.
 */
function dayTransportPickupTimes(day: any, serviceById: Map<string, Service> | undefined): string[] {
  if (!serviceById) return [];
  const out: string[] = [];
  for (const t of (day?.transportSelections ?? []) as any[]) {
    const id = t?.serviceId;
    if (!id) continue;
    // A pick-up time amended on a BOOKING's transport line (set by the booking PDF engine) beats the service's default.
    const amended = String(t?._pickupTimeOverride ?? '').trim();
    const time = amended || String((serviceById.get(id) as any)?.pickupTime ?? '').trim();
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(time) && !out.includes(time)) out.push(time);
  }
  return out;
}

/**
 * Flight number of every flight (airline line) planned on a day, in plan order — "TBC" for a flight whose number
 * has not been entered yet. Empty when the day has no flight. Used for the flight lines at the end of a day in the
 * Client and Descriptive Itinerary (the flight leaves and lands on the day's own date).
 */
function dayFlightNumbers(day: any): string[] {
  return ((day?.airlineSelections ?? []) as any[])
    .filter((a) => a?.vendorId)
    .map((a) => String(a?.flightNumber ?? '').replace(/\s+/g, ' ').trim() || 'TBC');
}

/**
 * Every item planned on a day (hotel, transport, airline, guide, permit,
 * activity, activity supplier, plus custom items typed in on the plan page),
 * as the plain-text DESCRIPTION of that item — in the same order the plan
 * page shows them (_itemOrder). Descriptions come from the item's own record:
 *   hotel / activity supplier / (airline vendor) → vendors module
 *   transport / guide / permit / airline         → services module
 *   activity                                     → inventory activities
 * falling back to the description snapshot stored on the selection. The day
 * accordion TITLE is never used. Items without any description are skipped
 * (a custom item with no description falls back to its own title, since that
 * is all it has).
 */
function buildDayItemDescriptions(day: any, resolved: ResolvedDescriptions | null): string[] {
  const vendors = resolved?.vendorById;
  const services = resolved?.serviceById;
  const activities = resolved?.activityById;
  const clean = (v: unknown): string => String(v ?? '').replace(/\r/g, '').trim();
  const items: { id: string; description: string }[] = [];
  const add = (id: string, description: unknown) => {
    const d = clean(description);
    if (d) items.push({ id, description: d });
  };

  for (const h of (day?.hotelSelections ?? []) as any[]) {
    if (!h?.vendorId) continue;
    const vendor = vendors?.get(h.vendorId);
    const roomNames: string[] = [
      ...((h.rooms ?? []) as any[]).map((r) => r?.roomTypeName),
      ...(((h._assignedRoomTypes ?? h._assignedRooms ?? []) as any[]).map((r) => r?.roomTypeName)),
    ].filter(Boolean);
    let desc: string | null = null;
    for (const name of roomNames) {
      const custom = vendor?.customRoomTypes?.find((r) => r.roomName === name)?.description;
      if (custom && clean(custom)) { desc = custom; break; }
    }
    add(h._instanceKey ? `h-${h._instanceKey}` : `h-${h.vendorId}`, desc ?? vendor?.description);
  }

  for (const t of (day?.transportSelections ?? []) as any[]) {
    if (!t?.vendorId) continue;
    const service = t.serviceId ? services?.get(t.serviceId) : undefined;
    add(
      t._instanceKey ? `t-${t._instanceKey}` : `t-${t.vendorId}`,
      transportDescription(service, t.vehicleTypeId) ?? t.description,
    );
  }

  for (const a of (day?.airlineSelections ?? []) as any[]) {
    if (!a?.vendorId) continue;
    const service = a.serviceId ? services?.get(a.serviceId) : undefined;
    add(a._instanceKey ? `a-${a._instanceKey}` : `a-${a.vendorId}`, airlineDescription(service, vendors?.get(a.vendorId)));
  }

  for (const g of (day?.guideSelections ?? []) as any[]) {
    if (!g?.serviceId) continue;
    add(
      g._instanceKey ? `g-${g._instanceKey}` : `g-${g.serviceId}`,
      guideDescription(services?.get(g.serviceId)) ?? g.shortDescription,
    );
  }

  for (const p of (day?.permitSelections ?? []) as any[]) {
    if (!p?.serviceId) continue;
    add(
      p._instanceKey ? `p-${p._instanceKey}` : `p-${p.serviceId}`,
      permitDescription(services?.get(p.serviceId), p.permitName) ?? p.shortDescription,
    );
  }

  for (const ac of (day?.activitySelections ?? []) as any[]) {
    if (!ac?.activityId) continue;
    add(
      ac._instanceKey ? `ac-${ac._instanceKey}` : `ac-${ac.activityId}`,
      activityDescription(activities?.get(ac.activityId)) ?? ac.description,
    );
  }

  for (const sup of (day?.activitySupplierSelections ?? []) as any[]) {
    if (!sup?.vendorId) continue;
    if (sup._isPartnerInbound === true) continue; // partner inbound is a commercial line, not an activity
    const id = sup._instanceKey
      ? `as-${sup._instanceKey}`
      : sup._rateKey != null
        ? `as-${sup.vendorId}-${sup._rateKey}`
        : `as-${sup.vendorId}`;
    add(id, activitySupplierDescription(vendors?.get(sup.vendorId), sup.activityName));
  }

  // Same manual drag-order and de-dupe as the plan page's day accordion.
  const savedOrder: string[] | null | undefined = day?._itemOrder;
  let ordered = items;
  if (savedOrder && savedOrder.length > 0) {
    const orderMap = new Map(savedOrder.map((id, idx) => [id, idx]));
    ordered = [...items].sort((a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999));
  }
  const seen = new Set<string>();
  const out: string[] = [];

  // Custom items typed on the plan page (day.activities) come first.
  for (const a of (day?.activities ?? []) as any[]) {
    if (a?.type && a.type !== 'custom') continue;
    const d = clean(a?.description) || clean(a?.title);
    if (d && !seen.has(d)) { seen.add(d); out.push(d); }
  }
  const seenIds = new Set<string>();
  for (const it of ordered) {
    if (seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    if (seen.has(it.description)) continue;
    seen.add(it.description);
    out.push(it.description);
  }
  return out;
}

/**
 * Same items, same order and same de-dupe as buildDayItemDescriptions(), but as the item's TITLE (the
 * name the plan page's day accordion shows for it) instead of its description. Used by the Client
 * Itinerary's "Activity of the day:" line. Activity suppliers show their activity name (falling back
 * to the vendor name); custom items typed on the plan page come first, exactly as in the description list.
 */
function buildDayItemTitles(day: any): string[] {
  const clean = (v: unknown): string => String(v ?? '').replace(/\r/g, '').trim();
  const items: { id: string; title: string }[] = [];
  const add = (id: string, title: unknown) => {
    const t = clean(title);
    if (t) items.push({ id, title: t });
  };

  for (const h of (day?.hotelSelections ?? []) as any[]) {
    if (!h?.vendorId) continue;
    add(h._instanceKey ? `h-${h._instanceKey}` : `h-${h.vendorId}`, h.vendorName);
  }
  for (const t of (day?.transportSelections ?? []) as any[]) {
    if (!t?.vendorId) continue;
    add(t._instanceKey ? `t-${t._instanceKey}` : `t-${t.vendorId}`, t.vendorName);
  }
  for (const a of (day?.airlineSelections ?? []) as any[]) {
    if (!a?.vendorId) continue;
    add(a._instanceKey ? `a-${a._instanceKey}` : `a-${a.vendorId}`, a.vendorName);
  }
  for (const g of (day?.guideSelections ?? []) as any[]) {
    if (!g?.serviceId) continue;
    add(g._instanceKey ? `g-${g._instanceKey}` : `g-${g.serviceId}`, g.serviceName);
  }
  for (const p of (day?.permitSelections ?? []) as any[]) {
    if (!p?.serviceId) continue;
    add(p._instanceKey ? `p-${p._instanceKey}` : `p-${p.serviceId}`, p.serviceName);
  }
  for (const ac of (day?.activitySelections ?? []) as any[]) {
    if (!ac?.activityId) continue;
    add(ac._instanceKey ? `ac-${ac._instanceKey}` : `ac-${ac.activityId}`, ac.activityName);
  }
  for (const sup of (day?.activitySupplierSelections ?? []) as any[]) {
    if (!sup?.vendorId) continue;
    if (sup._isPartnerInbound === true) continue; // partner inbound is a commercial line, not an activity
    const id = sup._instanceKey
      ? `as-${sup._instanceKey}`
      : sup._rateKey != null
        ? `as-${sup.vendorId}-${sup._rateKey}`
        : `as-${sup.vendorId}`;
    add(id, sup.activityName || sup.vendorName);
  }

  const savedOrder: string[] | null | undefined = day?._itemOrder;
  let ordered = items;
  if (savedOrder && savedOrder.length > 0) {
    const orderMap = new Map(savedOrder.map((id, idx) => [id, idx]));
    ordered = [...items].sort((a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999));
  }
  const seen = new Set<string>();
  const out: string[] = [];

  // Custom items typed on the plan page (day.activities) come first.
  for (const a of (day?.activities ?? []) as any[]) {
    if (a?.type && a.type !== 'custom') continue;
    const t = clean(a?.title);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }
  const seenIds = new Set<string>();
  for (const it of ordered) {
    if (seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    if (seen.has(it.title)) continue;
    seen.add(it.title);
    out.push(it.title);
  }
  return out;
}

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

function deriveDestinationList(days: any[]): string[] {
  const route = deriveRoute(days);
  return route ? route.split(' - ').filter(Boolean) : [];
}

/**
 * First vendorId seen for each distinct hotel/homestay name across every
 * day's hotelSelections — lets accommodation names that show up outside a
 * specific day block (the nights table, the Accommodation section's
 * dedupe-by-name list) still resolve back to the right vendor record for
 * linkedName(), since those spots only ever had the plain name string to
 * work with, not the selection row itself.
 */
function hotelVendorIdByName(days: any[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const day of days) {
    for (const h of day.hotelSelections ?? []) {
      if (h.vendorName && h.vendorId && !map.has(h.vendorName)) map.set(h.vendorName, h.vendorId);
    }
  }
  return map;
}

function splitDestinationSegments(destinations: string[]): string[] {
  const out: string[] = [];
  for (const d of destinations) {
    for (const part of d.split('-').map((p) => p.trim()).filter(Boolean)) {
      if (out[out.length - 1] !== part) out.push(part);
    }
  }
  return out;
}

const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function parseIsoDateUtc(d: string | null | undefined): Date | null {
  if (!d) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/**
 * Cover-page date line, e.g. "16 – 26 MAY 2027" (same month),
 * "28 MAY – 06 JUN 2027" (different months) or
 * "28 DEC 2026 – 06 JAN 2027" (different years). Uses the itinerary's own
 * start/end dates; when only a start date is set the end is derived from the
 * day count. Returns '' when there is no start date, so the cover simply omits
 * the line instead of printing a placeholder.
 */
export function buildCoverDateLine(itinerary: Pick<Itinerary, 'startDate' | 'endDate'> & { days?: any[] | null }): string {
  const start = parseIsoDateUtc(itinerary.startDate);
  if (!start) return '';
  let end = parseIsoDateUtc(itinerary.endDate);
  if (!end) {
    const dayCount = itinerary.days?.length ?? 0;
    end = dayCount > 1 ? new Date(start.getTime() + (dayCount - 1) * 86_400_000) : start;
  }
  const dd = (d: Date) => String(d.getUTCDate()).padStart(2, '0');
  const mon = (d: Date) => MONTHS_UPPER[d.getUTCMonth()];
  const yr = (d: Date) => d.getUTCFullYear();
  if (start.getTime() === end.getTime()) return `${dd(start)} ${mon(start)} ${yr(start)}`;
  if (yr(start) !== yr(end)) return `${dd(start)} ${mon(start)} ${yr(start)} – ${dd(end)} ${mon(end)} ${yr(end)}`;
  if (start.getUTCMonth() !== end.getUTCMonth()) return `${dd(start)} ${mon(start)} – ${dd(end)} ${mon(end)} ${yr(end)}`;
  return `${dd(start)} – ${dd(end)} ${mon(end)} ${yr(end)}`;
}

/** Default cover subtitle: the trip's destinations joined with a middle dot,
 *  e.g. "Kathmandu · Chitwan · Pokhara". Empty when the days have no titles. */
export function buildDefaultCoverSubtitle(days: any[] | null | undefined): string {
  return splitDestinationSegments(deriveDestinationList(days ?? [])).join(' · ');
}

/** Default cover title: the itinerary's own title. */
export function buildDefaultCoverTitle(itinerary: Pick<Itinerary, 'title'>): string {
  return (itinerary.title ?? '').trim();
}

const MONTHS_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Cover proposal dates, e.g. "03 Dec 2026". Accepts a plain YYYY-MM-DD string
 * (the proposal-validity date column — no timezone shift) or a timestamp
 * (createdAt — shown as the calendar day in Nepal, where the office works,
 * so a late-evening itinerary doesn't land on the previous day). '' when empty
 * or unparseable.
 */
export function buildProposalDateLabel(d: Date | string | null | undefined): string {
  if (!d) return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const iso = parseIsoDateUtc(d);
    return iso ? `${String(iso.getUTCDate()).padStart(2, '0')} ${MONTHS_TITLE[iso.getUTCMonth()]} ${iso.getUTCFullYear()}` : '';
  }
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(date);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  const month = Number(get('month'));
  return `${get('day')} ${MONTHS_TITLE[month - 1] ?? ''} ${get('year')}`.trim();
}

function isHomestay(accommodationName: string): boolean {
  return /homestay|\bch\b/i.test(accommodationName);
}

const MONTHS_SHORT_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Calendar date of a given plan day, e.g. "16 May 2027" — the itinerary's
 *  start date plus (dayNumber - 1). '' when the itinerary has no start date. */
function formatDayDate(startDate: string | null | undefined, dayNumber: number): string {
  const start = parseIsoDateUtc(startDate);
  if (!start || !Number.isFinite(dayNumber)) return '';
  const d = new Date(start.getTime() + (dayNumber - 1) * 86_400_000);
  return `${d.getUTCDate()} ${MONTHS_SHORT_TITLE[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Escaped text with http(s) links turned into anchors (same <a> attributes as linkedName). */
function linkifyEscaped(escaped: string): string {
  return escaped.replace(/(https?:\/\/[^\s<]+)/g, (m) => {
    const trail = (m.match(/[.,;:!?)]+$/) ?? [''])[0];
    const url = trail ? m.slice(0, -trail.length) : m;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trail}`;
  });
}

/** Plain text -> one <p> per line (escaped, links clickable). */
function textToLinkedParagraphsHtml(text: string | null | undefined): string {
  return String(text ?? '')
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${linkifyEscaped(escapeHtml(l))}</p>`)
    .join('');
}

/** "08/Mar/2028" — the plan day's calendar date, '' when the itinerary has no start date. */
function formatDayDateSlashed(startDate: string | null | undefined, dayNumber: number): string {
  const start = parseIsoDateUtc(startDate);
  if (!start || !Number.isFinite(dayNumber)) return '';
  const d = new Date(start.getTime() + (dayNumber - 1) * 86_400_000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${MONTHS_SHORT_TITLE[d.getUTCMonth()]}/${d.getUTCFullYear()}`;
}

/** Selected rooms of a hotel line (same sources the costing sheet reads). */
function hotelHasSelectedRooms(h: any): boolean {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  if (Array.isArray(explicit)) return explicit.length > 0;
  return Array.isArray(h?.rooms) && h.rooms.length > 0;
}

/** Room category = the vendor's room inventory the stay was picked from (selected one, else the first). '' when no rooms are selected. */
function hotelRoomCategory(h: any): string {
  if (!hotelHasSelectedRooms(h)) return '';
  const inventory: any[] = Array.isArray(h?.hotelInventory) ? h.hotelInventory : [];
  const name = h?.selectedInventoryName || inventory[0]?.name;
  return name ? String(name).trim() : '';
}

/** Meals the office actually selected on a hotel line: ticked meals/extras + chosen meal packages. Empty = no meals. */
function hotelSelectedMeals(h: any): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    const t = String(v ?? '').trim();
    if (t && !out.includes(t)) out.push(t);
  };
  const selectedIds: string[] = h?._selectedMealExtraIds ?? [];
  for (const m of (h?._vendorMealExtras ?? []) as any[]) {
    if (selectedIds.includes(m?.id ?? m?.name)) add(m?.name);
  }
  for (const pkg of (h?._assignedPackages ?? []) as any[]) {
    if (pkg?.selectedPricingRowIds?.length > 0 && pkg?.pricingRows?.length > 0) add(pkg?.packageName);
  }
  return out;
}

interface StayRow {
  name: string;
  vendorId: string | undefined;
  destinations: string[];
  nights: number;
}

/**
 * Every distinct hotel/homestay on the plan page, in the order it first
 * appears. Nights are counted with the same rules as deriveNightsTable()
 * (last day is checkout so it adds no night; a day with no hotel carries the
 * previous day's stay forward; first hotel of a day is the night's stay).
 * Any further hotel picked on a day (second hotel, checkout-day hotel) is
 * still listed — with 0 nights — so NO hotel on the plan page is dropped.
 */
function collectStays(days: any[]): StayRow[] {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const idByName = hotelVendorIdByName(sorted);
  const byName = new Map<string, StayRow>();
  const touch = (name: string, destination: string): StayRow => {
    let row = byName.get(name);
    if (!row) {
      row = { name, vendorId: idByName.get(name), destinations: [], nights: 0 };
      byName.set(name, row);
    }
    if (destination && !row.destinations.includes(destination)) row.destinations.push(destination);
    return row;
  };

  let last: string | null = null;
  for (const day of sorted.slice(0, -1)) {
    const name: string | null = day.hotelSelections?.[0]?.vendorName ?? last;
    if (!name) continue;
    last = name;
    touch(name, (day.title ?? '').trim()).nights += 1;
  }
  for (const day of sorted) {
    for (const h of day.hotelSelections ?? []) {
      if (h?.vendorName) touch(h.vendorName, (day.title ?? '').trim());
    }
  }
  return [...byName.values()];
}

// ── "Namaste from Nepal" intro page ─────────────────────────────────────────
// Copied from the Beyond the Triangle sample dossier (page 2) and laid out
// the same way: big title, two justified columns, an orange drop-cap and the
// group photo running the full page width underneath both columns. Layout lives in the
// `.chn-namaste*` rules in bodyStyles() here AND in public/pdf-assets/
// pdf-body-print.css (live preview); the class names are allow-listed in
// RichTextEditor.tsx so the editor does not strip them.
const NAMASTE_PHOTO_SRC = '/pdf-assets/namaste-photo.jpg';
const NAMASTE_PHOTO = () => assetDataUri('namaste-photo.jpg', 'image/jpeg');
// Legacy built-in Trip Summary side photo. New bodies carry the generated route map there instead (see
// buildRouteMapSrc); this path is only resolved so bodies saved before the route map still render their photo.
const SUMMARY_PHOTO_TALL_SRC = '/pdf-assets/summary-photo-tall.jpg';
const SUMMARY_PHOTO_TALL = () => assetDataUri('summary-photo-tall.jpg', 'image/jpeg');

/** Transparent 1x1 GIF — the placeholder src older generated bodies used for hidden section photo frames
 *  (class chn-photo-off). New bodies ship the built-in default photos instead; the Edit PDF editor
 *  (applySectionPhotosToHtml in ItineraryPdfEditor.tsx) puts the default back into any old frame that still has this. */
const PHOTO_OFF_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const WHY_PHOTO_SRCS = ['/pdf-assets/why-photo-1.jpg', '/pdf-assets/why-photo-2.jpg', '/pdf-assets/why-photo-3.jpg'];
const WHY_PHOTO_FILES = ['why-photo-1.jpg', 'why-photo-2.jpg', 'why-photo-3.jpg'];

/** Trip Highlights fallback — used only when the AI step is unavailable (no ChatGPT key, call
 *  failed, or the output was not exactly five titles). Takes the plan's own day accordion titles
 *  (then, if there are fewer than five, the activity titles), de-duplicated, and spreads five of
 *  them evenly across the trip. Returns fewer than five only when the plan itself has fewer. */
function fallbackHighlightTitles(sortedDays: any[], count = 5): string[] {
  const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  const pool: string[] = [];
  const add = (v: unknown) => {
    const t = clean(v);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) return;
    seen.add(key);
    pool.push(t);
  };
  sortedDays.forEach((d) => add(d?.title));
  if (pool.length < count) {
    sortedDays.forEach((d) => ((d?.activities as any[]) ?? []).forEach((a) => add(a?.title)));
  }
  if (pool.length <= count) return pool;
  return Array.from({ length: count }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (count - 1))]);
}

/** Trip Highlights blocks — one title-only block per highlight title. The titles are written by
 *  ItineraryAiService.generateTripHighlights() from every day accordion title and its items
 *  (fallbackHighlightTitles() when the AI step is unavailable). No description text is rendered. */
function buildHighlightBlocksHtml(titles: string[]): string {
  return titles
    .map((t) => String(t ?? '').trim())
    .filter(Boolean)
    .map((title) => `<div class="chn-highlight"><h3 class="chn-highlight-title">${escapeHtml(title)}</h3></div>`)
    .join('');
}


/**
 * Section photo slots (Namaste, Trip Summary, Trip Highlights, Why travel with us) that nobody uploaded a
 * picture for still hold the editor's "Click to upload image" placeholder. In the PDF that placeholder is
 * invisible but its frame kept its size, leaving a blank gap. Here every <figure> that only holds that
 * placeholder gets the existing `chn-photo-off` class, so the print CSS hides the frame and lets the
 * section's text reflow into the freed space (the same rules the "Hide image" toggle already uses).
 * Frames with a real picture are never touched. Render-time only — the stored body keeps the placeholder.
 */
function markEmptyPhotoFramesOff(html: string): string {
  if (!html || !html.includes('chn-upload-placeholder')) return html;
  return html.replace(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/gi, (whole, attrs: string, inner: string) => {
    if (!/<img\b[^>]*chn-upload-placeholder/i.test(inner)) return whole;
    if (/\bchn-photo-off\b/.test(attrs)) return whole;
    if (/\bclass\s*=\s*"/i.test(attrs)) {
      return `<figure${attrs.replace(/\bclass\s*=\s*"([^"]*)"/i, (_m, c: string) => `class="${c} chn-photo-off"`)}>${inner}</figure>`;
    }
    return `<figure class="chn-photo-off"${attrs}>${inner}</figure>`;
  });
}

/** The Trip Summary's wide bottom photo and the Trip Highlights photo band no longer exist. Bodies saved before
 *  that still hold them, so they are removed here at render time (the stored body is left as it is). */
function stripRemovedSectionPhotos(html: string): string {
  if (!html) return html;
  let out = html;
  if (out.includes('chn-summary-photo-wide')) {
    out = out.replace(/<figure\b[^>]*\bchn-summary-photo-wide\b[^>]*>[\s\S]*?<\/figure>/gi, '');
  }
  if (out.includes('chn-highlights-photos')) {
    out = out.replace(/<div\b[^>]*\bchn-highlights-photos\b[^>]*>[\s\S]*?<\/div>/gi, '');
  }
  // Older Trip Overview gap block: two built-in photos side by side (replaced by one upload frame).
  if (out.includes('chn-ov-gap-photo-left')) {
    out = out.replace(/<div\b[^>]*\bchn-ov-gap\b[^>]*>[\s\S]*?<\/figure>\s*<figure\b[\s\S]*?<\/figure>\s*<\/div>/gi, '');
  }
  return out;
}

/** Swaps the frontend-relative paths of the built-in section photos (intro +
 *  trip summary) for inline data URIs at render time, same idea as the
 *  weather graphic — the stored body only ever holds the short path. */
function resolveNamastePhotoForRender(html: string): string {
  let out = stripRemovedSectionPhotos(html);
  if (out.includes(NAMASTE_PHOTO_SRC)) out = out.split(NAMASTE_PHOTO_SRC).join(NAMASTE_PHOTO());
  if (out.includes(SUMMARY_PHOTO_TALL_SRC)) out = out.split(SUMMARY_PHOTO_TALL_SRC).join(SUMMARY_PHOTO_TALL());
  WHY_PHOTO_SRCS.forEach((src, i) => {
    if (out.includes(src)) out = out.split(src).join(assetDataUri(WHY_PHOTO_FILES[i], 'image/jpeg'));
  });
  PARTNER_LOGO_FILES.forEach((file) => {
    const src = PARTNER_LOGO_SRC(file);
    if (out.includes(src)) out = out.split(src).join(assetDataUri(file, 'image/png'));
  });
  return out;
}

/** Turns AI-written plain text into the intro's HTML: escapes it, then restores the page's links, bold figures and underlined awards (first occurrence of each). */
function decorateNamasteText(text: string): string {
  let h = escapeHtml(text);
  const once = (phrase: string, wrap: (m: string) => string) => {
    const e = escapeHtml(phrase);
    if (h.includes(e)) h = h.replace(e, () => wrap(e));
  };
  once('Community Homestay Network (CHN)', (m) => `<a href="https://communityhomestay.com">${m}</a>`);
  once('51 community homestays', (m) => `<strong>${m}</strong>`);
  once('95 immersive cultural experiences', (m) => `<strong>${m}</strong>`);
  once('408 households', (m) => `<strong>${m}</strong>`);
  once('2,000 community members', (m) => `<strong>${m}</strong>`);
  once('Global Good Awards', (m) => `<span class="chn-link">${m}</span>`);
  once('IWTFF Awards', (m) => `<span class="chn-link">${m}</span>`);
  once('Arival Spotlight Award', (m) => `<a href="https://arival.travel">${m}</a>`);
  once('BBC', (m) => `<a href="https://www.bbc.com">${m}</a>`);
  once('National Geographic', (m) => `<a href="https://www.nationalgeographic.com">${m}</a>`);
  once('The Guardian', (m) => `<a href="https://www.theguardian.com">${m}</a>`);
  h = h.replace(/\bTIME\b/, '<a href="https://time.com">TIME</a>');
  h = h.replace(/\bOutside\b/, '<a href="https://www.outsideonline.com">Outside</a>');
  once('Royal Mountain Travel', (m) => `<a href="https://royalmt.com.np">${m}</a>`);
  return h;
}

/** The countries the Namaste page can welcome the traveller to (the drop cap is the first letter: N / B / T). */
type NamasteCountry = 'Nepal' | 'Bhutan' | 'Tibet';

/**
 * Keyword fallback for the destination country — used only when the AI step is unavailable or gave no usable
 * answer. Counts place / region names across the title, destination and every day title + item; the country with
 * the most hits wins (ties and no hits → Nepal, the original default).
 */
function guessNamasteCountry(itinerary: Pick<Itinerary, 'title'> & { destination?: string | null }, sortedDays: any[]): NamasteCountry {
  const text = [
    itinerary.title,
    itinerary.destination,
    ...sortedDays.flatMap((d) => [d?.title, ...((d?.activities as any[]) ?? []).map((a) => a?.title)]),
  ]
    .map((v) => String(v ?? '').toLowerCase())
    .join(' | ');
  const score = (words: string[]) => words.reduce((n, w) => n + (text.match(new RegExp(`\\b${w}\\b`, 'g'))?.length ?? 0), 0);
  const nepal = score(['nepal', 'kathmandu', 'pokhara', 'chitwan', 'lumbini', 'bhaktapur', 'patan', 'nagarkot', 'annapurna', 'lukla', 'langtang', 'mustang', 'janakpur', 'bandipur', 'namche']);
  const bhutan = score(['bhutan', 'paro', 'thimphu', 'punakha', 'bumthang', 'phobjikha', 'wangdue', 'haa', 'trongsa', 'taktsang', 'dochula']);
  const tibet = score(['tibet', 'lhasa', 'shigatse', 'gyantse', 'namtso', 'tsedang', 'potala', 'jokhang', 'kyirong', 'zhangmu', 'kailash', 'gyirong']);
  if (bhutan > nepal && bhutan >= tibet) return 'Bhutan';
  if (tibet > nepal && tibet > bhutan) return 'Tibet';
  return 'Nepal';
}

function buildChnIntroHtml(
  _itinerary: Pick<Itinerary, 'title' | 'coverSubtitle'>,
  _sortedDays: any[],
  country: NamasteCountry = 'Nepal',
): string {
  // Fixed welcome text — only [Destination] changes with the trip's country (Nepal → N, Bhutan → B, Tibet → T drop cap).
  const dest = escapeHtml(country);
  const first = `${country} welcomes you with breathtaking scenery, rich traditions, and warm hospitality at every turn. At Royal Mountain Travel (RMT), we believe travel should leave a lasting, positive mark on the places and people it touches. Since 2005, we have planned journeys across Nepal, Tibet, and Bhutan, working closely with local suppliers, guides, and communities so that the benefits of tourism are shared fairly.`;
  const second = `Your itinerary has been put together with care, balancing well-known sights with quieter corners that many visitors may miss. Each day moves at an easy pace, with time to linger, explore and take in your surroundings. Your overall experience has been designed for its comfort,meaning, character and setting.`;
  const third = `From the moment you arrive until your final farewell, our team will be close at hand to make sure everything runs smoothly. Whether you need a change of plans, a quiet afternoon to rest, or a recommendation for a local café, we are always happy to help, so you can simply relax and enjoy your time here.`;
  const fourth = `We hope the pages that follow give you a sense of what lies ahead. We look forward to welcoming you to ${country} and sharing a journey you will remember for years to come.`;

  return `
  <div class="chn-namaste">
    <h2 class="chn-namaste-title">Namaste from <em>${dest}</em></h2>
    <div class="chn-namaste-cols">
      <div class="chn-namaste-col">
        <p><span class="chn-dropcap">${escapeHtml(first.charAt(0))}</span>${decorateNamasteText(first.slice(1))}</p>
        <p>${decorateNamasteText(second)}</p>
      </div>
      <div class="chn-namaste-col">
        <p>${decorateNamasteText(third)}</p>
        <p>${decorateNamasteText(fourth)}</p>
      </div>
    </div>
    <figure class="chn-namaste-photo"><img class="chn-namaste-img" src="${NAMASTE_PHOTO_SRC}" alt="CHN community hosts"></figure>
  </div>
`;
}

// "Why travel with us" — four points (i. Local Expertise … iv. Travel That Gives Back). Static; shared by the
// Descriptive and Client Itinerary. The first three rows carry the built-in photos (slots 6-8 in the Edit PDF
// editor); row iv is text only and uses the full width.
const WHY_TRAVEL_WITH_US_HTML = `
  <div class="chn-why">
  <h2 class="chn-why-title">Why travel <em>with us</em></h2>
  <div class="chn-why-row">
    <div class="chn-why-text"><h3 class="chn-why-heading">i. Local Expertise Across the Himalayas</h3><p>We have planned journeys across Nepal, Tibet and Bhutan since 2005, and our team lives and works in the places you will visit. This local knowledge shows in the small details: the best time to reach a viewpoint, a quiet teahouse away from the crowds, or a local festival happening along your route. We take care of permits, logistics and connections between destinations, so you can combine more than one country in a single, well-paced journey.</p></div>
    <figure class="chn-why-photo"><img class="chn-why-img" src="${WHY_PHOTO_SRCS[0]}" alt="Guest meeting a community host"></figure>
  </div>
  <div class="chn-why-row">
    <div class="chn-why-text"><h3 class="chn-why-heading">ii. Journeys Shaped Around You</h3><p>Every itinerary we curate begins with you. Working hand in hand with local artisans, hosts and partners, our product development team creates exclusive experiences that open doors few travellers get to walk through. Each experience is tried and refined on the ground long before it reaches your itinerary. The pace, the places and the moments in between are all shaped around what matters most to you, so the journey feels truly your own.</p></div>
    <figure class="chn-why-photo"><img class="chn-why-img" src="${WHY_PHOTO_SRCS[1]}" alt="Community women in traditional dress"></figure>
  </div>
  <div class="chn-why-row">
    <div class="chn-why-text"><h3 class="chn-why-heading">iii. Safe and Reliable Travel</h3><p>We don't hand your journey over to anyone else. With our own fleet and in-house guides, every road you travel and every step you take is in our care, so the journey you are promised is the journey you receive. Our road captains and guides bring the essential skills to keep you safe, from first aid to quick thinking when plans change. Licensed by the Government of Nepal and trained in leadership, our guides lead each day with quiet confidence, leaving you free to simply enjoy the journey.</p></div>
    <figure class="chn-why-photo"><img class="chn-why-img" src="${WHY_PHOTO_SRCS[2]}" alt="Community road captain with an electric vehicle"></figure>
  </div>
  <div class="chn-why-row">
    <div class="chn-why-text"><h3 class="chn-why-heading">iv. Travel That Gives Back</h3><p>When you travel with us, the benefits reach the people who make your journey possible. We work with locally owned hotels, community lodges and family homestays, many of them run by women, so that more of your spending stays in local hands. We also open up roles once reserved for men, such as tour leaders and road captains. This commitment has earned us the Travelife "Excellence in Sustainability" certification, and it guides how we plan every journey.</p></div>
  </div>
  </div>
`;

// "Additional Information" — copied from the Beyond the Triangle sample
// dossier (pages 14-15), i. Meals through vii. Visas. Static for now;
// used by the Client Itinerary only.
const ADDITIONAL_INFORMATION_HTML = `
  <div class="chn-addinfo">
  <h2 class="chn-addinfo-title">Additional <em>Information</em></h2>

  <h3 class="chn-addinfo-heading">i. Meals</h3>
  <p>While staying at hotels in Nepal, guests can expect a wide variety of meals ranging from traditional Nepali dishes to popular international cuisines such as Indian, Chinese, and Continental. Most hotels offer buffet breakfasts and à la carte options for lunch and dinner, prepared by professional chefs with a focus on comfort and flavour. Depending upon the lunch place of the day, especially while you are on an excursion, your guide may suggest local delicacies.</p>
  <p>At community homestays, meals are a warm and authentic part of the cultural experience. Guests are served freshly prepared home-cooked meals made with locally sourced ingredients. Typical dishes include dal bhat (lentils and rice), seasonal vegetables, pickles, and sometimes local specialities of the destination. Meals are often shared with the host family, offering a deeper connection to local customs and everyday life.</p>

  <h3 class="chn-addinfo-heading">ii. Transportation</h3>
  <p>In order to meet the safety standards, we have been working to make sure that the vehicles used during the tours are of high quality. We have a fleet of our own vehicles and we continuously make sure that the vehicles are in good condition. All safety requirements such as first aid box, fire extinguishers, and seat belts are available in every vehicle of ours. Our drivers receive annual first aid training from the Bhaktapur branch of the Nepal Red Cross Society.</p>

  <h3 class="chn-addinfo-heading">iii. Guide &amp; Support Staff</h3>
  <p>Our tour guides are all well-trained and well-educated. They all hold professional licences from the Government of Nepal. In addition to their professional license, we train them to provide magical, unique and unforgettable experiences to clients whether it is during their sightseeing tours in historical sites or hikes through the beautiful landscapes.</p>

  <h3 class="chn-addinfo-heading">iv. Money Exchange</h3>
  <p>As currency exchange rates in Asia fluctuate often, we ask that you refer to the following website for daily exchange rates: www.xe.com. There are many ATMs that accept both Visa and MasterCard but these are limited to major cities. Major credit cards are accepted in most shops but they may charge a 2-4% transaction fee.</p>

  <h3 class="chn-addinfo-heading">v. Tipping</h3>
  <p>It is customary in Asia to tip service providers such as waiters, at approximately 10%, depending on the service. Tipping is expected - though not compulsory - and shows an expression of satisfaction with the people who have assisted you on your tour. Although it may not be customary to you, it is of considerable significance to the people who will take care of you during your travels. There are several times during the trip where there is opportunity to tip the local guides or drivers we use. Recommendations for tipping drivers and local guides would range from $4-5 USD per person per day depending on the quality and length of the service, for porters during the trekking portion of your trip, the recommended amount is 300-500Rs ($2-4 USD) per person per day.</p>
  <p>Also at the end of each trip if you felt your Tour leader/ Tour Guide/ Trekking Guide did an outstanding job, tipping is appreciated. The amount is entirely a personal preference, however as a guideline $8-10 USD per person, per day can be used.</p>

  <h3 class="chn-addinfo-heading">vi. Health</h3>
  <p>There are no specific health requirements for entry into Nepal. However, you should consult your doctor for up-to-date information regarding vaccinations and medications for any reasonably foreseeable illnesses whilst traveling in Nepal. Be aware that some drugs, including anti-malarial, have side effects at altitude. Please discuss this carefully with your doctor.</p>

  <h3 class="chn-addinfo-heading">vii. Visas</h3>
  <p>Please note it is your responsibility to arrange visas before you travel. Below are the visa requirements at the time of printing.</p>
  <p>All foreign nationals (except Indians) require a visa to enter Nepal. Visas are obtainable from embassies abroad or on arrival at Kathmandu's Tribhuvan airport. If getting the visa at the airport be prepared for long queues.</p>
  <p>You will also need to provide one passport photo and the following fees in US dollars' cash only:</p>
  <ul>
    <li>Multiple-entry visa valid for <strong>15 days</strong>: US $30</li>
    <li>Multiple-entry visa valid for <strong>30 days</strong>: US $50</li>
    <li>Multiple-entry visa valid for <strong>90 days</strong>: US $125</li>
  </ul>
  </div>
`;

// "Our Partners" section has been removed from every itinerary type. The logo list below is kept only so
// older saved bodies that still contain the section keep rendering. Logos live in public/pdf-assets
// (live preview) AND assets/pdf-template (PDF render); the short paths are
// swapped for inline data URIs in resolveNamastePhotoForRender().
const PARTNER_LOGO_FILES = [
  'partner-royal-mountain.png',
  'partner-chn.png',
  'partner-inside-himalayas.png',
  'partner-avata.png',
  'partner-traditional-comfort.png',
  'partner-traditional-stay.png',
];
const PARTNER_LOGO_SRC = (file: string) => `/pdf-assets/${file}`;

const RMT_GENERAL_INFO_HTML = `
  <div class="chn-addinfo">
  <h2 class="chn-addinfo-title">Additional <em>Information</em></h2>

  <h3 class="chn-addinfo-heading">i. Wellness</h3>
  <p>Avata Wellness is a sanctuary for balance and renewal, offering yoga, meditation, sound healing, spa therapies, and nature walks in a serene setting. At its heart is Nourish by Avata, a vegan and vegetarian restaurant serving creative plant-based cuisine in a calm, inviting atmosphere. Together, these experiences make Avata a unique destination for holistic wellbeing in Nepal.</p>

  <h3 class="chn-addinfo-heading">ii. Meals</h3>
  <p>While staying at hotels in Nepal, guests can expect a wide variety of meals ranging from traditional Nepali dishes to popular international cuisines such as Indian, Chinese, and Continental. Most hotels offer buffet breakfasts and à la carte options for lunch and dinner, prepared by professional chefs with a focus on comfort and flavour. Depending upon the lunch place of the day, especially while you are on an excursion, the guide may suggest you some delicacies. The quality of meals prepared may not be of the quality like you may find in big cities of Nepal but they will be delicious and hygienically prepared.</p>
  <p>At community homestays, meals are a warm and authentic part of the cultural experience. Guests are served freshly prepared home-cooked meals made with locally sourced ingredients. Typical dishes include dal bhat (lentils and rice), seasonal vegetables, pickles, and sometimes local specialities of the destination. Meals are often shared with the host family, offering a deeper connection to local customs and everyday life.</p>

  <h3 class="chn-addinfo-heading">iii. Transportation</h3>
  <p>In order to meet the safety standards, we have been working to make sure that the vehicles used during the tours are of high quality. We have a fleet of our own vehicles and we continuously make sure that the vehicles are in good condition. All safety requirements such as first aid box, fire extinguishers, and seat belts are available in every vehicle of ours. We annually give First Aid Training to our drivers too. First Aid Training is provided by Red Cross Society of Bhaktapur, which is a branch of Nepal Red Cross Society. Our drivers are well trained to make sure that your journey is safe and smooth.</p>

  <h3 class="chn-addinfo-heading">iv. Guide and Support Staff</h3>
  <p>Our tour guides are all well trained and well-educated. They all have gained their professional license from the Government of Nepal to tour in Nepal. In addition to their professional license, we train them to provide magical, unique and unforgettable experiences to clients whether it is during their sightseeing tours in historical sites or hikes through the beautiful landscapes.</p>

  <h3 class="chn-addinfo-heading">v. Money Exchange</h3>
  <p>As currency exchange rates in Asia fluctuate often we ask that you refer to the following website for daily exchange rates: www.xe.com. There are many ATM machines that accept both Visa and MasterCard but these are limited to major cities. Major credit cards are accepted in most shops but they may charge a 2-4% transaction fee.</p>

  <h3 class="chn-addinfo-heading">vi. Tipping</h3>
  <p>It is customary in Asia to tip service providers such as waiters, at approximately 10%, depending on the service. Tipping is expected, though not compulsory, and shows an expression of satisfaction with the people who have assisted you on your tour. Although it may not be customary to you, it is of considerable significance to the people who will take care of you during your travels.</p>
  <p>Recommendations for tipping drivers and local guides would range from $4-$7 USD per person per day depending on the quality and length of the service. Also at the end of each trip if you felt your Community Homestay guide did an outstanding job, tipping is appreciated. The amount is entirely a personal preference; however, as a guideline $7-10 USD per day, can be used.</p>

  <h3 class="chn-addinfo-heading">vii. Health</h3>
  <p>There are no specific health requirements for entry into Nepal. However, you should consult your doctor for up-to-date information regarding vaccinations and medications for any reasonably foreseeable illnesses whilst traveling in Nepal.</p>
  <p>Be aware that some drugs, including anti-malarial, have side effects at altitude. Please discuss this carefully with your doctor.</p>

  <h3 class="chn-addinfo-heading">viii. Visas</h3>
  <p>Please note it is your responsibility to arrange visas before you travel. Below are the visa requirements at the time of printing. NEPAL: All foreign nationals (except Indians) require a visa to enter Nepal. Visas are obtainable from embassies abroad or on arrival at Kathmandu's Tribhuvan airport. If getting the visa at the airport be prepared for long queues. You will also need to provide one passport photo and the following fees in US dollars' cash only: multiple entry visa valid for 15 days - US $30: multiple Entry Visa for 30 days - US $50 and multiple entry visa valid for 90 days - US $125.</p>

  </div>
`;

/** "Services Excluded" list — one source of truth for BOTH the Descriptive and the Client Itinerary. */
const SERVICES_EXCLUDED_LIST_HTML = `<ul>
        <li>Meals other than those mentioned in the itinerary</li>
        <li>Entrance Fee to the monuments not mentioned as included in the inclusion section</li>
        <li>Expenses of personal nature</li>
        <li>Tipping &amp; Gratitude</li>
        <li>Hot Water Shower, expenses to charge personal electronic device, mineral water, internet facility while on trekking regions</li>
        <li>Travel &amp; Medical insurance, Emergency Evacuation</li>
        <li>Additional Expenses which may arise due to circumstances beyond the control of Royal Mountain Travel such as strikes, landslides, flight cancellations, etc.</li>
      </ul>`;

@Injectable()
export class ItineraryPdfService {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
    @InjectRepository(Activity)
    private readonly activityRepo: Repository<Activity>,
    @InjectRepository(Agent)
    private readonly agentRepo: Repository<Agent>,
    @InjectRepository(FinancialPolicy)
    private readonly financialPolicyRepo: Repository<FinancialPolicy>,
    @InjectRepository(Currency)
    private readonly currencyRepo: Repository<Currency>,
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepo: Repository<FiscalYear>,
    @InjectRepository(ExchangeRate)
    private readonly exchangeRateRepo: Repository<ExchangeRate>,
    private readonly aiService: ItineraryAiService,
  ) {}

  private async resolveAgentNames(itinerary: Itinerary): Promise<string[]> {
    const selectedAgentIds = itinerary.selectedAgentIds ?? [];
    if (!selectedAgentIds.length) return [];
    const agents = await this.agentRepo.find({ where: { id: In(selectedAgentIds) } });
    return agents.map((a) => a.name);
  }

  private async resolveVatRate(): Promise<number> {
    const policy = await this.financialPolicyRepo.findOne({ where: { fiscalYearId: IsNull() } });
    return policy?.vatRate != null ? Number(policy.vatRate) : 13;
  }

  /**
   * The live USD→NPR rate — same value the Itinerary → Pricing page fetches
   * via `inventoryApi.getUSDRate()` (see vendorApi.ts) before calling
   * buildPricing(). Replicates that same "best fiscal year" fallback chain
   * (active-and-not-closed, else any not-closed, else most recent by start
   * date) so the PDF's land-package figures are computed against the exact
   * same rate the office sees on the Pricing page's green QUOTE row, instead
   * of the DEFAULT_NPR_PER_USD constant, which is only a last-resort
   * fallback for when no fiscal year/rate exists at all.
   */
  private async resolveNprPerUsd(): Promise<number> {
    try {
      const fiscalYears = await this.fiscalYearRepo.find();
      if (!fiscalYears.length) return DEFAULT_NPR_PER_USD;

      const bestFy =
        fiscalYears.find((fy) => fy.isActive && !fy.isClosed) ??
        fiscalYears.find((fy) => !fy.isClosed) ??
        [...fiscalYears].sort(
          (a, b) => new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime(),
        )[0];
      if (!bestFy) return DEFAULT_NPR_PER_USD;

      const usd = await this.currencyRepo.findOne({ where: { code: 'USD' } });
      if (!usd) return DEFAULT_NPR_PER_USD;

      const rate = await this.exchangeRateRepo.findOne({
        where: { fiscalYearId: bestFy.id, currencyId: usd.id },
      });
      return rate?.rateToNpr != null ? Number(rate.rateToNpr) : DEFAULT_NPR_PER_USD;
    } catch {
      return DEFAULT_NPR_PER_USD;
    }
  }

  private async resolveDescriptions(days: ItineraryDay[]): Promise<ResolvedDescriptions> {
    const vendorIds = new Set<string>();
    const serviceIds = new Set<string>();
    const activityIds = new Set<string>();

    for (const day of days) {
      for (const h of day.hotelSelections ?? []) if (h.vendorId) vendorIds.add(h.vendorId);
      for (const t of day.transportSelections ?? []) {
        if (t.vendorId) vendorIds.add(t.vendorId);
        if (t.serviceId) serviceIds.add(t.serviceId);
      }
      for (const air of day.airlineSelections ?? []) {
        if (air.vendorId) vendorIds.add(air.vendorId);
        if (air.serviceId) serviceIds.add(air.serviceId);
      }
      for (const g of day.guideSelections ?? []) if (g.serviceId) serviceIds.add(g.serviceId);
      for (const p of day.permitSelections ?? []) if (p.serviceId) serviceIds.add(p.serviceId);
      for (const a of day.activitySelections ?? []) if (a.activityId) activityIds.add(a.activityId);
      for (const s of day.activitySupplierSelections ?? []) if (s.vendorId) vendorIds.add(s.vendorId);
    }

    const [vendors, services, activities] = await Promise.all([
      vendorIds.size ? this.vendorRepo.find({ where: { id: In([...vendorIds]) } }) : Promise.resolve([]),
      serviceIds.size ? this.serviceRepo.find({ where: { id: In([...serviceIds]) } }) : Promise.resolve([]),
      activityIds.size ? this.activityRepo.find({ where: { id: In([...activityIds]) } }) : Promise.resolve([]),
    ]);

    return {
      vendorById: new Map(vendors.map((v) => [v.id, v])),
      serviceById: new Map(services.map((s) => [s.id, s])),
      activityById: new Map(activities.map((a) => [a.id, a])),
    };
  }

  /** Only the transport services of the given days (for their pick-up time). Office Itinerary only. */
  private async resolveTransportServices(days: ItineraryDay[]): Promise<Map<string, Service>> {
    const ids = new Set<string>();
    for (const day of days) for (const t of day.transportSelections ?? []) if (t.serviceId) ids.add(t.serviceId);
    if (!ids.size) return new Map();
    const services = await this.serviceRepo.find({ where: { id: In([...ids]) } }).catch(() => [] as Service[]);
    return new Map(services.map((s) => [s.id, s]));
  }

  /**
   * Client Itinerary only — the first block after the cover page:
   *   Arrival Date | Departure Date   (Proposal File Name and Pax Size were removed)
   * Pulled from the itinerary object the engine is given. For a booking PDF that object is built by
   * BookingItineraryPdfService.prepare(): proposalFileName = the booking's file name (booking number),
   * groupSize = booking.paxSize, startDate / endDate = booking.departureDate / returnDate.
   * Rows with no value are left out. Only existing classes (table.chn-table) are used, so the editor's
   * HTML allow-list and the print CSS need nothing new.
   */
  private buildClientTripDetailsHtml(itinerary: Itinerary, sortedDays: ItineraryDay[]): string {
    const arrival = parseIsoDateUtc(itinerary.startDate);
    let departure = parseIsoDateUtc(itinerary.endDate);
    if (arrival && !departure && sortedDays.length > 1) {
      departure = new Date(arrival.getTime() + (sortedDays.length - 1) * 86_400_000);
    }
    const fmt = (d: Date | null) =>
      d ? `${d.getUTCDate()} ${MONTHS_SHORT_TITLE[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';

    const rows = [
      ['Arrival Date', fmt(arrival)],
      ['Departure Date', fmt(departure)],
    ]
      .filter(([, value]) => value)
      .map(([label, value]) => `<tr><td><strong>${label}</strong></td><td>${escapeHtml(value)}</td></tr>`)
      .join('');
    if (!rows) return '';
    return `<table class="chn-table"><tbody>${rows}</tbody></table>`;
  }

  /**
   * The Trip Summary's route map, as an `<img>` src (a base64 SVG data URI). The AI's route (ordered stops + how each
   * leg is travelled) is used first; when it is unavailable, the route is read straight from the day titles + items
   * for every place the map knows. Returns `null` — the picture is then left out and the text uses the full width —
   * when fewer than two places can be found, or if drawing fails for any reason. Never throws, so a PDF is never lost over it.
   */
  private buildRouteMapSrc(plan: RoutePlanInput | null, sortedDays: ItineraryDay[]): string | null {
    try {
      let stops = routeFromPlan(plan);
      if (stops.length < 2) {
        stops = routeFromDays(
          sortedDays.map((d) => ({
            title: d.title,
            activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
          })),
        );
      }
      const svg = buildRouteMapSvg(stops);
      return svg ? routeMapDataUri(svg) : null;
    } catch {
      return null;
    }
  }

  /**
   * The text behind the Trip Summary route map — what the AI reads to work out the route (see buildRouteMapPrompt).
   * Shown in the editor's "Generate with new prompt" dialog so the office can edit it. Pure: nothing is read or saved.
   */
  buildRouteMapPromptFor(itinerary: Pick<Itinerary, 'title' | 'destination'>, days: ItineraryDay[]): string {
    const sortedDays = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);
    return buildRouteMapPrompt({
      title: itinerary.title ?? '',
      destination: itinerary.destination ?? null,
      days: sortedDays.map((d) => ({
        dayNumber: d.dayNumber,
        title: (d.title ?? '').trim(),
        activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
      })),
    });
  }

  /**
   * Draws a NEW route map from an edited prompt (the editor's "Generate with new prompt" dialog) and returns it as an
   * `<img>` src (base64 SVG data URI). Unlike buildRouteMapSrc there is no fallback to the plan's own days — an edited
   * prompt must be followed or fail visibly, so a failure throws a 400 with a reason the dialog shows. Pure: nothing is saved.
   */
  async generateRouteMapFromPrompt(prompt: string): Promise<{ src: string }> {
    const text = (prompt ?? '').trim();
    if (!text) throw new BadRequestException('Write a prompt first.');
    const plan = await this.aiService.generateRouteMapPlan({ title: '', days: [], customPrompt: text }).catch(() => null);
    if (!plan) {
      throw new BadRequestException(
        'The AI could not read a route from that prompt. Check that an AI key is set up (Settings → AI Integration) and try again.',
      );
    }
    let src: string | null = null;
    try {
      const svg = buildRouteMapSvg(routeFromPlan(plan));
      src = svg ? routeMapDataUri(svg) : null;
    } catch {
      src = null;
    }
    if (!src) {
      throw new BadRequestException(
        'The prompt needs at least two known places on the route (for example "Kathmandu to Pokhara to Jomsom"). Name the places and try again.',
      );
    }
    return { src };
  }

  /**
   * The three opening sections shared by BOTH the Descriptive and the Client
   * Itinerary body, in order:
   *   1. Namaste from Nepal — two-column CHN intro page (buildChnIntroHtml)
   *   2. Trip Summary       — AI-written from the plan page's days (day
   *                           titles + activity titles); falls back to a
   *                           built-in paragraph when no ChatGPT key is
   *                           configured or the call fails. Its right-hand
   *                           picture is the trip's route map, generated from
   *                           the same days (buildRouteMapSrc).
   *   3. Trip Highlights    — five AI-written titles summarising all plan-page day titles + items.
   *                           Descriptive: starts right after the Trip Summary text, no photos.
   */
  private async buildOpeningSectionsHtml(
    itinerary: Itinerary,
    sortedDays: ItineraryDay[],
    opts: { highlightsOnly?: boolean } = {},
  ): Promise<string> {
    const duration = sortedDays.length
      ? `${sortedDays.length} Days / ${Math.max(sortedDays.length - 1, 0)} Nights`
      : '';
    const destinations = splitDestinationSegments(deriveDestinationList(sortedDays));
    const firstDestination = destinations[0] ?? itinerary.destination ?? 'Nepal';
    const lastDestination = destinations[destinations.length - 1] ?? firstDestination;
    const midDestinations = destinations.slice(1, -1);
    const destinationTour = destinations.length > 1 ? destinations.join(', ') : (itinerary.destination ?? firstDestination);

    // ── Trip Highlights — five AI-written titles summarising every plan-page day accordion title and its items ──
    // Client Itinerary (highlightsOnly): the page opens with the trip-details block (proposal file
    // name, pax size, arrival / departure date) and has NO photos. Descriptive Itinerary: no photos and
    // no details block — the section follows the Trip Summary text directly.
    // The AI call is started here and awaited below, so it runs in parallel with the Trip Summary /
    // Namaste calls. Any failure falls back to titles taken from the plan (never fails the PDF).
    const highlightsPromise = this.aiService
      .generateTripHighlights({
        title: itinerary.title ?? '',
        durationLabel: duration,
        days: sortedDays.map((d) => ({
          dayNumber: d.dayNumber,
          title: (d.title ?? '').trim(),
          activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
        })),
      })
      .catch(() => null);
    const renderHighlightsHtml = (aiTitles: string[] | null): string => {
      const highlightBlocks = buildHighlightBlocksHtml(aiTitles ?? fallbackHighlightTitles(sortedDays));
      const highlightsTopHtml = opts.highlightsOnly ? this.buildClientTripDetailsHtml(itinerary, sortedDays) : '';
      return `
      <div class="chn-highlights">
        ${highlightsTopHtml}
        <h2 class="chn-highlights-title">Trip <em>Highlights</em></h2>
        <div class="chn-highlights-grid">${highlightBlocks || `<div class="chn-highlight"><h3 class="chn-highlight-title">Discover ${escapeHtml(destinationTour)}</h3></div>`}</div>
      </div>
    `;
    };

    // Client Itinerary: only the Trip Highlights page (trip details on top, no photos; no Namaste intro, no Trip Summary).
    if (opts.highlightsOnly) return renderHighlightsHtml(await highlightsPromise);

    // ── Trip Summary + Namaste intro (both AI-written, generated together) ──
    const [aiSummary, aiCountry, aiHighlights, aiRoutePlan] = await Promise.all([
      this.aiService.generateTripSummary({
        title: itinerary.title ?? '',
        durationLabel: duration,
        days: sortedDays.map((d) => ({
          dayNumber: d.dayNumber,
          title: (d.title ?? '').trim(),
          activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
        })),
      }),
      // Which country the trip is in (AI reads the title + every day title and item) — fills [Destination] on the Namaste page.
      this.aiService
        .detectDestinationCountry({
          title: itinerary.title ?? '',
          destination: itinerary.destination ?? null,
          days: sortedDays.map((d) => ({
            dayNumber: d.dayNumber,
            title: (d.title ?? '').trim(),
            activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
          })),
        })
        .catch(() => null),
      highlightsPromise,
      // The trip's route (ordered stops + how each leg is travelled), read by the AI from every day title and
      // item — drawn as the route map beside the Trip Summary text.
      this.aiService
        .generateRouteMapPlan({
          title: itinerary.title ?? '',
          destination: itinerary.destination ?? null,
          days: sortedDays.map((d) => ({
            dayNumber: d.dayNumber,
            title: (d.title ?? '').trim(),
            activities: ((d.activities as any[]) ?? []).map((a) => String(a?.title ?? '').trim()).filter(Boolean),
          })),
        })
        .catch(() => null),
    ]);
    const namasteCountry: NamasteCountry = aiCountry ?? guessNamasteCountry(itinerary, sortedDays);
    const routeMapSrc = this.buildRouteMapSrc(aiRoutePlan, sortedDays);
    const highlightsHtml = renderHighlightsHtml(aiHighlights);

    let summaryBodyHtml: string;
    if (aiSummary) {
      summaryBodyHtml = aiSummary
        .split(/\n\s*\n/)
        .map((para) => para.trim())
        .filter(Boolean)
        .map((para) => `<p>${escapeHtml(para.replace(/\s*\n\s*/g, ' '))}</p>`)
        .join('');
    } else {
      summaryBodyHtml =
        `<p>We proudly present to you, "${linkedName(itinerary.title, itineraryLink(itinerary.id))}" — a ${escapeHtml(duration || `${sortedDays.length}-day`)} journey through ${escapeHtml(destinationTour)}, combining Nepal's mountains, culture, and communities into one immersive route.</p>` +
        `<p>This journey begins in ${escapeHtml(firstDestination)}${midDestinations.length ? ` and travels through ${escapeHtml(midDestinations.join(', '))}` : ''}${lastDestination && lastDestination !== firstDestination ? `, concluding in ${escapeHtml(lastDestination)}` : ', before returning to conclude the trip'}. Along the way, you'll experience the landscapes, hospitality, and living heritage that make this route unforgettable.</p>` +
        `<p>Every day has been planned to give you time to settle into each place, meet the people who call it home, and take away far more than the sights alone.</p>`;
    }

    return `
      ${buildChnIntroHtml(itinerary, sortedDays, namasteCountry)}

      <div class="chn-summary">
        <div class="chn-summary-top">
          <div class="chn-summary-text">
            <h2 class="chn-summary-title">Trip <em>Summary</em></h2>
            ${summaryBodyHtml}
          </div>
          <div class="chn-summary-side">
            ${
              routeMapSrc
                ? `<figure class="chn-summary-photo-tall"><img class="chn-summary-img" src="${routeMapSrc}" alt="Trip route map"></figure>`
                : `<figure class="chn-summary-photo-tall chn-photo-off"><img class="chn-summary-img" src="${PHOTO_OFF_SRC}" alt="Trip route map"></figure>`
            }
            ${highlightsHtml}
          </div>
        </div>
      </div>
    `;
  }

  /**
   * "Trip Overview" — one block per plan-page day:
   *   • heading = the day accordion's title (DAY 01: KATHMANDU)
   *   • 'client'      -> that day's activity titles as a bullet list
   *   • 'descriptive' -> each activity's title (bold) + its description
   *   • then the per-day "Meals Included" line carried over from the
   *     original dossier, unchanged.
   * The descriptive version also keeps the per-day photo (uploaded in Edit
   * PDF) under/over the day, alternating exactly as before.
   */
  private buildTripOverviewHtml(
    itinerary: Itinerary,
    sortedDays: ItineraryDay[],
    mode: 'client' | 'descriptive',
    imagesByDay: Map<number, string> = new Map(),
    resolved: ResolvedDescriptions | null = null,
    dayOptions: DayByDayOptions = {},
  ): string {
    if (!sortedDays.length) return '';
    const rangeLine = buildCoverDateLine({ startDate: itinerary.startDate, endDate: itinerary.endDate, days: sortedDays });
    const titleHtml = `${rangeLine ? `<p class="chn-ov-range">${escapeHtml(rangeLine)}</p>` : ''}<h2 class="chn-ov-title">Trip <em>Overview</em></h2>`;

    // ── Client Itinerary: plain "Itinerary:" list, one block per day ──
    //   Day 01:   08/Mar/2028: <day title>
    //             Activity of the day:  <the day's items from the plan page>
    //             Accommodation:        <hotel(s) picked for that day>
    //             Room Category:        <selected hotel room inventory>
    //             Meals Included:       <selected meals, or "No meals">
    // No heading, no table. One <p> per hotel keeps accommodation / room category / meals aligned.
    if (mode === 'client') {
      const row = (label: string, valueHtml: string) =>
        `<div class="chn-itin-row"><div class="chn-itin-lbl">${label}</div><div class="chn-itin-val">${valueHtml}</div></div>`;
      const blocks = sortedDays
        .map((day) => {
          const date = formatDayDateSlashed(itinerary.startDate, day.dayNumber);
          const dayTitle = String(day.title ?? '').replace(/^\s*day\s*\d+\s*[:\-–—]?\s*/i, '').trim();
          const headText = [date, dayTitle].filter(Boolean).join(': ');
          // "Activity of the day:" shows the item TITLES (not their descriptions).
          const itemTitles = buildDayItemTitles(day);
          const actHtml = itemTitles.length
            ? itemTitles.map((t) => `<p>${escapeHtml(t)}</p>`).join('')
            : '<p>&nbsp;</p>';
          const seenHotels = new Set<string>();
          const hotels = ((day.hotelSelections ?? []) as any[]).filter((h) => {
            const n = String(h?.vendorName ?? '').trim();
            if (!n || seenHotels.has(n)) return false;
            seenHotels.add(n);
            return true;
          });
          const accHtml = hotels.length ? hotels.map((h) => `<p>${escapeHtml(String(h.vendorName).trim())}</p>`).join('') : '<p>TBD</p>';
          const roomHtml = hotels.length
            ? hotels.map((h) => `<p>${escapeHtml(hotelRoomCategory(h) || '–')}</p>`).join('')
            : '<p>–</p>';
          const mealsHtml = hotels.length
            ? hotels
                .map((h) => {
                  const meals = hotelSelectedMeals(h);
                  return `<p>${meals.length ? escapeHtml(meals.join(', ')) : 'No meals'}</p>`;
                })
                .join('')
            : '<p>No meals</p>';
          // Transport pick-up time: its own row after Meals Included, only on a day whose transport has one.
          const pickupTimes = dayTransportPickupTimes(day, resolved?.serviceById);
          const pickupRowHtml = pickupTimes.length ? row('Pick up time:', `<p>${escapeHtml(pickupTimes.join(', '))}</p>`) : '';
          // Flight(s) of the day: number, departure and arrival date, at the very end of the day (only on a day with a flight).
          // The date lines are left out when the itinerary has no start date.
          const flightNumbers = dayFlightNumbers(day);
          const flightRowsHtml = flightNumbers.length
            ? row('Flight number:', flightNumbers.map((n) => `<p>${escapeHtml(n)}</p>`).join('')) +
              (date ? row('Flight departure:', `<p>${escapeHtml(date)}</p>`) + row('Flight arrival:', `<p>${escapeHtml(date)}</p>`) : '')
            : '';
          return `<div class="chn-itin-day"><div class="chn-itin-daylabel">Day ${String(day.dayNumber).padStart(2, '0')}:</div><div class="chn-itin-body">${
            headText ? `<div class="chn-itin-head">${escapeHtml(headText)}</div>` : ''
          }${row('Activity of the day:', actHtml)}${row('Accommodation:', accHtml)}${row('Room Category:', roomHtml)}${row('Meals Included:', mealsHtml)}${pickupRowHtml}${flightRowsHtml}</div></div>`;
        })
        .join('');
      return `<div class="chn-itin"><div class="chn-itin-title">Itinerary:</div>${blocks}</div>`;
    }

    // ── DAY / DATE / ITINERARY·ACTIVITY / ACCOMMODATION table ──
    // Shared by BOTH versions: the Trip Overview page is the same table in
    // the Client and the Descriptive Itinerary (accommodation shows TBD
    // when no hotel is picked for that day). The Descriptive version then
    // continues with its per-day descriptions right after it (below).
    const overviewTableHtml = (() => {
      const rows = sortedDays
        .map((day) => {
          const date = formatDayDate(itinerary.startDate, day.dayNumber);
          // ITINERARY/ACTIVITY column: just the day accordion's TITLE (e.g. "Kathmandu") — no item
          // titles, no descriptions. A day without a title leaves the cell empty.
          const overviewTitle = dayAccordionTitle(day.title);
          const actHtml = overviewTitle ? `<p>${escapeHtml(overviewTitle)}</p>` : '<p>&nbsp;</p>';
          const hotels = [
            ...new Set(
              ((day.hotelSelections ?? []) as any[]).map((h) => String(h?.vendorName ?? '').trim()).filter(Boolean),
            ),
          ];
          const accHtml = hotels.length ? hotels.map((h) => `<p>${escapeHtml(h)}</p>`).join('') : '<p>TBD</p>';
          // Client Itinerary: 3 columns only — the accommodation column is left out entirely.
          const accCellHtml = `<div class="chn-ov-acc">${accHtml}</div>`;
          return `<div class="chn-ov-row"><div class="chn-ov-day">${day.dayNumber}</div><div class="chn-ov-date"><p>${date ? escapeHtml(date) : '&nbsp;'}</p></div><div class="chn-ov-act">${actHtml}</div>${accCellHtml}</div>`;
        })
        .join('');
      const accHeadHtml = '<div class="chn-ov-acc">ACCOMMODATION</div>';
      return `
      <div class="chn-overview">
        ${titleHtml}
        <div class="chn-ov-head"><div class="chn-ov-day">DAY</div><div class="chn-ov-date">DATE</div><div class="chn-ov-act">ITINERARY/ACTIVITY</div>${accHeadHtml}</div>
        ${rows}
      </div>
      `;
    })();

    // ── Descriptive Itinerary: "Day by Day Itinerary" ──
    // One block per day (no table):
    //   DAY 1: KATHMANDU                                         16 May 2027   <- date: booking PDF only
    //   ─────────
    //   ACTIVITIES              ACCOMMODATION
    //   <activity names>        <selected hotel(s), TBD when none>
    //
    //   three paragraphs summarising everything planned that day (AI-written, same length every day;
    //   see ItineraryAiService.generateDayNarratives and fallbackDayNarrative).
    // Elevation is left out for now (it is not stored in the system). A day's uploaded photo, when there
    // is one, follows its block exactly as before (same figure, same top/bottom alternation).
    const dayRows = sortedDays
      .map((day) => {
        const dayTitle = dayAccordionTitle(day.title);
        const dayLabel = `DAY ${day.dayNumber}`;
        const titleHtml = dayTitle
          ? `<p class="chn-dd-title"><span class="chn-dd-num">${dayLabel}:</span> ${escapeHtml(dayTitle)}</p>`
          : `<p class="chn-dd-title"><span class="chn-dd-num">${dayLabel}</span></p>`;
        const dateLabel = formatIsoDayDate(dayOptions.dayDatesIso?.get(day.dayNumber));
        const dateHtml = dateLabel ? `<p class="chn-dd-date">${escapeHtml(dateLabel)}</p>` : '';

        const activityNames = buildDayActivityNames(day);
        const activitiesHtml = (activityNames.length ? activityNames : ['–'])
          .map((n) => `<p class="chn-dd-val">${escapeHtml(n)}</p>`)
          .join('');
        const hotels = dayHotelNames(day);
        const accommodationHtml = (hotels.length ? hotels : ['TBD'])
          .map((h) => `<p class="chn-dd-val">${escapeHtml(h)}</p>`)
          .join('');

        const paragraphs = (() => {
          const ai = dayOptions.narratives?.get(day.dayNumber);
          return ai && ai.length ? ai : fallbackDayNarrative(buildDayItemDescriptions(day, resolved));
        })();
        // Transport pick-up time, on its own line at the end of the day (only when the day has one).
        const pickupTimes = dayTransportPickupTimes(day, resolved?.serviceById);
        const pickupLineHtml = pickupTimes.length
          ? `<p><strong>Pick up time:</strong> ${escapeHtml(pickupTimes.join(', '))}</p>`
          : '';
        // Flight(s) of the day: number, departure and arrival date, on their own lines after the pick-up time (only on a day
        // with a flight). Each line starts with "Flight …" so the Day by Day gap filler keeps treating them as fixed lines.
        const flightNumbers = dayFlightNumbers(day);
        const flightDate = dateLabel || formatDayDate(itinerary.startDate, day.dayNumber);
        const flightLinesHtml = flightNumbers.length
          ? `<p><strong>Flight number:</strong> ${escapeHtml(flightNumbers.join(', '))}</p>` +
            (flightDate
              ? `<p><strong>Flight departure date:</strong> ${escapeHtml(flightDate)}</p><p><strong>Flight arrival date:</strong> ${escapeHtml(flightDate)}</p>`
              : '')
          : '';
        const narrativeHtml = paragraphs.length || pickupLineHtml || flightLinesHtml
          ? `<div class="chn-dd-body">${paragraphs.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}${pickupLineHtml}${flightLinesHtml}</div>`
          : '';

        const blockHtml =
          `<div class="chn-dd">` +
          `<div class="chn-dd-head">${titleHtml}${dateHtml}</div>` +
          `<div class="chn-dd-cols">` +
          `<div class="chn-dd-col"><p class="chn-dd-label">ACTIVITIES</p>${activitiesHtml}</div>` +
          `<div class="chn-dd-col"><p class="chn-dd-label">ACCOMMODATION</p>${accommodationHtml}</div>` +
          `</div>` +
          `${narrativeHtml}` +
          `</div>`;

        const photoUrl = imagesByDay.get(day.dayNumber);
        const photoHtml = photoUrl ? buildDayImageFigure(day.dayNumber, photoUrl, dayImagePosition(day.dayNumber)) : '';
        return `${blockHtml}${photoHtml}`;
      })
      .join('');

    return `
      ${overviewTableHtml}
      <div class="chn-overview">
        <h2 class="chn-ov-title">Day by Day <em>Itinerary</em></h2>
        ${dayRows}
      </div>
    `;
  }

  /**
   * "Accommodation" — every hotel/homestay picked anywhere on the plan page
   * (see collectStays). A table of destination / name / nights; when
   * `resolved` is given (Descriptive Itinerary) each property's description
   * from the vendor record is listed under the table too.
   */
  private buildAccommodationSectionHtml(sortedDays: ItineraryDay[], resolved: ResolvedDescriptions | null): string {
    const stays = collectStays(sortedDays);
    if (!stays.length) return '';

    const rows = stays
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.destinations.join(', '))}</td><td>${linkedName(s.name, vendorLink(s.vendorId))}</td><td>${s.nights > 0 ? s.nights : '–'}</td></tr>`,
      )
      .join('');
    const table = `<table class="chn-table"><thead><tr><th>DESTINATION</th><th>ACCOMMODATION NAME</th><th>NO OF NIGHTS</th></tr></thead><tbody>${rows}</tbody></table>`;

    let details = '';
    if (resolved) {
      details = stays
        .map((s) => {
          const vendor = s.vendorId ? resolved.vendorById.get(s.vendorId) : undefined;
          return vendor?.description
            ? `<p><strong>${linkedName(s.name, vendorLink(s.vendorId))}</strong> — <em>${escapeHtml(vendor.description)}</em></p>`
            : '';
        })
        .join('');
    }

    return `
      <h2>Accommodation</h2>
      ${table}
      ${details}
    `;
  }

  /**
   * Office Itinerary (booking PDF page only) — the internal operations version of the body:
   *   1. Trip Overview — DAY / DATE / ITINERARY·ACTIVITY / STAY & PAX / FLIGHTS, one row per day. Dates,
   *      room sharing and pax flights come from the booking (see buildOfficeOverviewRows).
   *   2. Services Included
   *   3. Services Excluded
   * The cover page is rendered separately, exactly like the other versions. Only existing classes
   * (chn-overview, chn-ov-title, chn-ov-range, chn-table) are used, so the editor's HTML allow-list and
   * the print CSS need nothing new.
   */
  async buildOfficeBodyHtml(itinerary: Itinerary, days: ItineraryDay[], rows: OfficeDayRow[]): Promise<string> {
    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const agentNames = await this.resolveAgentNames(itinerary);
    const nprPerUsd = await this.resolveNprPerUsd();
    const transportServiceById = await this.resolveTransportServices(sortedDays);
    const dayByNumber = new Map(sortedDays.map((d) => [d.dayNumber, d] as const));

    const fmtDate = (iso: string | null): string => {
      const d = parseIsoDateUtc(iso);
      return d ? `${d.getUTCDate()} ${MONTHS_SHORT_TITLE[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
    };
    const lines = (items: string[], empty: string): string =>
      items.length ? items.map((t) => `<p>${t}</p>`).join('') : `<p>${empty}</p>`;

    const rowsHtml = rows
      .map((row) => {
        // ITINERARY/ACTIVITY: just the day accordion's title (same as the Trip Overview of the other versions).
        const overviewTitle = dayAccordionTitle(row.title);
        // Transport pick-up time: last line of the cell, only on a day whose transport has one.
        const pickupTimes = dayTransportPickupTimes(dayByNumber.get(row.dayNumber), transportServiceById);
        const activityHtml = lines(
          [
            ...(overviewTitle ? [escapeHtml(overviewTitle)] : []),
            ...(pickupTimes.length ? [`<strong>Pick up time:</strong> ${escapeHtml(pickupTimes.join(', '))}`] : []),
          ],
          '&nbsp;',
        );

        const stayParts: string[] = [];
        for (const stay of row.stays) {
          stayParts.push(`<strong>${escapeHtml(stay.hotelName || 'TBD')}</strong>`);
          if (stay.rooms.length) {
            for (const room of stay.rooms) {
              const who = room.paxNames.length
                ? `${room.paxNames.map((n) => escapeHtml(n)).join(', ')}${room.paxNames.length > 1 ? ' <em>(sharing)</em>' : ''}`
                : '<em>No pax assigned</em>';
              stayParts.push(`Room ${room.roomNo} · ${escapeHtml(room.roomTypeName || 'Room type not set')}: ${who}`);
            }
            if (stay.notInRoom.length) {
              stayParts.push(
                `<em>${stay.isNight ? 'Not staying this night' : 'Not in a room yet'}: ${stay.notInRoom.map((n) => escapeHtml(n)).join(', ')}</em>`,
              );
            }
          } else if (stay.roomLines.length) {
            stayParts.push(stay.roomLines.map((l) => escapeHtml(l)).join(', '));
          }
        }
        const stayHtml = lines(stayParts, 'TBD');

        const flightHtml = lines(
          row.flights.map((f) => {
            const who = f.paxName ? `${escapeHtml(f.paxName)} (${escapeHtml(f.paxLabel)})` : escapeHtml(f.paxLabel);
            const detail = [f.flightNumber, f.time].filter(Boolean).map((v) => escapeHtml(v)).join(' · ');
            return `<strong>${f.kind === 'arrival' ? 'Arrival' : 'Departure'}</strong> · ${who}${detail ? ` · ${detail}` : ''}`;
          }),
          '&ndash;',
        );

        const date = fmtDate(row.dateIso);
        return `<tr><td>${row.dayNumber}</td><td>${date ? escapeHtml(date) : '&nbsp;'}</td><td>${activityHtml}</td><td>${stayHtml}</td><td>${flightHtml}</td></tr>`;
      })
      .join('');

    const rangeLine = buildCoverDateLine({ startDate: itinerary.startDate, endDate: itinerary.endDate, days: sortedDays });
    const overviewHtml = `
      <div class="chn-overview">
        ${rangeLine ? `<p class="chn-ov-range">${escapeHtml(rangeLine)}</p>` : ''}
        <h2 class="chn-ov-title">Trip <em>Overview</em></h2>
        <table class="chn-table"><thead><tr><th>DAY</th><th>DATE</th><th>ITINERARY/ACTIVITY</th><th>STAY &amp; PAX</th><th>FLIGHTS</th></tr></thead><tbody>${rowsHtml || '<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>'}</tbody></table>
      </div>
    `;

    return `
      ${overviewHtml}

      <h2>Services Included in the <em>Package</em></h2>
      ${this.buildServicesIncludedHtml(itinerary, sortedDays, agentNames, nprPerUsd)}

      <h2 class="chn-excluded-title">Services Excluded in the <em>Package</em></h2>
      ${SERVICES_EXCLUDED_LIST_HTML}
    `;
  }

  async buildDefaultBodyHtml(
    itinerary: Itinerary,
    days: ItineraryDay[],
    detailLevel: BodyDetailLevel = 'full',
    images: Pick<ItineraryPdfImage, 'dayNumber' | 'imageUrl'>[] = [],
    options: { dayDatesIso?: Map<number, string | null> } = {},
  ): Promise<string> {
    const agentNames = await this.resolveAgentNames(itinerary);
    const vatRate = await this.resolveVatRate();
    const nprPerUsd = await this.resolveNprPerUsd();
    const imagesByDay = dayImageMap(images);

    if (detailLevel === 'short') {
      const shortSorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
      const openingHtml = await this.buildOpeningSectionsHtml(itinerary, shortSorted, { highlightsOnly: true });
      const shortResolved = await this.resolveDescriptions(shortSorted);
      return this.buildShortDetailBodyHtml(itinerary, days, agentNames, vatRate, nprPerUsd, shortResolved, openingHtml);
    }

    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const resolvedDescriptions = await this.resolveDescriptions(sortedDays);
    // Day by Day Itinerary: the three AI-written paragraphs per day. Started here and awaited after the
    // opening sections, so it runs in parallel with their AI calls. Never fails the PDF — a day without
    // AI text gets the built-in fallback (see fallbackDayNarrative).
    const dayNarrativesPromise = this.aiService
      .generateDayNarratives({
        title: itinerary.title ?? '',
        days: sortedDays.map((d) => ({
          dayNumber: d.dayNumber,
          title: dayAccordionTitle(d.title),
          activities: buildDayActivityNames(d),
          accommodation: dayHotelNames(d),
          details: buildDayItemDescriptions(d, resolvedDescriptions),
        })),
      })
      .catch(() => new Map<number, string[]>());
    const landPackageHtml = this.buildLandPackageSectionHtml(itinerary, sortedDays, agentNames, vatRate, nprPerUsd, {
      heading: 'Quotes for Land Package <em>Based on</em>',
      includeAdditionalCost: true,
    }, resolvedDescriptions);
    const openingSectionsHtml = await this.buildOpeningSectionsHtml(itinerary, sortedDays);
    const dayNarratives = await dayNarrativesPromise;
    const overviewHtml = this.buildTripOverviewHtml(itinerary, sortedDays, 'descriptive', imagesByDay, resolvedDescriptions, {
      dayDatesIso: options.dayDatesIso,
      narratives: dayNarratives,
    });

    return withDefaultWeatherImage(`
      ${openingSectionsHtml}

      ${overviewHtml}

      ${WHY_TRAVEL_WITH_US_HTML}

      ${landPackageHtml}

      <h2>Services Included in the <em>Package</em></h2>
      ${this.buildServicesIncludedHtml(itinerary, sortedDays, agentNames, nprPerUsd)}

      <h2 class="chn-excluded-title">Services Excluded in the <em>Package</em></h2>
      ${SERVICES_EXCLUDED_LIST_HTML}

      ${RMT_GENERAL_INFO_HTML}

      <p>We look forward to hosting you. Please reach out with any questions.</p>
    `);
  }

  private bodyStyles(): string {
  return `
    * { box-sizing: border-box; }

    body {
      margin: 0;
      padding: 0;
      color: #000;
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
    }

    /* Header/footer space on EVERY page.
       Padding on .doc only applies once, to the FIRST page, so content on
       every later page used to start at the very top and run underneath the
       repeating header logos. Instead the body is wrapped in a table whose
       <thead>/<tfoot> are empty spacer rows: Chromium repeats those on every
       printed page, which reserves HEADER_BAND_HEIGHT at the top and
       FOOTER_BAND_HEIGHT at the bottom of each page. The visible header
       (.pdf-header-band, position: fixed) is painted inside the top spacer. */

    table.doc-table {
      width: 100%;
      border-collapse: collapse;
      border-spacing: 0;
      table-layout: fixed;
    }
    table.doc-table > thead > tr > td,
    table.doc-table > tfoot > tr > td,
    table.doc-table > tbody > tr > td {
      padding: 0;
      border: 0;
      vertical-align: top;
    }
    .doc-head-space { height: ${HEADER_BAND_HEIGHT}px; }
    .doc-foot-space { height: ${FOOTER_BAND_HEIGHT}px; }

    .doc {
      padding: 0 ${SIDE_MARGIN}px !important;
    }

    /* position: fixed repeats on every printed page */

    .pdf-header-band {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: ${HEADER_BAND_HEIGHT}px;
      box-sizing: border-box;
      padding: 10px ${SIDE_MARGIN}px 0 ${SIDE_MARGIN}px; /* 10px = orange bar; logos centre in the rest */
      margin: 0;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 40px;
      -webkit-print-color-adjust: exact;
      z-index: 0;
    }

    /* Orange bar across the very top of every body page (the cover page is a
       separate document and has none). Mirrors the @page background in
       public/pdf-assets/pdf-body-print.css. */
    .pdf-header-band::before {
      content: "";
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 10px;
      background: #f7941c;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .pdf-header-band img {
      height: ${HEADER_LOGO_HEIGHT}px;
      width: auto;
      object-fit: contain;
    }

    /* Footer strip on every body page (position: fixed repeats per printed
       page). The gaps above/below the image are the band's own padding, so
       the strip never touches the content or the page edge. */
    .pdf-footer-band {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      height: ${FOOTER_BAND_HEIGHT}px;
      box-sizing: border-box;
      padding: ${FOOTER_GAP_ABOVE}px ${SIDE_MARGIN}px ${FOOTER_GAP_BELOW}px ${SIDE_MARGIN}px;
      margin: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      z-index: 0;
    }
    .pdf-footer-band img {
      display: block;
      width: 100%;
      height: ${FOOTER_IMAGE_HEIGHT}px;
      object-fit: cover;
    }

    h2 {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 26px;
      break-after: avoid;
      page-break-after: avoid;
    }
    h2 em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }

    h3 {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10.5pt;
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
      text-decoration: none;
      margin: 18px 0 6px;
      break-after: avoid;
      page-break-after: avoid;
    }

    h4 {
      font-size: 11.5pt;
      font-weight: 700;
      margin: 16px 0 6px;
    }

    p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
      margin: 0 0 10px;
    }

    mark {
      background: #FFFF00;
      padding: 0 2px;
    }

    ul, ol {
      margin: 0 0 14px;
      padding-left: 20px;
    }

    li {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
      margin-bottom: 6px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 20px;
      font-size: 10pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    table th,
    table td {
      border: 1px solid #000;
      padding: 6px 10px;
      text-align: left;
    }

    table th { font-weight: 700; }

    /* Tables in the generated body (Accommodation, Land Package quotes,
       flights) — same look as the Trip Overview table: small spaced
       capitals header, no borders, cream alternating rows. */
    table.chn-table {
      border-collapse: separate;
      border-spacing: 0 6px;
      margin: 10px 0 20px;
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
    }
    table.chn-table th,
    table.chn-table td {
      border: 0;
      text-align: left;
      vertical-align: middle;
    }
    table.chn-table th {
      font-size: 7pt;
      letter-spacing: 2.5px;
      font-weight: 700;
      color: #000;
      padding: 0 10px 10px;
    }
    table.chn-table td {
      font-size: 10pt;
      line-height: 1.35;
      padding: 12px 10px;
    }
    table.chn-table th:last-child,
    table.chn-table td:last-child { text-align: center; }
    table.chn-table tbody tr:nth-child(odd) td { background: #fdf6e8; }
    table.chn-table td p { margin: 0; }
    /* "Services Included" summary table: CATEGORY | WHAT'S INCLUDED — both columns left-aligned. */
    table.chn-table.chn-table-summary { table-layout: fixed; }
    table.chn-table.chn-table-summary th,
    table.chn-table.chn-table-summary td { text-align: left; }
    table.chn-table.chn-table-summary th:nth-child(1),
    table.chn-table.chn-table-summary td:nth-child(1) { width: 30%; }
    table.chn-table.chn-table-summary th:nth-child(2),
    table.chn-table.chn-table-summary td:nth-child(2) { width: 70%; }
    /* Long tables may break across pages (row by row, header repeats) instead of
       being pushed whole onto the next page — which is what used to strand the
       heading above it at the bottom of one page with the table on the next. */
    table.chn-table,
    figure.table { break-inside: auto; page-break-inside: auto; }
    table.chn-table thead { display: table-header-group; }
    table.chn-table tr { break-inside: avoid; page-break-inside: avoid; }

    figure { margin: 10px 0; }

    figure img,
    img {
      max-width: 100%;
      height: auto;
    }

    .day-photo-row {
      width: 100%;
      margin: 0 0 16px;
      clear: both;
    }

    .day-photo-img {
      width: 100%;
      height: auto;
      max-height: 340px;
      object-fit: cover;
      display: block;
      border-radius: 4px;
    }

    .gallery-photo-row {
      width: 100%;
      margin: 20px 0;
      clear: both;
    }

    .gallery-photo-img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 4px;
      object-fit: cover;
    }

    /* Fixed-height bleed banner — top and bottom variants each claim a
       BANNER_HEIGHT_PX (300px, ~27% of the page — inside the requested
       20-30% band) strip at the page's top or bottom edge, NOT an entire
       dedicated page. 'top' forces break-before (always starts a brand new
       page — this is what lands gallery slot 1 at the top of the PDF's 2nd
       page, right after the cover) and cancels only its top + side margins,
       leaving a normal 20px bottom margin so ordinary content keeps
       flowing on the SAME page right underneath the photo. 'bottom' is the
       mirror image: forces break-after (always ends the page it's on, so
       the next section starts fresh) and cancels only its bottom + side
       margins, leaving a normal 20px top margin so content flows right up
       to the photo before it closes out the page. Negative margins on the
       bleeding side still reach past .doc's padding into that page's
       header/footer band, same idea as the old full-page version, just
       without eating the whole page to do it.
       "top" vs "bottom" describes where in the DOCUMENT's flow the photo
       lands: 'pdf-bleed-top' is inserted right before a section heading (a
       section-opening photo), 'pdf-bleed-bottom' right after a section's
       own content (a section-closing photo). See
       galleryBleedVariantForSlot() / applyGalleryImagesToHtml() in
       ItineraryPdfEditor.tsx. */
    .gallery-photo-row.pdf-bleed-top,
    .day-photo-row.pdf-bleed-top {
      width: calc(100% + ${SIDE_MARGIN * 2}px);
      height: ${BANNER_HEIGHT_PX}px;
      margin: -${HEADER_BAND_HEIGHT}px -${SIDE_MARGIN}px 20px -${SIDE_MARGIN}px;
      overflow: hidden;
      break-before: page;
      break-inside: avoid;
      page-break-before: always;
      page-break-inside: avoid;
      position: relative;
      z-index: 1;
    }

    .gallery-photo-row.pdf-bleed-bottom,
    .day-photo-row.pdf-bleed-bottom {
      width: calc(100% + ${SIDE_MARGIN * 2}px);
      height: ${BANNER_HEIGHT_PX}px;
      margin: 20px -${SIDE_MARGIN}px -${FOOTER_BAND_HEIGHT}px -${SIDE_MARGIN}px;
      overflow: hidden;
      break-after: page;
      break-inside: avoid;
      page-break-after: always;
      page-break-inside: avoid;
      position: relative;
      z-index: 1;
    }

    .gallery-photo-row.pdf-bleed-top .gallery-photo-img,
    .gallery-photo-row.pdf-bleed-bottom .gallery-photo-img,
    .day-photo-row.pdf-bleed-top .day-photo-img,
    .day-photo-row.pdf-bleed-bottom .day-photo-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      max-height: none;
      object-fit: cover;
      display: block;
      border-radius: 0;
    }

    /* Optional caption overlay (gallery images only — see the 'caption'
       param on buildGalleryImageFigureHtml() in ItineraryPdfEditor.tsx).
       Anchored to the edge OPPOSITE the one the photo bled off of, so a
       "top" photo (which already covers the header band) gets its caption
       as a title-card strip along its own bottom edge, and a "bottom"
       photo (covering the footer band) gets it along its own top edge —
       keeps consecutive photo pages from reading as identical, without
       needing any layout measurement. */
    .pdf-photo-caption {
      position: absolute;
      left: 0;
      right: 0;
      margin: 0;
      padding: 20px ${SIDE_MARGIN}px;
      color: #fff;
      font-size: 12pt;
      font-weight: 600;
      text-align: left;
      z-index: 2;
    }

    .pdf-bleed-top .pdf-photo-caption {
      bottom: 0;
      background: linear-gradient(to top, rgba(0,0,0,0.6), rgba(0,0,0,0));
    }

    .pdf-bleed-bottom .pdf-photo-caption {
      top: 0;
      background: linear-gradient(to bottom, rgba(0,0,0,0.6), rgba(0,0,0,0));
    }

    /* "Center" stays a modest, in-flow banner — never a forced page break,
       so it just sits wherever it naturally falls in the running text with
       ordinary content above AND below it, no risk of leaving blank space
       (nothing is ever cut short around it). break-inside/after: avoid
       only ever keeps it glued to its own image and to whatever follows;
       it never manufactures a gap. Same fixed BANNER_HEIGHT_PX as top/
       bottom so all three variants read as one consistent treatment. */
    .gallery-photo-row.pdf-bleed-center,
    .day-photo-row.pdf-bleed-center {
      width: calc(100% + 120px);
      height: ${BANNER_HEIGHT_PX}px;
      margin: 20px -${SIDE_MARGIN}px;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
      break-after: avoid;
      page-break-after: avoid;
      position: relative;
    }

    .gallery-photo-row.pdf-bleed-center .gallery-photo-img,
    .day-photo-row.pdf-bleed-center .day-photo-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      max-height: none;
      object-fit: cover;
      display: block;
      border-radius: 0;
    }

    /* Fallback only — applies to a legacy figure that somehow carries no
       pdf-bleed-* class at all (every current gallery figure always gets
       one, see galleryBleedVariantForSlot() above). Any pdf-bleed-top/
       bottom/center figure always overrides these via the more specific
       '.pdf-bleed-* .gallery-photo-img' rules above. */
    .gallery-photo-row--lg .gallery-photo-img {
      max-height: 340px;
    }

    .gallery-photo-row--md .gallery-photo-img {
      max-height: 260px;
    }

    .gallery-photo-row--sm .gallery-photo-img {
      max-height: 200px;
    }

    /* ── Extra-image page layouts (galleryPagePlanner.ts) ────────────────────────
       The planner puts extra images ONLY on pages that have no image, one
       image-less page apart, rotating left -> bottom -> top -> right, each laid
       out like the built-in photos: left/right like the Namaste / Trip Summary
       side photo, bottom like the Trip Summary wide photo, top like the Trip
       Highlights photo. Sizes MUST stay identical to the constants at the top of
       galleryPagePlanner.ts and to bodyStyles() in itinerary-pdf.service.ts.
       Every layout figure OPENS its page (top/left/right: break-before) or ENDS it
       (bottom: break-after), and the block right after the figure never forces a
       second break (the '+ *' rule) — so a figure can't end up alone on a page. */
    .gallery-photo-row.gallery-photo-row--layout {
      width: 100%;
      margin: 0;
      clear: both;
    }
    .gallery-photo-row--layout .gallery-photo-img {
      display: block;
      object-fit: cover;
      border-radius: 0;
      max-width: none;
    }
    .gallery-photo-row--layout + * {
      break-before: auto !important;
      page-break-before: auto !important;
    }
    /* top — full content width, like the Trip Highlights photos */
    .gallery-photo-row--layout-top {
      height: 215px;
      margin: 0 0 24px !important;
      overflow: hidden;
      break-before: page;
      page-break-before: always;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .gallery-photo-row--layout-top .gallery-photo-img {
      width: 100%;
      height: 100%;
    }
    /* bottom — full content width, like the Trip Summary wide photo */
    .gallery-photo-row--layout-bottom {
      height: 240px;
      margin: 26px 0 0 !important;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
      break-after: page;
      page-break-after: always;
    }
    .gallery-photo-row--layout-bottom .gallery-photo-img {
      width: 100%;
      height: 100%;
    }
    /* bottom, pinned toward the foot of the page — the planner adds a lift class
       (24px per step, same constants as LIFT_STEP_PX in galleryPagePlanner.ts) */
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-1 { margin-top: 50px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-2 { margin-top: 74px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-3 { margin-top: 98px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-4 { margin-top: 122px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-5 { margin-top: 146px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-6 { margin-top: 170px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-7 { margin-top: 194px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-8 { margin-top: 218px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-9 { margin-top: 242px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-10 { margin-top: 266px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-11 { margin-top: 290px !important; }
    .gallery-photo-row--layout-bottom.gallery-photo-row--lift-12 { margin-top: 314px !important; }
    /* left / right — the figure is a zero-height block that opens the page; the
       photo inside it floats out so the following text wraps beside it. (The
       page break sits on the block, never on the float: Paged.js ignores
       floats when it decides where a page ends.) */
    .gallery-photo-row--layout-left,
    .gallery-photo-row--layout-right {
      height: 0;
      margin: 0 !important;
      overflow: visible;
      break-before: page;
      page-break-before: always;
    }
    .gallery-photo-row--layout-left .gallery-photo-img,
    .gallery-photo-row--layout-right .gallery-photo-img {
      width: 300px;
      height: 520px;
    }
    .gallery-photo-row--layout-left .gallery-photo-img {
      float: left;
      margin: 0 30px 20px 0;
    }
    .gallery-photo-row--layout-right .gallery-photo-img {
      float: right;
      margin: 0 0 20px 30px;
    }

    /* ── "Namaste from Nepal" intro page (see buildChnIntroHtml) ───────────── */
    .chn-namaste {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-after: page;
      break-inside: avoid;
      page-break-before: always;
      page-break-after: always;
      page-break-inside: avoid;
    }
    .chn-namaste h2.chn-namaste-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 18px;
    }
    .chn-namaste h2.chn-namaste-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-namaste .chn-namaste-cols {
      display: flex;
      align-items: stretch;
      gap: 30px;
      min-height: 700px;
    }
    .chn-namaste .chn-namaste-col {
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .chn-namaste .chn-namaste-col p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.4;
      text-align: justify;
      margin: 0 0 12px;
    }
    .chn-namaste .chn-dropcap {
      float: left;
      font-size: 84px;
      line-height: 0.8;
      font-weight: 400;
      color: #f7941c;
      margin: 6px 10px 0 0;
    }
    .chn-namaste a,
    .chn-namaste .chn-link {
      color: #000;
      text-decoration: underline;
    }
    .chn-namaste figure.chn-namaste-photo {
      flex: 1 1 auto;
      min-height: 260px;
      margin: 16px 0 0;
      overflow: hidden;
    }
    .chn-namaste img.chn-namaste-img {
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
      object-fit: cover;
      object-position: center top;
    }

    /* Namaste photo: a direct child of .chn-namaste, so it sits under BOTH text columns and runs the full page width.
       (Pages saved before this change keep the photo inside the left column and use the rules above.) */
    .chn-namaste:has(> figure.chn-namaste-photo:not(.chn-photo-off)) {
      display: flex;
      flex-direction: column;
      min-height: 755px;
    }
    .chn-namaste:has(> figure.chn-namaste-photo) > .chn-namaste-cols {
      min-height: 0;
      flex: 0 0 auto;
    }
    .chn-namaste > figure.chn-namaste-photo {
      flex: 1 1 auto;
      position: relative;
      min-height: 260px;
      margin: 16px 0 0;
      overflow: hidden;
    }
    .chn-namaste > figure.chn-namaste-photo img.chn-namaste-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    /* ── "Trip Summary" page (see buildOpeningSectionsHtml) ─────────────────── */
    .chn-summary {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-inside: avoid;
      page-break-before: always;
      page-break-inside: avoid;
    }
    .chn-summary .chn-summary-top {
      display: flex;
      align-items: flex-start;
      gap: 30px;
    }
    .chn-summary .chn-summary-text {
      flex: 1 1 0;
      min-width: 0;
    }
    .chn-summary h2.chn-summary-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 18px;
    }
    .chn-summary h2.chn-summary-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-summary .chn-summary-text p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
      text-align: justify;
      margin: 0 0 16px;
    }
    .chn-summary figure.chn-summary-photo-tall {
      flex: 0 0 340px;
      width: 340px;
      height: 300px;
      margin: 0;
      overflow: hidden;
    }
    .chn-summary img.chn-summary-img {
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
      object-fit: cover;
      object-position: center;
    }

    /* ── "Trip Highlights" page (see buildOpeningSectionsHtml) ───────────────── */
    .chn-highlights {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-after: page;
      page-break-before: always;
      page-break-after: always;
    }
    /* Descriptive itinerary: Trip Highlights starts right after the Trip Summary text, not on a new page. */
    .chn-summary + .chn-highlights {
      break-before: auto;
      page-break-before: auto;
    }
    .chn-highlights h2.chn-highlights-title {
      break-after: avoid;
      page-break-after: avoid;
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 34px 0 22px;
    }
    .chn-highlights h2.chn-highlights-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-highlights .chn-highlights-grid {
      display: block;
    }
    .chn-highlights .chn-highlight {
      position: relative;
      padding-left: 20px;
      break-inside: avoid;
      page-break-inside: avoid;
      margin: 0 0 14px;
    }
    .chn-highlights .chn-highlight::before {
      content: "";
      position: absolute;
      left: 4px;
      top: 6px;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #f7941c;
    }
    .chn-highlights h3.chn-highlight-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 12.5pt;
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
      text-decoration: none;
      margin: 0 0 6px;
    }
    .chn-highlights .chn-highlight p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 12pt;
      line-height: 1.5;
      text-align: justify;
      margin: 0;
    }

    /* ── Client Itinerary "Itinerary:" list (see buildTripOverviewHtml) ───────── */
    .chn-itin { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-size: 9pt; line-height: 1.35; color: #000; text-align: left; }
    .chn-itin .chn-itin-title { font-weight: 700; margin: 0 0 8px; }
    .chn-itin .chn-itin-day { display: grid; grid-template-columns: 62px 1fr; column-gap: 8px; margin: 0 0 14px; break-inside: avoid; page-break-inside: avoid; }
    .chn-itin .chn-itin-daylabel { font-weight: 700; }
    .chn-itin .chn-itin-head { font-weight: 700; margin: 0 0 2px; }
    .chn-itin .chn-itin-row { display: grid; grid-template-columns: 118px 1fr; column-gap: 8px; }
    .chn-itin .chn-itin-lbl { text-align: right; }
    .chn-itin .chn-itin-val p { margin: 0; text-align: left; font-size: 9pt; line-height: 1.35; }
    .chn-itin .chn-itin-val a { color: #0563c1; text-decoration: underline; }

    /* ── "Trip Overview" page (see buildTripOverviewHtml) ────────────────────── */
    .chn-overview {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      page-break-before: always;
    }
    .chn-overview p.chn-ov-range {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 8pt;
      font-style: normal;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #f7941c;
      margin: 0 0 4px;
    }
    .chn-overview h2.chn-ov-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 26px;
    }
    .chn-overview h2.chn-ov-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-overview .chn-ov-head,
    .chn-overview .chn-ov-row {
      display: grid;
      grid-template-columns: 42px 100px 1fr 150px;
      column-gap: 10px;
      align-items: center;
    }
    /* Client Itinerary: rows/header without an accommodation cell use 3 columns. */
    .chn-overview .chn-ov-head:not(:has(.chn-ov-acc)),
    .chn-overview .chn-ov-row:not(:has(.chn-ov-acc)) {
      grid-template-columns: 42px 100px 1fr;
    }
    .chn-overview .chn-ov-head {
      font-size: 7pt;
      letter-spacing: 2.5px;
      font-weight: 700;
      color: #000;
      padding: 0 10px 10px;
    }
    .chn-overview .chn-ov-head .chn-ov-day,
    .chn-overview .chn-ov-head .chn-ov-date,
    .chn-overview .chn-ov-head .chn-ov-acc { text-align: center; }
    .chn-overview .chn-ov-head .chn-ov-day,
    .chn-overview .chn-ov-head .chn-ov-date {
      font-size: 7pt;
      font-style: normal;
      font-weight: 700;
      color: #000;
    }
    .chn-overview .chn-ov-row {
      padding: 12px 10px;
      margin: 0 0 6px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chn-overview .chn-ov-row:nth-of-type(even) { background: #fdf6e8; }
    .chn-overview .chn-ov-day {
      text-align: center;
      font-size: 10pt;
      font-weight: 700;
      color: #f7941c;
    }
    .chn-overview .chn-ov-date {
      text-align: center;
      font-size: 9pt;
      font-style: italic;
      color: #7a756f;
    }
    /* The date is plain editable text in the document editor; CKEditor keeps it
       wrapped in a <p>, so neutralise that paragraph's default margin. */
    .chn-overview .chn-ov-date p { margin: 0; }
    .chn-overview .chn-ov-act p,
    .chn-overview .chn-ov-acc p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.35;
      margin: 0;
    }
    .chn-overview .chn-ov-acc { text-align: center; }
    .chn-overview .chn-ov-acc p {
      font-size: 10pt;
      color: #6f7380;
    }
    /* "Day by Day Itinerary" rows: a bold activity title followed by its
       description paragraphs. Only matches cells that contain a bold title,
       so the Trip Overview rows above are untouched. */
    .chn-overview .chn-ov-act p:has(> strong) ~ p:not(:has(> strong)) {
      font-size: 10pt;
      line-height: 1.45;
      color: #4a4640;
      margin: 3px 0 0;
    }
    .chn-overview .chn-ov-act p:has(> strong) {
      font-size: 10pt;
      color: #000;
      margin: 10px 0 0;
    }
    .chn-overview .chn-ov-act p:has(> strong):first-child { margin-top: 0; }

    /* ── "Day by Day Itinerary" day blocks (see buildTripOverviewHtml) ───────────
       One block per day: "DAY 1: TITLE" (date on the right, booking PDF only), a short orange rule, an
       ACTIVITIES / ACCOMMODATION row, then the day's three paragraphs. Class names are allow-listed in
       RichTextEditor.tsx. */
    .chn-overview .chn-dd {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      margin: 0 0 30px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chn-overview .chn-dd-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      column-gap: 16px;
      margin: 0 0 22px;
    }
    .chn-overview .chn-dd-head p { margin: 0; }
    .chn-overview .chn-dd-title {
      font-size: 16px;
      font-weight: 700;
      line-height: 1.25;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      color: #000;
    }
    .chn-overview .chn-dd-title::after {
      content: "";
      display: block;
      width: 100px;
      border-top: 2px solid #f7941c;
      margin-top: 6px;
    }
    .chn-overview .chn-dd-num { color: #f7941c; }
    .chn-overview .chn-dd-date {
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 2.5px;
      color: #f7941c;
      white-space: nowrap;
    }
    .chn-overview .chn-dd-cols {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      column-gap: 16px;
      margin: 0 0 20px;
    }
    .chn-overview .chn-dd-col { max-width: 48%; }
    .chn-overview .chn-dd-col:first-child { text-align: left; }
    .chn-overview .chn-dd-col:last-child { text-align: right; }
    .chn-overview .chn-dd-label {
      margin: 0 0 8px;
      font-size: 7pt;
      font-weight: 700;
      letter-spacing: 2.5px;
      text-transform: uppercase;
      color: #f7941c;
    }
    .chn-overview .chn-dd-val {
      margin: 0;
      font-size: 9.5pt;
      font-weight: 700;
      line-height: 1.4;
      color: #000;
    }
    .chn-overview .chn-dd-body p {
      margin: 0 0 12px;
      font-size: 10pt;
      line-height: 1.45;
      color: #222;
      text-align: left;
    }
    .chn-overview .chn-dd-body p:last-child { margin-bottom: 0; }
    /* Whatever is last in a day adds no space of its own, so every day is followed by the same 30px gap. */
    .chn-overview .chn-dd > :last-child { margin-bottom: 0; }

    /* ── "Why travel with us" page (see WHY_TRAVEL_WITH_US_HTML) ─────────────── */
    .chn-why {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-after: page;
      page-break-before: always;
      page-break-after: always;
    }
    .chn-why h2.chn-why-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 26px;
    }
    .chn-why h2.chn-why-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-why .chn-why-row {
      display: flex;
      align-items: stretch;
      gap: 24px;
      margin: 0 0 20px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chn-why .chn-why-text {
      flex: 1 1 0;
      min-width: 0;
    }
    .chn-why h3.chn-why-heading {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10.5pt;
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
      text-decoration: none;
      margin: 0 0 8px;
    }
    .chn-why .chn-why-text p {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
      text-align: justify;
      margin: 0;
    }
    .chn-why figure.chn-why-photo {
      flex: 0 0 44%;
      position: relative;
      min-height: 150px;
      margin: 0;
      overflow: hidden;
    }
    .chn-why img.chn-why-img {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
      object-fit: cover;
    }

    /* ── Section photos: hidden until uploaded, text reflows into the freed space ──────────────
       The generated body ships every section photo frame with class chn-photo-off (no built-in
       photo). Uploading a picture for the slot in Edit PDF removes the class; "Hide image" adds it
       back (plus chn-photo-hidden). The rules below hide the frame and let the text use its space. */
    figure.chn-photo-off { display: none !important; }

    /* Empty section-photo slots carry a "Click to upload image" placeholder (an SVG tagged chn-upload-placeholder)
       so the editor/preview show the exact frame size. It must never print: the frame keeps its size, but is blank. */
    img[src*="chn-upload-placeholder"] { visibility: hidden; }

    /* Namaste from Nepal: no photo -> the two text columns become one balanced two-column flow. */
    .chn-namaste .chn-namaste-cols:has(figure.chn-namaste-photo.chn-photo-off),
    .chn-namaste:has(> figure.chn-namaste-photo.chn-photo-off) .chn-namaste-cols {
      display: block;
      column-count: 2;
      column-gap: 30px;
      min-height: 0;
    }
    .chn-namaste .chn-namaste-cols:has(figure.chn-namaste-photo.chn-photo-off) .chn-namaste-col,
    .chn-namaste:has(> figure.chn-namaste-photo.chn-photo-off) .chn-namaste-col {
      display: contents;
    }

    /* Trip Summary: route map / photo off -> the text runs the full width. */
    .chn-summary .chn-summary-top:has(figure.chn-summary-photo-tall.chn-photo-off) .chn-summary-text {
      flex: 1 1 100%;
    }

    /* The Trip Summary page now carries the Trip Highlights too, so the page ends right after it (the Highlights used to
       end the page themselves). Only for the new structure — bodies saved earlier keep their own flow. */
    .chn-summary:has(.chn-summary-side) {
      break-after: page;
      page-break-after: always;
    }

    /* Descriptive itinerary: Trip Highlights sits in the right-hand column, BELOW the route map (see buildOpeningSectionsHtml). */
    .chn-summary .chn-summary-side {
      flex: 0 0 340px;
      width: 340px;
      min-width: 0;
    }
    .chn-summary .chn-summary-side figure.chn-summary-photo-tall {
      flex: none;
      width: 340px;
      height: 300px;
    }
    .chn-summary .chn-summary-side .chn-highlights {
      break-before: auto;
      break-after: auto;
      page-break-before: auto;
      page-break-after: auto;
      margin-top: 22px;
    }
    .chn-summary .chn-summary-side .chn-highlights h2.chn-highlights-title {
      font-size: 24px;
      margin: 0 0 14px;
    }
    .chn-summary .chn-summary-side .chn-highlights .chn-highlight {
      padding-left: 16px;
      margin: 0 0 10px;
    }
    .chn-summary .chn-summary-side .chn-highlights .chn-highlight::before {
      top: 5px;
      width: 6px;
      height: 6px;
    }
    .chn-summary .chn-summary-side .chn-highlights h3.chn-highlight-title {
      font-size: 11.5pt;
      line-height: 1.3;
      margin: 0 0 4px;
    }
    .chn-summary .chn-summary-side .chn-highlights .chn-highlight p {
      font-size: 9pt;
    }

    /* Trip Overview: when the table ends on a page that is at least half empty, one photo frame (an upload slot like the
       other section photos) fills the foot of that page (placed by overviewGapPlanner.ts). No picture uploaded -> the
       frame is hidden in the PDF (chn-photo-off) and nothing is left behind. */
    .chn-ov-gap {
      width: 100%;
      margin: 26px 0 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chn-ov-gap:has(> figure.chn-photo-off) { display: none; }
    .chn-ov-gap figure.chn-ov-gap-photo {
      margin: 0;
      width: 100%;
      height: 320px;
      min-width: 0;
      overflow: hidden;
    }
    .chn-ov-gap img.chn-ov-gap-img {
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
      object-fit: cover;
      object-position: center;
    }

    /* Older saved bodies may still hold the removed Trip Summary wide photo / Trip Highlights photo band — never show them. */
    .chn-summary figure.chn-summary-photo-wide,
    .chn-highlights .chn-highlights-photos {
      display: none !important;
    }

    /* Why travel with us: photo off -> that row's text spans the full width (the flex text box already grows). */
    .chn-why .chn-why-row:has(figure.chn-why-photo.chn-photo-off) .chn-why-text {
      flex: 1 1 100%;
    }

    /* ── "Additional Information" pages (see ADDITIONAL_INFORMATION_HTML) ────── */
    .chn-addinfo {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-after: page;
      page-break-before: always;
      page-break-after: always;
    }
    .chn-addinfo h2.chn-addinfo-title {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      text-decoration: none;
      color: #000;
      margin: 0 0 34px;
    }
    .chn-addinfo h2.chn-addinfo-title em {
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
    }
    .chn-addinfo h3.chn-addinfo-heading {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10.5pt;
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
      text-decoration: none;
      margin: 30px 0 12px;
      padding-left: 8px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .chn-addinfo p,
    .chn-addinfo li {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10pt;
      line-height: 1.5;
      text-align: justify;
      margin: 0 0 14px;
    }
    .chn-addinfo ul {
      margin: 0 0 14px;
      padding-left: 22px;
    }
    .chn-addinfo li { margin: 0 0 4px; }

    /* Section titles in the generated body: every <h2> (Accommodation, Wellness,
       Meals, Weather Information, ...) uses the exact same title style as the
       Namaste / Trip Summary titles above. Extra air above a title that follows
       a paragraph/list so back-to-back sections don't collide. */
    p + h2, ul + h2, ol + h2 { margin-top: 30px; }

    /* "Quotes for Land Package": the title always starts its own page and the
       price table follows straight after it. The generic h2 keep-with-next
       (break-after: avoid) is switched off for this one title — with a tall
       table (one row per person in the group) it is what left the title
       alone on a page with the table pushed to the next one. The table itself
       still splits row by row and repeats its header. */
    /* "Services Excluded" is no longer forced onto a new page. It stays on the page where "Services Included"
       ends ONLY when that page is still less than half full at that point AND the whole Excluded section
       (title + list) fits in the rest of that page; otherwise it starts a fresh page. Plain CSS, so the live
       preview (Paged.js) and the downloaded PDF (Chromium) paginate it the same way:
       - the title is unbreakable and carries ~half a page of padding-bottom (pulled straight back by the
         equal negative margin-bottom, so nothing moves visibly). It can therefore only be placed where about
         half a page is still free; if less is left it moves, together with its list (title keeps-with-next),
         to the next page. Tuned for the 874px content area (1122 - 130 top - 118 bottom): one 37px title line +
         350px padding + the ~50px that trails the Included table = ~half a page. (No margin-top is set here, so the
         spacing above the title stays whatever the existing table / "p + h2" rules give it.)
       - the list is unbreakable too, so it also moves to the next page when it does not fit in what is left. */
    h2.chn-excluded-title {
      break-before: auto;
      page-break-before: auto;
      break-inside: avoid;
      page-break-inside: avoid;
      padding-bottom: 350px;
      margin-bottom: -324px;
    }
    h2.chn-excluded-title + ul,
    h2.chn-excluded-title + ol {
      break-inside: avoid;
      page-break-inside: avoid;
      /* The usual 14px under the list becomes padding (6px last-item margin + 8px = the same 14px), so it is part
         of the unbreakable box: a list that would end right at the page bottom moves to the next page instead of
         leaving a trailing margin that spills onto an empty page. */
      margin-bottom: 0;
      padding-bottom: 8px;
    }
    /* "Services Excluded" items are always shown as a bulleted list. The explicit list-style (and display: list-item on the
       items) keeps the bullets in the live preview and the editor, where the app's CSS reset removes list markers, as well
       as in the downloaded PDF. */
    h2.chn-excluded-title + ul,
    h2.chn-excluded-title + ol {
      list-style: disc outside;
      padding-left: 20px;
    }
    h2.chn-excluded-title + ul > li,
    h2.chn-excluded-title + ol > li {
      display: list-item;
      list-style: inherit;
    }
    h2.chn-quotes-title {
      break-before: page;
      page-break-before: always;
      break-after: auto;
      page-break-after: auto;
    }
    /* The table starts directly under the title: never a break between them (the title's own page break
       above is the only one), and the table (or CKEditor's figure.table wrapper around it) is allowed to
       split row by row — display:block + overflow:visible stop the wrapper behaving as one unbreakable
       box that jumps whole to the next page and leaves the title alone on a near-empty page. */
    h2.chn-quotes-title + figure.table,
    h2.chn-quotes-title + table.chn-table {
      break-before: auto;
      page-break-before: auto;
    }
    h2.chn-quotes-title + figure.table {
      display: block !important;
      overflow: visible !important;
      max-width: 100%;
      margin: 0 0 20px;
      break-inside: auto !important;
      page-break-inside: auto !important;
    }
    h2.chn-quotes-title + figure.table > table.chn-table,
    h2.chn-quotes-title + table.chn-table {
      break-inside: auto !important;
      page-break-inside: auto !important;
      margin-top: 0;
    }

    /* ── "Our Partners" page (see OUR_PARTNERS_HTML) ─────────────────────── */
    .chn-partners {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      color: #000;
      break-before: page;
      break-after: page;
      page-break-before: always;
      page-break-after: always;
    }
    .chn-partners .chn-partners-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      column-gap: 24px;
      row-gap: 34px;
      margin-top: 10px;
    }
    .chn-partners .chn-partner {
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chn-partners figure.chn-partner-logo {
      height: 110px;
      margin: 0 0 22px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .chn-partners img.chn-partner-img {
      display: block;
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      object-fit: contain;
    }
    .chn-partners p.chn-partner-name {
      font-family: "Playfair Display", Georgia, "Times New Roman", serif;
      font-size: 10.5pt;
      font-style: italic;
      font-weight: 400;
      color: #f7941c;
      margin: 0 0 8px;
    }
    .chn-partners p.chn-partner-text {
      font-size: 10pt;
      line-height: 1.5;
      text-align: center;
      margin: 0 0 12px;
    }
    .chn-partners p.chn-partner-site {
      font-size: 10pt;
      line-height: 1.5;
      text-align: center;
      margin: 0;
    }
    .chn-partners p.chn-partner-site a {
      font-style: italic;
      color: #f7941c;
      text-decoration: underline;
    }
  `;
}

  /**
   * "Services Included in the Package" — an "Overall Package Summary" table (CATEGORY | WHAT'S INCLUDED),
   * one short row per service category, WITHOUT any prices:
   *   Transportation · Accommodation · Sightseeing · Activities · Entrance Fees · Guides · Tour Leader ·
   *   Community Support
   * Every row is worked out from the plan's own selections (hotels, transport, guides, permits,
   * activities, day titles) and a category with nothing selected is simply left out. Flights are not
   * listed — they are quoted separately under "Additional Cost". Rendered with `table.chn-table` plus the
   * `chn-table-summary` modifier (left-aligned, fixed 30/70 columns — see bodyStyles()).
   *
   * Falls back to the old editable placeholder list when the plan has nothing selected yet, so the
   * section never renders as an empty table.
   */
  private buildServicesIncludedHtml(
    itinerary: Itinerary,
    sortedDays: ItineraryDay[],
    _agentNames: string[],
    _nprPerUsd: number,
  ): string {
    // The "Community Connect Fund contribution" row is part of every package summary. Set to false to
    // drop it.
    const INCLUDE_COMMUNITY_SUPPORT = true;

    const days = (sortedDays ?? []) as any[];
    const clean = (v: unknown) => String(v ?? '').trim();
    const unique = (list: string[]): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of list) {
        const v = clean(raw);
        const k = v.toLowerCase();
        if (v && !seen.has(k)) {
          seen.add(k);
          out.push(v);
        }
      }
      return out;
    };
    // "a", "a and b", "a, b and c"
    const joinList = (list: string[]): string =>
      list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

    // ── Transportation ──────────────────────────────────────────────────────────
    let airport = false;
    let sightseeingTransport = false;
    let intercity = false;
    for (const day of days) {
      for (const t of (day.transportSelections ?? []) as any[]) {
        if (!t.vendorId) continue;
        const text = [t.serviceName, t.vehicleTypeName, t.description, t.notes, t.vendorName].map(clean).join(' ');
        const isAirport = /airport/i.test(text);
        const isSight = /sight|city tour|local tour/i.test(text);
        if (isAirport) airport = true;
        if (isSight) sightseeingTransport = true;
        if (/inter-?city|highway|long.?drive/i.test(text) || (!isAirport && !isSight)) intercity = true;
      }
    }
    const transportParts: string[] = [];
    if (airport) transportParts.push('Airport transfers');
    if (intercity) transportParts.push(airport ? 'intercity transfers' : 'Intercity transfers');
    if (sightseeingTransport) {
      transportParts.push(airport || intercity ? 'sightseeing transportation' : 'Sightseeing transportation');
    }
    const hasTransport = days.some((d) => ((d.transportSelections ?? []) as any[]).some((t) => t.vendorId));
    const transportText = transportParts.length ? joinList(transportParts) : hasTransport ? 'Private vehicle transfers as per the itinerary' : '';

    // ── Accommodation ───────────────────────────────────────────────────────────
    const hotelNames = unique(
      days.flatMap((d) => ((d.hotelSelections ?? []) as any[]).filter((h) => h.vendorId).map((h) => clean(h.vendorName))),
    );
    const accommodationText = hotelNames.length
      ? `${hotelNames.length} ${plural(hotelNames.length, 'hotel/lodge/homestay arrangement', 'hotels/lodges/homestay arrangements')}`
      : '';

    // ── Sightseeing — destinations named in the day titles / activities / permits ─
    const PLACES = [
      'Kathmandu', 'Patan', 'Bhaktapur', 'Bungamati', 'Khokana', 'Kirtipur', 'Thimi', 'Panauti', 'Dhulikhel',
      'Namobuddha', 'Nagarkot', 'Bandipur', 'Pokhara', 'Chitwan', 'Lumbini', 'Gorkha', 'Tansen', 'Janakpur',
      'Lukla', 'Namche', 'Mustang', 'Annapurna', 'Everest', 'Ilam', 'Rara',
    ];
    const placeText = days
      .map((d) =>
        [
          d.title,
          ...((d.activities ?? []) as any[]).map((a) => a?.title),
          ...((d.activitySelections ?? []) as any[]).map((a) => a?.activityName),
          ...((d.permitSelections ?? []) as any[]).map((p) => `${clean(p?.serviceName)} ${clean(p?.permitName)}`),
        ]
          .map(clean)
          .join(' | '),
      )
      .join(' | ');
    const places = PLACES.map((p) => ({ p, i: placeText.search(new RegExp(`\\b${p}\\b`, 'i')) }))
      .filter((x) => x.i >= 0)
      .sort((a, b) => a.i - b.i)
      .map((x) => x.p);
    const sightseeingText = joinList(places);

    // ── Activities ──────────────────────────────────────────────────────────────
    const activityNames = unique(
      days.flatMap((d) => [
        ...((d.activitySelections ?? []) as any[]).filter((a) => a.activityId && clean(a.activityName)).map((a) => clean(a.activityName)),
        ...((d.activitySupplierSelections ?? []) as any[])
          .filter((a) => a.vendorId && clean(a.activityName) && !isPartnerInboundSelection(a))
          .map((a) => clean(a.activityName)),
      ]),
    );
    const activitiesText = joinList(activityNames);

    // ── Entrance fees ───────────────────────────────────────────────────────────
    const hasPermits = days.some((d) => ((d.permitSelections ?? []) as any[]).some((p) => p.serviceId));
    const entranceText = hasPermits ? 'Major sightseeing attraction entrance fees' : '';

    // ── Guides — full days + half-days ──────────────────────────────────────────
    let fullDays = 0;
    let halfDays = 0;
    for (const d of days) {
      for (const g of (d.guideSelections ?? []) as any[]) {
        if (!g.serviceId) continue;
        const text = [g.serviceName, g.roleName, g.shortDescription, g.notes].map(clean).join(' ');
        if (/half/i.test(text)) halfDays += 1;
        else fullDays += 1;
      }
    }
    let guidesText = '';
    if (fullDays > 0) {
      guidesText = `${fullDays} ${plural(fullDays, 'day', 'days')} of linguistic guide services`;
      if (halfDays > 0) guidesText += ` + ${halfDays} ${plural(halfDays, 'half-day', 'half-days')}`;
    } else if (halfDays > 0) {
      guidesText = `${halfDays} ${plural(halfDays, 'half-day', 'half-days')} of linguistic guide services`;
    }

    // ── Tour leader ─────────────────────────────────────────────────────────────
    const tourLeaderText = (itinerary as any)?.hasTourLeader ? 'Tour leader support throughout the itinerary' : '';

    const summary: Array<[string, string]> = [
      ['Transportation', transportText],
      ['Accommodation', accommodationText],
      ['Sightseeing', sightseeingText],
      ['Activities', activitiesText],
      ['Entrance Fees', entranceText],
      ['Guides', guidesText],
      ['Tour Leader', tourLeaderText],
    ];
    const filled = summary.filter(([, text]) => clean(text));
    if (!filled.length) return `<ul><li>List what's included…</li></ul>`;
    if (INCLUDE_COMMUNITY_SUPPORT) filled.push(['Community Support', 'Community Connect Fund contribution']);

    const bodyRows = filled
      .map(([category, text]) => `<tr><td>${escapeHtml(category)}</td><td>${escapeHtml(text)}</td></tr>`)
      .join('');
    return `<table class="chn-table chn-table-summary"><thead><tr><th>CATEGORY</th><th>WHAT'S INCLUDED</th></tr></thead><tbody>${bodyRows}</tbody></table>`;
  }

  private buildLandPackageSectionHtml(
    itinerary: Itinerary,
    sortedDays: ItineraryDay[],
    agentNames: string[],
    vatRate: number,
    nprPerUsd: number,
    opts: { heading: string; includeAdditionalCost: boolean },
    resolved: ResolvedDescriptions | null = null,
  ): string {
    const quotes = buildLandPackageQuotes(itinerary, sortedDays as any[], agentNames, nprPerUsd, vatRate);

    // Rendered as the same table style as the Trip Overview / Accommodation
    // (table.chn-table — see bodyStyles()): GROUP SIZE | PRICE PER PERSON.
    // PRICE PER PERSON = the Pricing sheet's "Final Quotes" row for that pax column when
    // markup is on, else its green "Total" row
    // (see buildLandPackageQuotes) — the same number on the Descriptive and Client
    // itineraries, for itineraries and for bookings.
    const landRows = quotes.paxList
      .map(
        (n, i) =>
          `<tr><td>${String(n).padStart(2, '0')} Paying Pax Group</td><td>${fmtMoneyWhole(quotes.landPerPax[i], 'USD')} per person</td></tr>`,
      )
      .join('');

    const singleSupplementLine = quotes.singleSupplementUsd > 0
      ? fmtMoneyRounded(quotes.singleSupplementUsd, 'USD')
      : '[Add surcharge]';

    // Every contributing airline selection is its own line item — domestic
    // and international are never summed together, and two selections of
    // the same type are never merged into one combined figure either. Each
    // line shows that one selection's own per-person price. Domestic lines
    // are listed before international ones for a stable, predictable order.
    // Order: domestic → international → charter.
    const flightRank = (l: { isInternational: boolean; isCharter?: boolean }) =>
      l.isCharter ? 2 : l.isInternational ? 1 : 0;
    const orderedFlightLines = [...quotes.flightLines].sort(
      (a, b) => flightRank(a) - flightRank(b),
    );
    const AIRCRAFT_LABELS: Record<string, string> = { helicopter: 'Helicopter', 'fixed-wing': 'Fixed-wing aircraft', other: 'Other' };
    const flightRowsHtml = orderedFlightLines
      .map((line) => {
        const prefix = line.isCharter
          ? 'Charter Flight Fare'
          : line.isForeigner
            ? 'Foreigner Flight Fare'
            : line.isInternational ? 'International Flight Fare' : 'Domestic Flight Fare';
        const amountUsd = line.perPax[line.perPax.length - 1];

        // Charter details (aircraft kind from the service's sector, operator, office notes) so the client
        // sees what the charter is, not just a price. Other fares only get the operator / notes when present.
        const details: string[] = [];
        if (line.isCharter) {
          const sectors: any[] = ((line.serviceId ? resolved?.serviceById.get(line.serviceId) : undefined) as any)?.airlineV2?.sectors ?? [];
          const sector =
            sectors.find((sec) => line.sectorId && (sec?.id === line.sectorId || sec?.inventorySectorId === line.sectorId)) ??
            sectors.find((sec) => line.label && sec?.sectorName === line.label) ??
            sectors[0];
          const aircraft = AIRCRAFT_LABELS[String(sector?.aircraftType ?? '')] ?? (sector?.aircraftType ? String(sector.aircraftType) : '');
          if (aircraft) details.push(`Aircraft: ${aircraft}`);
        }
        const operator = String(line.vendorName ?? '').trim();
        if (operator && operator !== String(line.label ?? '').trim()) details.push(`Operator: ${operator}`);
        const noteText = String(line.notes ?? '').trim();
        if (noteText) details.push(noteText);
        const detailHtml = details.map((d) => `<p><em>${escapeHtml(d)}</em></p>`).join('');

        const labelHtml = `${prefix}${line.label ? ` – ${escapeHtml(line.label)}` : ''}`;
        return `<tr><td>${detailHtml ? `<p>${labelHtml}</p>${detailHtml}` : labelHtml}</td><td>${fmtMoneyRounded(amountUsd, 'USD')} per person</td></tr>`;
      })
      .join('');

    const additionalCostHtml = opts.includeAdditionalCost && orderedFlightLines.length > 0
      ? `
        <h3>Additional Cost:</h3>
        <table class="chn-table"><thead><tr><th>FLIGHT</th><th>PRICE PER PERSON</th></tr></thead><tbody>${flightRowsHtml}</tbody></table>
        <p><em>** Note: Flight fare are subject to change without prior notice at the time of issuing flight ticket. We will notify the change in flight fare as we receive.</em></p>
      `
      : '';

    return `
      <h2 class="chn-quotes-title">${opts.heading}</h2>
      <table class="chn-table"><thead><tr><th>GROUP SIZE</th><th>PRICE PER PERSON</th></tr></thead><tbody>${landRows || '<tr><td>N/A</td><td>&nbsp;</td></tr>'}<tr><td>Single Room Supplement Surcharge</td><td>${singleSupplementLine} per single room occupied</td></tr></tbody></table>
      ${additionalCostHtml}
    `;
  }

  private buildShortDetailBodyHtml(
    itinerary: Itinerary,
    days: ItineraryDay[],
    agentNames: string[],
    vatRate: number,
    nprPerUsd: number,
    resolved: ResolvedDescriptions | null = null,
    openingHtml = '',
  ): string {
    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const landPackageHtml = this.buildLandPackageSectionHtml(itinerary, sortedDays, agentNames, vatRate, nprPerUsd, {
      heading: 'Quotes for Land Package <em>Based on</em>',
      includeAdditionalCost: true,
    }, resolved);

    // Client Itinerary body (after the cover page, which is rendered separately):
    //   1. Trip Overview — day / date / activity / accommodation / room category / meals
    //   2. Trip Highlights (from the shared opening builder, highlightsOnly — arrival / departure on top, no photos)
    //   3. Quotes for Land Package (same section as the Descriptive Itinerary)
    //   4. Services Included / Services Excluded
    // No Day by Day section, Why-travel-with-us, Additional Information or partners.
    return `
      ${this.buildTripOverviewHtml(itinerary, sortedDays, 'client', new Map(), resolved)}

      ${openingHtml}

      ${landPackageHtml}

      <h2>Services Included in the <em>Package</em></h2>
      ${this.buildServicesIncludedHtml(itinerary, sortedDays, agentNames, nprPerUsd)}

      <h2 class="chn-excluded-title">Services Excluded in the <em>Package</em></h2>
      ${SERVICES_EXCLUDED_LIST_HTML}
    `;
  }

  /**
   * Page 1 of the document — a clean white cover: Community Homestay Network
   * + Community Connect logos centred at the top, the trip title in brand
   * orange, the route as an italic subtitle, the travel dates, and the
   * uploaded cover image filling the lower ~two thirds of the page.
   * Geometry mirrors ItineraryCoverPreview.tsx (793 x 1122 CSS px = A4 @96dpi)
   * so the live preview and the downloaded PDF match.
   */
  buildCoverHtml(itinerary: Itinerary, coverImageUrl?: string | null, headerLogos?: HeaderLogoUrls): string {
    const title = escapeHtml(itinerary.coverTitle || buildDefaultCoverTitle(itinerary) || 'Untitled itinerary');
    const subtitle = escapeHtml(itinerary.coverSubtitle ?? buildDefaultCoverSubtitle(itinerary.days));
    const dateLine = escapeHtml(buildCoverDateLine(itinerary));
    const uploadedCoverUrl = resolveImageSrcForRender(coverImageUrl);
    const resolvedCoverImageUrl = uploadedCoverUrl || COVER_DEFAULT_BG();

    // Proposal block: two editable fields (proposalFor, proposalValidity) and
    // three read-only ones pulled from the itinerary. Empty fields are left out
    // rather than printed as blanks.
    const proposalCell = (label: string, value: string) =>
      value ? `<div class="proposal-cell"><p class="proposal-label">${label}</p><p class="proposal-value">${escapeHtml(value)}</p></div>` : '';
    const proposalRow1 = [
      proposalCell('Proposal for', (itinerary.proposalFor ?? '').trim()),
    ].join('');
    const proposalRow2 = [
      proposalCell('Proposal date', buildProposalDateLabel(itinerary.createdAt)),
      proposalCell('Proposal validity', buildProposalDateLabel(itinerary.proposalValidity)),
      proposalCell('Group size', itinerary.groupSize ? `${itinerary.groupSize} Pax` : ''),
    ].join('');
    const proposalHtml =
      proposalRow1 || proposalRow2
        ? `<div class="proposal">${proposalRow1 ? `<div class="proposal-row">${proposalRow1}</div>` : ''}${proposalRow2 ? `<div class="proposal-row">${proposalRow2}</div>` : ''}</div>`
        : '';
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  .cover { position: relative; width: 793px; height: 1122px; overflow: hidden; background: #ffffff; }
  .cover-logos { position: absolute; top: 78px; left: 0; right: 0; height: 84px; display: flex; justify-content: center; align-items: center; gap: 40px; }
  .cover-logos img { height: 76px; width: auto; object-fit: contain; }
  .cover-text { position: absolute; top: 196px; left: 48px; right: 48px; text-align: center; }
  .cover-text .title { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-weight: 900; font-size: 46px; line-height: 1.05; color: #f7941c; margin: 0; text-transform: uppercase; word-break: break-word; }
  .cover-text .subtitle { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-style: italic; font-size: 30px; color: #6f675f; margin: 20px 0 0; }
  .cover-text .dates { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-weight: 700; font-size: 20px; letter-spacing: 0.32em; color: #c9690a; margin: 26px 0 0; text-transform: uppercase; }
  .proposal { width: 620px; margin: 30px auto 0; padding: 14px 0; border-top: 1px solid #f0cfa3; border-bottom: 1px solid #f0cfa3; }
  .proposal-row { display: flex; justify-content: center; }
  .proposal-row + .proposal-row { margin-top: 12px; }
  .proposal-cell { flex: 1 1 0; min-width: 0; padding: 0 12px; text-align: center; }
  .proposal-cell + .proposal-cell { border-left: 1px solid #f3dfc2; }
  .proposal-label { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-weight: 700; font-size: 9.5px; letter-spacing: 0.2em; color: #c9690a; margin: 0 0 4px; text-transform: uppercase; }
  .proposal-value { font-family: "Playfair Display", Georgia, "Times New Roman", serif; font-size: 16px; line-height: 1.25; color: #3b352f; margin: 0; max-height: 40px; overflow: hidden; word-break: break-word; }
  .cover-photo { position: absolute; left: 0; right: 0; bottom: 0; height: ${COVER_PHOTO_HEIGHT}px; }
  /* The default background has a white sky — fade its top edge so the cropped pagoda dissolves into the page. */
  .cover-photo.is-default img { -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 90px); mask-image: linear-gradient(to bottom, transparent 0, #000 90px); }
  .cover-photo img { width: 100%; height: 100%; object-fit: cover; object-position: center bottom; display: block; }
</style>
</head>
<body>
  <div class="cover">
    <div class="cover-logos">
      <img src="${resolveHeaderLogo(headerLogos?.left, HEADER_LOGO_LEFT)}" />
      <img src="${resolveHeaderLogo(headerLogos?.right, HEADER_LOGO_RIGHT)}" />
    </div>
    <div class="cover-text">
      <p class="title">${title}</p>
      ${SHOW_COVER_SUBTITLE && subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}
      ${dateLine ? `<p class="dates">${dateLine}</p>` : ''}
      ${proposalHtml}
    </div>
    ${resolvedCoverImageUrl ? `<div class="cover-photo${uploadedCoverUrl ? '' : ' is-default'}"><img src="${resolvedCoverImageUrl}" /></div>` : ''}
  </div>
</body></html>`;
  }

  buildBodyDocumentHtml(bodyHtml: string): string {
    return this.wrapResolvedBodyHtml(this.resolveBodyHtmlForRender(bodyHtml));
  }

  /** Runs every stored->render HTML fixup, once, in the one fixed order
   *  every caller needs (buildBodyDocumentHtml and renderWysiwygPdfBuffer
   *  both share this single-pass body render now) — see each fixup
   *  function's own doc comment for what it fixes. */
  private resolveBodyHtmlForRender(bodyHtml: string): string {
    return rewriteHtmlImgSrcsForRender(
      resolveNamastePhotoForRender(resolveWeatherImageForRender(
        upgradeGalleryPhotoFigures(upgradeDayPhotoFigures(stripDayPhotoPlaceholderFigures(markEmptyPhotoFramesOff(stripWeatherInformationSection(markServicesExcludedTitle(tidyDayByDayHtml(bodyHtml || ''))))))),
      )),
    );
  }

  /**
   * Fixed-position header/footer bands, painted as ordinary body HTML
   * instead of via Puppeteer's page.pdf() `headerTemplate`/`footerTemplate`
   * option. `position: fixed` elements repeat on every physical page a
   * single page.pdf() call paginates into — that's native Chromium print
   * behaviour, not something specific to Puppeteer's template API — so
   * using it here means the header/footer band is just another part of
   * this page's own DOM, painted *before* (i.e. underneath, in normal
   * paint order) the flowing `.doc` content that comes after it in the
   * markup. That's what actually lets a `pdf-bleed-top`/`pdf-bleed-bottom`
   * photo's negative margin (see the "Bleed variants" rule in
   * bodyStyles()) paint OVER this band on the one page it lands on:
   * Puppeteer's headerTemplate/footerTemplate is a separate compositing
   * layer normal page content can never reach into, which is exactly why
   * this file used to carve every bleed photo out into its own fully
   * separate, margin:0, content-free page instead (the removed
   * splitBodyIntoRenderSegments()/buildBleedImagePageHtml() — no longer
   * needed now that a single continuous body render can bleed into its
   * own header/footer band directly, matching the live Paged.js preview).
   * `.doc`'s padding (see bodyStyles()) reserves exactly this band's
   * height so ordinary content never renders underneath it.
   */
  private headerFooterBandsHtml(headerLogos?: HeaderLogoUrls): string {
    return `
  <div class="pdf-header-band">
    <img src="${resolveHeaderLogo(headerLogos?.left, HEADER_LOGO_LEFT)}" />
    <img src="${resolveHeaderLogo(headerLogos?.right, HEADER_LOGO_RIGHT)}" />
  </div>
  <div class="pdf-footer-band"><img src="${FOOTER_STRIP()}" /></div>`;
  }

  /** Wraps already-resolved body HTML (resolveBodyHtmlForRender has already
   *  run on it — this does NOT re-run it) in the shared doc shell/
   *  stylesheet, including the fixed header/footer bands above. Used both
   *  for buildBodyDocumentHtml() and for the whole body in
   *  renderWysiwygPdfBuffer() — always ONE page.pdf() call for the entire
   *  body now, no matter how many bleed photos it contains. */
  private wrapResolvedBodyHtml(resolvedBodyHtml: string, headerLogos?: HeaderLogoUrls): string {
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
<body>${this.headerFooterBandsHtml(headerLogos)}
  <table class="doc-table">
    <thead><tr><td class="doc-head-space"></td></tr></thead>
    <tfoot><tr><td class="doc-foot-space"></td></tr></tfoot>
    <tbody><tr><td class="doc">${resolvedBodyHtml}</td></tr></tbody>
  </table>
</body></html>`;
  }

  /**
   * Renders the WYSIWYG document (cover + body) to a single merged PDF
   * buffer. The cover always gets its own clean, margin:0/no-header-footer
   * page (buildCoverHtml() paints its own logos directly into the page's
   * HTML, same as the body now does).
   *
   * The ENTIRE body — however many physical pages it paginates into, and
   * however many `pdf-bleed-top`/`pdf-bleed-bottom` photos it contains — is
   * now rendered with a single page.pdf() call, margin:0, using
   * headerFooterBandsHtml()'s fixed-position bands instead of Puppeteer's
   * headerTemplate/footerTemplate option. That's what actually lets a
   * bleed photo share its page with ordinary content: Puppeteer's
   * headerTemplate/footerTemplate paints as a separate layer body content
   * can never reach into, which is why this used to split the body apart
   * at every bleed photo and render each one on its own dedicated,
   * content-free page (see the removed splitBodyIntoRenderSegments()/
   * buildBleedImagePageHtml()/per-segment loop) — every bleed photo took
   * an entire page to itself no matter which edge it was meant to bleed
   * off of. A single continuous render with the bands baked into the body
   * HTML doesn't have that limitation, and it's also simpler: one
   * Puppeteer page for the whole body, same as the cover.
   */
  async renderWysiwygPdfBuffer(itinerary: Itinerary, coverImageUrl?: string | null, headerLogos?: HeaderLogoUrls): Promise<Buffer> {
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

    const coverHtml = this.buildCoverHtml(itinerary, coverImageUrl, headerLogos);
    const resolvedBodyHtml = this.resolveBodyHtmlForRender(itinerary.pdfBodyHtml || '');
    const zeroMargin = { top: '0px', bottom: '0px', left: '0px', right: '0px' };

    const browser = await puppeteer.launch({
      headless: 'new',
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    try {
      const pdfBuffers: Buffer[] = [];

      const coverPage = await browser.newPage();
      await setPdfPageContent(coverPage, coverHtml);
      await waitForImagesToLoad(coverPage);
      await downscaleOversizedImages(coverPage);
      pdfBuffers.push(await coverPage.pdf({ format: 'A4', printBackground: true, margin: zeroMargin, timeout: PDF_PRINT_TIMEOUT_MS }));
      await coverPage.close();

      const bodyPage = await browser.newPage();
      await setPdfPageContent(bodyPage, this.wrapResolvedBodyHtml(resolvedBodyHtml, headerLogos));
      await waitForImagesToLoad(bodyPage);
      await downscaleOversizedImages(bodyPage);
      pdfBuffers.push(await bodyPage.pdf({ format: 'A4', printBackground: true, margin: zeroMargin, timeout: PDF_PRINT_TIMEOUT_MS }));
      await bodyPage.close();

      const merged = await PDFLib.PDFDocument.create();
      for (const src of pdfBuffers) {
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