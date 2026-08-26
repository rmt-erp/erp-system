import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Itinerary, ItineraryDay } from '../entities/itinerary.entity';
import type { ItineraryPdfImage } from '../entities/itinerary-pdf-image.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Service } from '../../services/entities/service.entity';
import { Activity, Agent } from '../../inventory/entities/inventory.entity';
import { FinancialPolicy } from '@app/settings';
import { buildLandPackageQuotes, DEFAULT_NPR_PER_USD } from '../utils/land-package-pricing.util';
import { resolveImageSrcForRender, rewriteHtmlImgSrcsForRender, waitForImagesToLoad, setPdfPageContent, pdfTemplateAssetDataUri } from '../../shared/pdf-render.util';

/** Which body variant buildDefaultBodyHtml() assembles — see the dropdown next to "Regenerate from Itinerary" in ItineraryPdfEditor.tsx. */
export type BodyDetailLevel = 'full' | 'short';

// ── Brand assets for the repeating header/footer bands ──────────────────────
function assetDataUri(filename: string, mime: string): string {
  return pdfTemplateAssetDataUri(__dirname, filename, mime);
}

const HEADER_LOGO_LEFT = () => assetDataUri('header-logo-left.png', 'image/png');
const HEADER_LOGO_RIGHT = () => assetDataUri('header-logo-right.png', 'image/png');
const FOOTER_STRIP = () => assetDataUri('footer-strip.jpg', 'image/jpeg');
const WEATHER_GRAPHIC = () => assetDataUri('weather.png', 'image/png');

const HEADER_BAND_HEIGHT = 110;
const FOOTER_BAND_HEIGHT = 130;
const SIDE_MARGIN = 60;
const HEADER_LOGO_HEIGHT = 46;
const FOOTER_STRIP_HEIGHT = 50;

const FRONTEND_WEATHER_IMAGE_SRC = '/pdf-assets/weather.png';

function resolveWeatherImageForRender(html: string): string {
  if (!html.includes(FRONTEND_WEATHER_IMAGE_SRC)) return html;
  return html.split(FRONTEND_WEATHER_IMAGE_SRC).join(WEATHER_GRAPHIC());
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
// (see that function's doc comment). MUST stay numerically identical to the
// frontend copy or a slot's bleed edge could flip between the live preview
// and the downloaded PDF.
const GALLERY_BLEED_SEQUENCE = ['top', 'bottom', 'center', 'bottom'] as const;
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
      if (/\bpdf-bleed-(top|bottom|center)\b/.test(classAttr)) return match;
      const variant = galleryBleedVariantForSlot(Number(slotStr));
      return `<figure class="${classAttr} pdf-bleed-${variant}"${attrs}`;
    },
  );
}

/**
 * One piece of the body document, in original document order, split apart
 * so renderWysiwygPdfBuffer() can give every `pdf-bleed-top`/
 * `pdf-bleed-bottom` photo (day photo or gallery photo — see
 * buildDayImageFigure()/buildGalleryImageFigureHtml() and the "Bleed
 * variants" comment in bodyStyles()) its own dedicated, margin:0,
 * no-header/footer Puppeteer page — the same treatment buildCoverHtml()
 * already gets — instead of trying to paint over the header/footer
 * template layer from inside a normal margined body page, which Chromium
 * doesn't allow (see splitBodyIntoRenderSegments()'s doc comment).
 * `pdf-bleed-center` figures are deliberately NOT split out here: they
 * don't bleed vertically (no header/footer overlap to reach), so the
 * existing single-page-per-segment left/right negative-margin CSS already
 * renders them correctly in the download exactly as-is.
 */
type BodyRenderSegment = { type: 'content'; html: string } | { type: 'bleed-image'; imgSrc: string };

/**
 * Splits already-resolved body HTML (i.e. after
 * stripDayPhotoPlaceholderFigures/upgradeDayPhotoFigures/
 * upgradeGalleryPhotoFigures/resolveWeatherImageForRender/
 * rewriteHtmlImgSrcsForRender have all already run — see
 * ItineraryPdfService#resolveBodyHtmlForRender) into an ordered sequence of
 * plain-content chunks and single bleed-image markers, at every
 * `pdf-bleed-top`/`pdf-bleed-bottom` figure. Each chunk is later rendered
 * as its own independent Puppeteer page.pdf() call and the results are
 * stitched back together in this same order with pdf-lib — see
 * renderWysiwygPdfBuffer() below.
 *
 * Only figures actually carrying `pdf-bleed-top`/`pdf-bleed-bottom` are
 * pulled out; a `pdf-bleed-center` figure, or any ordinary CKEditor-inserted
 * image, is left exactly where it is, folded into whichever content chunk
 * surrounds it — those never need to reach past this page's own margins
 * top-to-bottom, so there's nothing for splitting them out to gain.
 */
function splitBodyIntoRenderSegments(html: string): BodyRenderSegment[] {
  const segments: BodyRenderSegment[] = [];
  if (!html) return segments;

  const figureRe = /<figure\b[^>]*class="([^"]*)"[^>]*>[\s\S]*?<\/figure>/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = figureRe.exec(html))) {
    const classAttr = match[1] || '';
    if (!/\bpdf-bleed-(top|bottom)\b/.test(classAttr)) continue; // leave center/plain figures inline

    const before = html.slice(cursor, match.index);
    if (before.trim()) segments.push({ type: 'content', html: before });

    const imgSrcMatch = match[0].match(/<img\b[^>]*\bsrc="([^"]*)"/i);
    if (imgSrcMatch?.[1]) {
      segments.push({ type: 'bleed-image', imgSrc: imgSrcMatch[1] });
    } else {
      // Shouldn't happen — these figures always wrap exactly one <img> —
      // but if it ever does, keep the figure as ordinary content instead
      // of silently dropping it.
      segments.push({ type: 'content', html: match[0] });
    }
    cursor = figureRe.lastIndex;
  }

  const rest = html.slice(cursor);
  if (rest.trim()) segments.push({ type: 'content', html: rest });

  return segments;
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

function fmtMoney(n: number, currency: string): string {
  return `${currency} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

function splitDestinationSegments(destinations: string[]): string[] {
  const out: string[] = [];
  for (const d of destinations) {
    for (const part of d.split('-').map((p) => p.trim()).filter(Boolean)) {
      if (out[out.length - 1] !== part) out.push(part);
    }
  }
  return out;
}

function isHomestay(accommodationName: string): boolean {
  return /homestay|\bch\b/i.test(accommodationName);
}

const RMT_INTRO_HTML = `
  <p>Namaste from Nepal!</p>
  <p>At Royal Mountain Travel (RMT), we believe in the power of change through tourism.</p>
  <p>Established in 2005, Royal Mountain Travel is a Nepal‑based tour operator renowned for its steadfast commitment to sustainable tourism and community empowerment. Guided by internationally recognized accreditations including Travelife, Skal International, PATA, and IIPT, our team of travel experts designs transformative journeys across Nepal, Tibet, and Bhutan.</p>
  <p>At the heart of our approach is a deep dedication to Community Empowerment, Environmental Stewardship and Giving Back. Through initiatives like our Community Homestay Network that has impacted over 2000 beneficiaries, featuring over 40 community homestays and 10 artisan experiences across several rural and urban communities led primarily by women, we continuously champion authentic cultural engagement and socioeconomic upliftment. From replacing single-use plastics on expeditions to piloting electric vehicles and supporting local conservation efforts, we weave sustainability into every facet of our operations.</p>
  <p>Since our inception, we have curated journeys that celebrate Nepal's iconic natural beauty and cultural heritage, while creating meaningful opportunities for travelers to connect with local communities on a deeper level.</p>
`;

const RMT_GENERAL_INFO_HTML = `
  <h3>Wellness</h3>
  <p>Avata Wellness is a sanctuary for balance and renewal, offering yoga, meditation, sound healing, spa therapies, and nature walks in a serene setting. At its heart is Nourish by Avata, a vegan and vegetarian restaurant serving creative plant-based cuisine in a calm, inviting atmosphere. Together, these experiences make Avata a unique destination for holistic wellbeing in Nepal.</p>

  <h3>Meals</h3>
  <p>While staying at hotels in Nepal, guests can expect a wide variety of meals ranging from traditional Nepali dishes to popular international cuisines such as Indian, Chinese, and Continental. Most hotels offer buffet breakfasts and à la carte options for lunch and dinner, prepared by professional chefs with a focus on comfort and flavour. Depending upon the lunch place of the day, especially while you are on an excursion, the guide may suggest you some delicacies. The quality of meals prepared may not be of the quality like you may find in big cities of Nepal but they will be delicious and hygienically prepared.</p>
  <p>At community homestays, meals are a warm and authentic part of the cultural experience. Guests are served freshly prepared home-cooked meals made with locally sourced ingredients. Typical dishes include dal bhat (lentils and rice), seasonal vegetables, pickles, and sometimes local specialities of the destination. Meals are often shared with the host family, offering a deeper connection to local customs and everyday life.</p>

  <h3>Transportation</h3>
  <p>In order to meet the safety standards, we have been working to make sure that the vehicles used during the tours are of high quality. We have a fleet of our own vehicles and we continuously make sure that the vehicles are in good condition. All safety requirements such as first aid box, fire extinguishers, and seat belts are available in every vehicle of ours. We annually give First Aid Training to our drivers too. First Aid Training is provided by Red Cross Society of Bhaktapur, which is a branch of Nepal Red Cross Society. Our drivers are well trained to make sure that your journey is safe and smooth.</p>

  <h3>Guide and Support Staff</h3>
  <p>Our tour guides are all well trained and well-educated. They all have gained their professional license from the Government of Nepal to tour in Nepal. In addition to their professional license, we train them to provide magical, unique and unforgettable experiences to clients whether it is during their sightseeing tours in historical sites or hikes through the beautiful landscapes.</p>

  <h3>Money Exchange</h3>
  <p>As currency exchange rates in Asia fluctuate often we ask that you refer to the following website for daily exchange rates: www.xe.com. There are many ATM machines that accept both Visa and MasterCard but these are limited to major cities. Major credit cards are accepted in most shops but they may charge a 2-4% transaction fee.</p>

  <h3>Tipping</h3>
  <p>It is customary in Asia to tip service providers such as waiters, at approximately 10%, depending on the service. Tipping is expected, though not compulsory, and shows an expression of satisfaction with the people who have assisted you on your tour. Although it may not be customary to you, it is of considerable significance to the people who will take care of you during your travels.</p>
  <p>Recommendations for tipping drivers and local guides would range from $4-$7 USD per person per day depending on the quality and length of the service. Also at the end of each trip if you felt your Community Homestay guide did an outstanding job, tipping is appreciated. The amount is entirely a personal preference; however, as a guideline $7-10 USD per day, can be used.</p>

  <h3>Health</h3>
  <p>There are no specific health requirements for entry into Nepal. However, you should consult your doctor for up-to-date information regarding vaccinations and medications for any reasonably foreseeable illnesses whilst traveling in Nepal.</p>
  <p>Be aware that some drugs, including anti-malarial, have side effects at altitude. Please discuss this carefully with your doctor.</p>

  <h3>Visas</h3>
  <p>Please note it is your responsibility to arrange visas before you travel. Below are the visa requirements at the time of printing. NEPAL: All foreign nationals (except Indians) require a visa to enter Nepal. Visas are obtainable from embassies abroad or on arrival at Kathmandu's Tribhuvan airport. If getting the visa at the airport be prepared for long queues. You will also need to provide one passport photo and the following fees in US dollars' cash only: multiple entry visa valid for 15 days - US $30: multiple Entry Visa for 30 days - US $50 and multiple entry visa valid for 90 days - US $125.</p>

  <h3>Weather Information</h3>
  <p>Nepal has a generally temperate climate, but varying altitudes lead to distinct variations. The monsoon sweeps up from India each summer, making mid-June to mid-September humid and wet.</p>
  <p>Winter (December-February) winter is cold and you will need to be prepared, but the air is very clear providing the best mountain views.</p>
  <p>Spring (March-May) Days are increasingly warm; mist and clouds are not uncommon.</p>
  <p>Summer (June-August) The monsoon season. It will rain every day, although not all day.</p>
  <p>Autumn (September - November) the most pleasant season, in which days are warm but not hot and skies are clear.</p>
`;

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

  async buildDefaultBodyHtml(
    itinerary: Itinerary,
    days: ItineraryDay[],
    detailLevel: BodyDetailLevel = 'full',
    images: Pick<ItineraryPdfImage, 'dayNumber' | 'imageUrl'>[] = [],
  ): Promise<string> {
    const agentNames = await this.resolveAgentNames(itinerary);
    const vatRate = await this.resolveVatRate();
    const imagesByDay = dayImageMap(images);

    if (detailLevel === 'short') {
      return this.buildShortDetailBodyHtml(itinerary, days, agentNames, vatRate);
    }

    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const resolved = await this.resolveDescriptions(sortedDays);
    const landPackageHtml = this.buildLandPackageSectionHtml(itinerary, sortedDays, agentNames, vatRate, {
      heading: 'QUOTES FOR LAND PACKAGE BASED ON:',
      includeAdditionalCost: true,
    });
    const duration = sortedDays.length
      ? `${sortedDays.length} Days / ${Math.max(sortedDays.length - 1, 0)} Nights`
      : '';
    const route = deriveRoute(sortedDays);
    const nightsTable = deriveNightsTable(sortedDays);

    const destinations = splitDestinationSegments(deriveDestinationList(sortedDays));
    const firstDestination = destinations[0] ?? itinerary.destination ?? 'Nepal';
    const lastDestination = destinations[destinations.length - 1] ?? firstDestination;
    const midDestinations = destinations.slice(1, -1);
    const destinationTour = destinations.length > 1 ? destinations.join(', ') : (itinerary.destination ?? firstDestination);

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

        for (const h of day.hotelSelections ?? []) {
          const vendor = resolved.vendorById.get(h.vendorId);
          for (const room of h.rooms ?? []) {
            const desc = roomTypeDescription(vendor, room.roomTypeName);
            if (desc) lines.push(`<p><em><strong>${escapeHtml(h.vendorName)} — ${escapeHtml(room.roomTypeName)}: </strong>${escapeHtml(desc)}</em></p>`);
          }
        }
        for (const t of day.transportSelections ?? []) {
          const service = t.serviceId ? resolved.serviceById.get(t.serviceId) : undefined;
          const desc = transportDescription(service, t.vehicleTypeId);
          lines.push(`<p><strong>Transport: </strong>${escapeHtml(t.vendorName)}${t.vehicleTypeName ? ` (${escapeHtml(t.vehicleTypeName)})` : ''}</p>`);
          lines.push(`<p><em>${escapeHtml(t.description)}</em></p>`);
        }
        for (const air of day.airlineSelections ?? []) {
          const vendor = resolved.vendorById.get(air.vendorId);
          const service = air.serviceId ? resolved.serviceById.get(air.serviceId) : undefined;
          const desc = airlineDescription(service, vendor);
          lines.push(`<p><strong>Airline: </strong>${escapeHtml(air.vendorName)}${air.sectorName ? ` — ${escapeHtml(air.sectorName)}` : ''}${air.flightNumber ? ` (${escapeHtml(air.flightNumber)})` : ''}</p>`);
          if (desc) lines.push(`<p><em>${escapeHtml(desc)}</em></p>`);
        }
        for (const p of day.permitSelections ?? []) {
          const service = resolved.serviceById.get(p.serviceId);
          const desc = permitDescription(service, p.permitName ?? p.serviceName);
          lines.push(`<p><strong>Permit: </strong>${escapeHtml(p.permitName ?? p.serviceName)}</p>`);
          lines.push(`<p><em>${escapeHtml(p.shortDescription)}</em></p>`);
        }
        for (const g of day.guideSelections ?? []) {
          const service = resolved.serviceById.get(g.serviceId);
          const desc = guideDescription(service);
          lines.push(`<p><strong>Guide: </strong>${escapeHtml(g.serviceName)}${g.roleName ? ` — ${escapeHtml(g.roleName)}` : ''}</p>`);
          lines.push(`<p><em>${escapeHtml(g.shortDescription)}</em></p>`);
        }
        for (const a of day.activitySelections ?? []) {
          const activity = resolved.activityById.get(a.activityId);
          const desc = activityDescription(activity);
          console.log(a);
          lines.push(`<p><strong>Activity: </strong>${escapeHtml(a.activityName)}</p>`);
          lines.push(`<p><em>${escapeHtml(a.description)}</em></p>`);
        }
        for (const s of day.activitySupplierSelections ?? []) {
          const vendor = resolved.vendorById.get(s.vendorId);
          const desc = activitySupplierDescription(vendor, s.activityName);
          lines.push(`<p><strong>Activity Supplier: </strong>${escapeHtml(s.vendorName)}${s.activityName ? ` — ${escapeHtml(s.activityName)}` : ''}</p>`);
          if (desc) lines.push(`<p><em>${escapeHtml(desc)}</em></p>`);
        }

        // Auto per-day photo — see the doc comment above buildDayImageFigure.
        // Only rendered when a real photo has actually been uploaded for
        // this day; no more falling back to a placeholder box. Full-width
        // banner, alternating "top" (right under the heading, above the
        // day's copy) and "bottom" (after the day's copy, as the last thing
        // before the next day's heading) by day number — see
        // dayImagePosition's doc comment — instead of always sitting in the
        // exact same spot in every day's section.
        const dayPhotoUrl = imagesByDay.get(day.dayNumber);
        const dayImagePos = dayImagePosition(day.dayNumber);
        const dayImageHtml = dayPhotoUrl ? buildDayImageFigure(day.dayNumber, dayPhotoUrl, dayImagePos) : '';
        const heading = `<h3>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</h3>`;
        const body = lines.join('');

        return dayImagePos === 'bottom'
          ? `${heading}${body}${dayImageHtml}`
          : `${heading}${dayImageHtml}${body}`;
      })
      .join('');

    const nightsTableHtml = nightsTable.length
      ? `<table><thead><tr><th>NO OF NIGHT</th><th>DESTINATION</th><th>ACCOMMODATION</th></tr></thead><tbody>${nightsTable
          .map((r) => `<tr><td>${r.nights}</td><td>${escapeHtml(r.destination)}</td><td>${escapeHtml(r.accommodation)}</td></tr>`)
          .join('')}</tbody></table>`
      : '';

    const tripSummaryHtml = `
      <h3>Trip Summary</h3>
      <p>We proudly present to you, "${escapeHtml(itinerary.title)}" — a ${escapeHtml(duration || `${sortedDays.length}-day`)} journey through ${escapeHtml(destinationTour)}, combining Nepal's mountains, culture, and communities into one immersive route.</p>
      <p>This journey begins in ${escapeHtml(firstDestination)}${midDestinations.length ? ` and travels through ${escapeHtml(midDestinations.join(', '))}` : ''}${lastDestination && lastDestination !== firstDestination ? `, concluding in ${escapeHtml(lastDestination)}` : ', before returning to conclude the trip'}. Along the way, you'll experience the landscapes, hospitality, and living heritage that make this route unforgettable. <em>(Detailed itinerary below)</em></p>
    `;

    const circuitMatterTemplates = [
      (d: string) => `Engage with the rich local heritage of ${escapeHtml(d)}, whose traditions have shaped the cultural fabric of the region for generations.`,
      (d: string) => `Support community-led tourism in ${escapeHtml(d)}, where your visit directly benefits local households and encourages local leadership.`,
      (d: string) => `Traverse the landscapes around ${escapeHtml(d)} on a route planned with respect for the terrain and the communities that call it home.`,
      (d: string) => `Take part in cultural exchange in ${escapeHtml(d)}, learning age-old practices preserved through intergenerational wisdom.`,
    ];
    const circuitMatterBullets = destinations
      .slice(0, 4)
      .map((d, i) => `<li>${circuitMatterTemplates[i % circuitMatterTemplates.length](d)}</li>`)
      .join('');
    const whyCircuitMattersHtml = `
      <h3>Why This Circuit Matters</h3>
      <ul>${circuitMatterBullets || `<li>Engage with the rich local heritage of ${escapeHtml(destinationTour)}, whose traditions have shaped the region for generations.</li>`}</ul>
    `;

    const highlightBullets = sortedDays
      .map((day) => {
        const activities: any[] = day.activities ?? [];
        const lead = activities.find((a) => a.type === 'activity') ?? activities[0];
        const place = (day.title ?? '').trim();
        if (!place) return null;
        return lead
          ? `<li>${escapeHtml(place)} — ${escapeHtml(lead.title)}.</li>`
          : `<li>Discover ${escapeHtml(place)} and its surroundings.</li>`;
      })
      .filter(Boolean)
      .join('');
    const tripHighlightsHtml = `
      <h3>Trip Highlights</h3>
      <ul>${highlightBullets || `<li>Discover ${escapeHtml(destinationTour)} at your own pace.</li>`}</ul>
    `;

    const homestayDestinations = nightsTable.filter((r) => isHomestay(r.accommodation)).map((r) => r.destination);
    const tripImpactBullets: string[] = [];
    if (homestayDestinations.length) {
      tripImpactBullets.push(
        `This journey directly channels tourism income to rural communities through authentic homestay experiences in ${escapeHtml(homestayDestinations.join(', '))} — ensuring the economic benefits stay local and long-term.`,
        `Every night spent in a community homestay strengthens local livelihoods and supports women-led hospitality in the local tourism economy.`,
      );
    }
    tripImpactBullets.push(
      `Your presence fosters dialogue, dignity, and exchange — empowering hosts to become storytellers, entrepreneurs, and educators in their own right.`,
      `This route minimizes environmental impact by using overland logistics where possible and favouring locally run accommodations.`,
    );
    const tripImpactHtml = `
      <h3>Trip Impact</h3>
      <ul>${tripImpactBullets.map((b) => `<li>${b}</li>`).join('')}</ul>
    `;

    const uniqueStays = new Map<string, { accommodation: string; destination: string }>();
    for (const r of nightsTable) {
      if (!uniqueStays.has(r.accommodation)) uniqueStays.set(r.accommodation, r);
    }
    const hotelStays = [...uniqueStays.values()].filter((s) => !isHomestay(s.accommodation));
    const homestayStays = [...uniqueStays.values()].filter((s) => isHomestay(s.accommodation));

    const hotelInfoByName = new Map<string, { vendorId: string; roomTypeNames: Set<string> }>();
    for (const day of sortedDays) {
      for (const h of day.hotelSelections ?? []) {
        if (!h.vendorName) continue;
        const entry = hotelInfoByName.get(h.vendorName) ?? { vendorId: h.vendorId, roomTypeNames: new Set<string>() };
        if (!entry.vendorId) entry.vendorId = h.vendorId;
        for (const room of h.rooms ?? []) {
          if (room.roomTypeName) entry.roomTypeNames.add(room.roomTypeName);
        }
        hotelInfoByName.set(h.vendorName, entry);
      }
    }

    function stayDescriptionHtml(accommodationName: string): string {
      const info = hotelInfoByName.get(accommodationName);
      const vendor = info ? resolved.vendorById.get(info.vendorId) : undefined;
      const parts: string[] = [];
      if (vendor?.description) parts.push(escapeHtml(vendor.description));
      if (info && vendor) {
        for (const roomTypeName of info.roomTypeNames) {
          const custom = vendor.customRoomTypes?.find((r) => r.roomName === roomTypeName);
          if (custom?.description) parts.push(`<strong>${escapeHtml(roomTypeName)}:</strong> ${escapeHtml(custom.description)}`);
        }
      }
      return parts.length ? parts.join('<br/>') : 'Add a short description of this property here.';
    }

    const accommodationHtml = `
      <h2>Accommodation</h2>
      ${hotelStays.length ? `
        <h3>Hotel Accommodation</h3>
        ${hotelStays.map((s) => `<p><strong>${escapeHtml(s.accommodation)}</strong> (${escapeHtml(s.destination)}) — <em>${stayDescriptionHtml(s.accommodation)}</em></p>`).join('')}
      ` : ''}
      ${homestayStays.length ? `
        <h3>Homestay Accommodation</h3>
        ${homestayStays.map((s) => `<p>In <strong>${escapeHtml(s.destination)}</strong>, you'll stay at <strong>${escapeHtml(s.accommodation)}</strong> — <em>${stayDescriptionHtml(s.accommodation)}</em></p>`).join('')}
      ` : ''}
    `;

    return withDefaultWeatherImage(`
      ${RMT_INTRO_HTML}

      ${tripSummaryHtml}

      ${whyCircuitMattersHtml}

      ${tripHighlightsHtml}

      ${tripImpactHtml}

      <p><mark><strong>TRIP NAME: ${escapeHtml(itinerary.title)}</strong></mark></p>
      <p><strong>DURATION: </strong>${escapeHtml(duration)}</p>
      ${route ? `<p><strong>ROUTE: </strong>${escapeHtml(route)}</p>` : ''}
      <p><strong>GROUP SIZE: </strong>${itinerary.groupSize} pax</p>

      ${nightsTableHtml}

      <h2>ITINERARY</h2>
      ${dayBlocks}

      ${landPackageHtml}

      <h2>SERVICES INCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's included…</li></ul>

      <h2>SERVICES EXCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's excluded…</li></ul>

      ${accommodationHtml}

      ${RMT_GENERAL_INFO_HTML}

      <p>We look forward to hosting you. Please reach out with any questions.</p>
    `);
  }

  private bodyStyles(): string {
    return `
      * { box-sizing: border-box; }
      body { margin: 0; padding: 0; color: #000; font-family: Calibri, "Carlito", Arial, Helvetica, sans-serif; font-size: 11.5pt; line-height: 1.5; }
      .doc { padding: 0; }
      h2 { font-size: 13pt; font-weight: 700; text-decoration: underline; margin: 22px 0 10px; }
      h3 { font-size: 12pt; font-weight: 700; margin: 18px 0 6px; }
      h4 { font-size: 11.5pt; font-weight: 700; margin: 16px 0 6px; }
      p { margin: 0 0 10px; }
      mark { background: #FFFF00; padding: 0 2px; }
      ul, ol { margin: 0 0 14px; padding-left: 20px; }
      li { margin-bottom: 6px; }
      table { width: 100%; border-collapse: collapse; margin: 10px 0 20px; font-size: 11pt; break-inside: avoid; page-break-inside: avoid; }
      table th, table td { border: 1px solid #000; padding: 6px 10px; text-align: left; }
      table th { font-weight: 700; }
      figure { margin: 10px 0; }
      figure img, img { max-width: 100%; height: auto; }
      figure.image-style-side,
      figure.image-style-align-left,
      figure.image-style-align-center,
      figure.image-style-align-right { max-width: 50%; }
      figure.image-style-side { float: right; margin-left: 16px; clear: both; }
      figure.image-style-align-left { float: left; margin-right: 16px; clear: both; }
      figure.image-style-align-right { float: right; margin-left: 16px; clear: both; }
      figure.image-style-align-center { margin-left: auto; margin-right: auto; }
      figure.image_resized { max-width: 100%; }
      figure.image_resized img { width: 100%; height: auto; }
      figure.image-style-side.image_resized,
      figure.image-style-align-left.image_resized,
      figure.image-style-align-center.image_resized,
      figure.image-style-align-right.image_resized { max-width: 50%; }
      figure,
      figure.image-style-side,
      figure.image-style-align-left,
      figure.image-style-align-right,
      figure.image-style-align-center,
      figure.image_resized { break-inside: avoid; page-break-inside: avoid; }
      img { break-inside: avoid; page-break-inside: avoid; }
      p:has(> img), p:has(> a > img) { break-inside: avoid; page-break-inside: avoid; }
      figcaption { font-size: 9pt; color: #444; text-align: center; margin-top: 4px; }
      hr { border: none; border-top: 1px solid #ccc; margin: 24px 0; }
      a { color: inherit; }
      /* Auto per-day photo — see buildDayImageFigure() above. Only rendered
         when a real photo exists for that day, as a full-width banner —
         matching the gallery images' placement (a full-bleed photo under a
         heading, never a small thumbnail with text wrapped around it) —
         instead of the old floated 45%-width box. Mirrors the equivalent
         rules in public/pdf-assets/pdf-body-print.css so the live preview
         and the real PDF always match, and reuses the same "figure {
         break-inside: avoid }" rule above so it's never split across a page
         boundary. */
      .day-photo-row { width: 100%; margin: 0 0 16px; clear: both; }
      .day-photo-img { width: 100%; height: auto; max-height: 340px; object-fit: cover; display: block; border-radius: 4px; }
      .gallery-photo-row { width: 100%; margin: 20px 0; clear: both; }
      .gallery-photo-img { width: 100%; height: auto; display: block; border-radius: 4px; object-fit: cover; }
      /* Bleed variants — SHARED between gallery photos and the per-day
         photo above (buildDayImageFigure() pairs it with one of these too
         — see that function's doc comment). MUST stay numerically
         identical to the equivalent rules in
         public/pdf-assets/pdf-body-print.css.

         "top"/"bottom" are both full-PAGE photos now — the box is sized to
         297mm (a full A4 sheet, edge to edge) and its negative margins
         cancel every side of the @page margin, so the image alone fills
         its whole page with nothing left over. Both directions of page
         break are forced (before AND after) so that page only ever
         contains this photo — never "photo plus a lot of blank canvas
         around it", which is what a smaller max-height banner sitting
         alone on a forced page used to look like, and never "whatever
         came right before/after gets stranded on a half-used page next to
         it" either, since that neighbouring content simply ends wherever
         it naturally ends (ordinary end-of-page whitespace, not anything
         forced by this rule).

         In the DOWNLOADED PDF specifically, renderWysiwygPdfBuffer() below
         doesn't rely on this CSS to reach the page edge at all — it splits
         the document at every pdf-bleed-top/pdf-bleed-bottom figure and
         renders that photo as its own dedicated, margin:0, no-header/
         footer page (the same treatment buildCoverHtml already gets),
         merged back in at the right spot with pdf-lib. This block is what
         the LIVE PREVIEW (Paged.js, one continuous document, can't split
         into separate merged PDFs) uses to reach the same full-bleed
         result by pure CSS instead. */
      .gallery-photo-row.pdf-bleed-top,
      .day-photo-row.pdf-bleed-top,
      .gallery-photo-row.pdf-bleed-bottom,
      .day-photo-row.pdf-bleed-bottom {
        width: calc(100% + 120px);
        height: 297mm;
        margin: -110px -60px -130px -60px;
        overflow: hidden;
        break-before: page;
        break-after: page;
        page-break-before: always;
        page-break-after: always;
      }
      .gallery-photo-row.pdf-bleed-top .gallery-photo-img,
      .day-photo-row.pdf-bleed-top .day-photo-img,
      .gallery-photo-row.pdf-bleed-bottom .gallery-photo-img,
      .day-photo-row.pdf-bleed-bottom .day-photo-img {
        width: 100%;
        height: 100%;
        max-height: none;
        object-fit: cover;
        display: block;
        border-radius: 0;
      }
      /* break-after: avoid keeps whatever section heading/text follows
         attached to this image instead of letting it get stranded alone
         above a blank gap while its content starts fresh on the next page
         — see the matching, longer comment in pdf-body-print.css. */
      .gallery-photo-row.pdf-bleed-center,
      .day-photo-row.pdf-bleed-center { width: calc(100% + 120px); margin: 20px -60px; break-after: avoid; page-break-after: avoid; }
      .gallery-photo-row--lg .gallery-photo-img { max-height: 340px; }
      .gallery-photo-row--md .gallery-photo-img { max-height: 260px; }
      .gallery-photo-row--sm .gallery-photo-img { max-height: 200px; }
    `;
  }

  private buildLandPackageSectionHtml(
    itinerary: Itinerary,
    sortedDays: ItineraryDay[],
    agentNames: string[],
    vatRate: number,
    opts: { heading: string; includeAdditionalCost: boolean },
  ): string {
    const quotes = buildLandPackageQuotes(itinerary, sortedDays as any[], agentNames, DEFAULT_NPR_PER_USD, vatRate);

    const landRows = quotes.paxList
      .map((n, i) => `<p><strong>${String(n).padStart(2, '0')} Paying Pax Group: </strong>${fmtMoney(quotes.landPerPax[i], 'USD')} per person</p>`)
      .join('');

    const singleSupplementLine = quotes.singleSupplementUsd > 0
      ? fmtMoney(quotes.singleSupplementUsd, 'USD')
      : '[Add surcharge]';

    const hasFlights = quotes.flightPerPax.some((v) => v > 0);
    const additionalCostHtml = opts.includeAdditionalCost && hasFlights
      ? `
        <h3>Additional Cost:</h3>
        <p><strong>Domestic Flight Fare${quotes.flightLabel ? ` – ${escapeHtml(quotes.flightLabel)}` : ''}: </strong>${fmtMoney(quotes.flightPerPax[quotes.flightPerPax.length - 1], 'USD')} per person</p>
        <p><em>** Note: Flight fare are subject to change without prior notice at the time of issuing flight ticket. We will notify the change in flight fare as we receive.</em></p>
      `
      : '';

    return `
      <h3>${opts.heading}</h3>
      ${landRows || '<p>N/A</p>'}
      <p><strong>Single Room Supplement Surcharge: </strong>${singleSupplementLine} per single room occupied</p>
      ${additionalCostHtml}
    `;
  }

  private buildShortDetailBodyHtml(
    itinerary: Itinerary,
    days: ItineraryDay[],
    agentNames: string[],
    vatRate: number,
  ): string {
    const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const nightsTable = deriveNightsTable(sortedDays);

    const agencyName = agentNames.length
      ? agentNames.join(', ')
      : itinerary.agentOverride?.agentName || '[Add agency name]';
    const validity = itinerary.startDate && itinerary.endDate
      ? `${fmtValidityDate(itinerary.startDate)} - ${fmtValidityDate(itinerary.endDate)}`
      : '[Add validity dates]';

    const accommodationListHtml = nightsTable.length
      ? `<table>
          <thead><tr><th>DESTINATION</th><th>ACCOMMODATION NAME</th><th>NO OF NIGHTS</th></tr></thead>
          <tbody>${nightsTable
            .map((r) => `<tr><td>${escapeHtml(r.destination)}</td><td>${escapeHtml(r.accommodation)}</td><td>${r.nights}</td></tr>`)
            .join('')}</tbody>
        </table>`
      : '';

    const dayBlocks = sortedDays
      .map((day) => {
        const activities: any[] = day.activities ?? [];
        const activityLine = activities.length
          ? activities.map((a: any) => escapeHtml(a.title)).join(', ')
          : 'None';
        const accommodation = day.hotelSelections?.[0]?.vendorName;

        return `
          <p><strong>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</strong></p>
          <p><strong>Activity of the day: </strong>${activityLine}</p>
          <p><strong>Accommodation: </strong>${accommodation ? escapeHtml(accommodation) : 'None'}</p>
          <p><strong>Meals Included: </strong>[Add meals]</p>
        `;
      })
      .join('');

    const maxPax = Math.max(itinerary.groupSize || 1, 1);
    const landPackageHtml = this.buildLandPackageSectionHtml(itinerary, sortedDays, agentNames, vatRate, {
      heading: 'LAND PACKAGE QUOTES BASED ON:',
      includeAdditionalCost: false,
    });

    return `
      <p><strong>AGENCY: </strong>${escapeHtml(agencyName)}</p>
      <p><strong>GROUP NAME: </strong>${escapeHtml(itinerary.title)}</p>
      <p><strong>MAXIMUM PAX: </strong>${maxPax}</p>
      <p><strong>VALIDITY: </strong>${escapeHtml(validity)}</p>

      <h3>ACCOMMODATION LIST:</h3>
      ${accommodationListHtml}

      <h2>ITINERARY:</h2>
      ${dayBlocks}

      ${landPackageHtml}

      <h3>EXTRA SERVICES QUOTES:</h3>
      <ul><li>[Add extra services here — e.g. pre/post-night accommodation, airport transfers…]</li></ul>

      <h2>SERVICES INCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's included…</li></ul>

      <h2>SERVICES EXCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's excluded…</li></ul>
    `;
  }

  buildCoverHtml(itinerary: Itinerary, coverImageUrl?: string | null): string {
    const title = escapeHtml(itinerary.coverTitle || 'STORIES FROM OUR HIMALAYAS');
    const subtitle = escapeHtml(itinerary.coverSubtitle || 'Stories from our');
    const resolvedCoverImageUrl = resolveImageSrcForRender(coverImageUrl);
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

  buildBodyDocumentHtml(bodyHtml: string): string {
    return this.wrapResolvedBodyHtml(this.resolveBodyHtmlForRender(bodyHtml));
  }

  /** Runs every stored->render HTML fixup, once, in the one fixed order
   *  every caller needs (buildBodyDocumentHtml for the simple single-page
   *  path; renderWysiwygPdfBuffer's segment splitting for the bleed-aware
   *  path) — see each fixup function's own doc comment for what it fixes. */
  private resolveBodyHtmlForRender(bodyHtml: string): string {
    return rewriteHtmlImgSrcsForRender(
      resolveWeatherImageForRender(
        upgradeGalleryPhotoFigures(upgradeDayPhotoFigures(stripDayPhotoPlaceholderFigures(bodyHtml || ''))),
      ),
    );
  }

  /** Wraps already-resolved body HTML (resolveBodyHtmlForRender has already
   *  run on it — this does NOT re-run it) in the shared doc shell/stylesheet.
   *  Used both for the whole document (simple path) and for each individual
   *  content segment produced by splitBodyIntoRenderSegments (bleed-aware
   *  path) — every segment still needs its own <html>/<style> shell since
   *  each one becomes its own independent Puppeteer page.pdf() call. */
  private wrapResolvedBodyHtml(resolvedBodyHtml: string): string {
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  ${this.bodyStyles()}
</style>
</head>
<body><div class="doc">${resolvedBodyHtml}</div></body></html>`;
  }

  /** A single `pdf-bleed-top`/`pdf-bleed-bottom` photo, rendered as its own
   *  complete page — margin:0, no header/footer template — so it fills the
   *  physical page edge to edge exactly like buildCoverHtml()'s cover page.
   *  Used by renderWysiwygPdfBuffer() for each `bleed-image` segment
   *  splitBodyIntoRenderSegments() produces. */
  private buildBleedImagePageHtml(imgSrc: string): string {
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; }
  .bleed-page { position: relative; width: 100%; height: 100vh; overflow: hidden; background: #0c1420; }
  .bleed-page img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
  <div class="bleed-page"><img src="${imgSrc}" /></div>
</body></html>`;
  }

  private headerTemplate(): string {
    return `
      <div style="width:100%; height:${HEADER_BAND_HEIGHT}px; box-sizing:border-box; padding:0 ${SIDE_MARGIN}px; margin:0; display:flex; justify-content:space-between; align-items:center; -webkit-print-color-adjust:exact;">
        <img src="${HEADER_LOGO_LEFT()}" style="height:${HEADER_LOGO_HEIGHT}px; object-fit:contain;" />
        <img src="${HEADER_LOGO_RIGHT()}" style="height:${HEADER_LOGO_HEIGHT}px; object-fit:contain;" />
      </div>`;
  }

  private footerTemplate(): string {
    const FOOTER_TOP_GAP = 40;
    return `
      <div style="width:100%; height:${FOOTER_BAND_HEIGHT}px; box-sizing:border-box; padding:${FOOTER_TOP_GAP}px ${SIDE_MARGIN}px 0; margin:0; display:flex; align-items:flex-start; justify-content:center; -webkit-print-color-adjust:exact;">
        <img src="${FOOTER_STRIP()}" style="display:block; width:100%; height:${FOOTER_STRIP_HEIGHT}px; object-fit:cover; -webkit-print-color-adjust:exact;" />
      </div>`;
  }

  /**
   * Renders the WYSIWYG document (cover + body) to a single merged PDF
   * buffer. The cover always gets its own clean, margin:0/no-header-footer
   * page. The body is split at every `pdf-bleed-top`/`pdf-bleed-bottom`
   * photo (see splitBodyIntoRenderSegments()) into alternating "normal
   * content" and "one dedicated full-bleed photo page" pieces, each
   * rendered as its own independent Puppeteer page.pdf() call — plain
   * content segments keep the usual header/footer template + margins,
   * bleed-image segments get the SAME margin:0/no-header-footer treatment
   * as the cover (see buildBleedImagePageHtml()) so that photo actually
   * fills its page edge to edge, including over where the header/footer
   * bands would otherwise sit — something a single continuous Puppeteer
   * document can't do, since Chromium always paints headerTemplate/
   * footerTemplate as a layer on top of, and outside of, the margin box any
   * CSS on the page itself is confined to. All the resulting page buffers
   * are then stitched back together in original document order with
   * pdf-lib, so the download matches the live Paged.js preview.
   *
   * A document with no bleed photos at all skips straight to the simple
   * single-page-for-the-whole-body path — same output as before, no extra
   * Puppeteer pages spun up for nothing.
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
    const resolvedBodyHtml = this.resolveBodyHtmlForRender(itinerary.pdfBodyHtml || '');
    const segments = splitBodyIntoRenderSegments(resolvedBodyHtml);
    const bodyMargin = {
      top: `${HEADER_BAND_HEIGHT}px`,
      bottom: `${FOOTER_BAND_HEIGHT}px`,
      left: `${SIDE_MARGIN}px`,
      right: `${SIDE_MARGIN}px`,
    };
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
      pdfBuffers.push(await coverPage.pdf({ format: 'A4', printBackground: true, margin: zeroMargin }));
      await coverPage.close();

      const hasBleedPhotos = segments.some((s) => s.type === 'bleed-image');

      if (!hasBleedPhotos) {
        // No dedicated bleed pages to splice in — render the whole body as
        // one continuous document, exactly like before.
        const bodyPage = await browser.newPage();
        await setPdfPageContent(bodyPage, this.wrapResolvedBodyHtml(resolvedBodyHtml));
        await waitForImagesToLoad(bodyPage);
        pdfBuffers.push(
          await bodyPage.pdf({
            format: 'A4',
            printBackground: true,
            displayHeaderFooter: true,
            headerTemplate: this.headerTemplate(),
            footerTemplate: this.footerTemplate(),
            margin: bodyMargin,
          }),
        );
        await bodyPage.close();
      } else {
        for (const segment of segments) {
          const page = await browser.newPage();
          if (segment.type === 'bleed-image') {
            await setPdfPageContent(page, this.buildBleedImagePageHtml(segment.imgSrc));
            await waitForImagesToLoad(page);
            pdfBuffers.push(await page.pdf({ format: 'A4', printBackground: true, margin: zeroMargin }));
          } else {
            await setPdfPageContent(page, this.wrapResolvedBodyHtml(segment.html));
            await waitForImagesToLoad(page);
            pdfBuffers.push(
              await page.pdf({
                format: 'A4',
                printBackground: true,
                displayHeaderFooter: true,
                headerTemplate: this.headerTemplate(),
                footerTemplate: this.footerTemplate(),
                margin: bodyMargin,
              }),
            );
          }
          await page.close();
        }
      }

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