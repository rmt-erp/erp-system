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
// Same "Stories from our Himalayas" template assets used by the booking PDF
// editor (backend/assets/pdf-template), reused here so the itinerary-level
// document looks identical before it's ever attached to a booking.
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
const WEATHER_GRAPHIC = () => assetDataUri('weather.png', 'image/png');

// ── Single source of truth for the 3-band body-page layout ──────────────────
// header band (logos) / content band (the actual document) / footer band
// (brand strip) — repeated identically on EVERY body page.
//
// These are consumed in exactly two places: the `margin` passed to
// bodyPage.pdf() (which reserves this much space for content to flow inside
// on every single printed page) and headerTemplate()/footerTemplate() (which
// size their own box to match). Both MUST derive from these same constants —
// they used to be two separate hardcoded numbers that had quietly drifted
// out of sync with each other, which is exactly how a header/footer ends up
// overlapping the page edge or the body text despite "looking" set up
// correctly at a glance.
//
// The numbers themselves are deliberately generous, not a tight pixel-perfect
// fit: Chromium/Puppeteer's header/footer box sizing has several long-standing
// upstream reports of the box and the reserved content margin coming out a
// handful of pixels out of sync depending on Chromium version (e.g.
// puppeteer/puppeteer#10505, #4132, #4191). A tight fit turns that drift into
// a visible overlap; a wide buffer between the logo/strip and both the page
// edge and the content absorbs it completely.
//
// IMPORTANT — these MUST stay numerically identical to the `@page` margin box
// and header-logo/footer-strip sizing in
// frontend/public/pdf-assets/pdf-body-print.css (the stylesheet the live
// "Live Page Preview" panel renders with, via Paged.js — see
// PagedPdfPreview.tsx). That file is the office's only WYSIWYG signal for
// "is my document going to look right" before they click Download, so if
// these two ever drift apart, the preview and the actual downloaded PDF
// paginate differently and the office sees content sitting in a completely
// different place than what they just proofread — paragraphs/rows land on
// different pages, margins look inconsistent, images that fit cleanly in the
// preview crowd the footer band in the real file, etc. That drift (this file
// previously reserved 150/130/70px while the preview stylesheet reserves
// 110/90/60px) was the actual cause of "the downloaded PDF looks scattered
// even though the preview looks fine" — the preview was never wrong, the
// download just wasn't reserving the same page geometry it promised.
const HEADER_BAND_HEIGHT = 110; // px reserved at the top of every body page — matches pdf-body-print.css `@page` top margin
const FOOTER_BAND_HEIGHT = 130; // px reserved at the bottom of every body page — matches pdf-body-print.css `@page` bottom margin
const SIDE_MARGIN = 60; // px reserved on the left/right of every body page — matches pdf-body-print.css `@page` left/right margin
const HEADER_LOGO_HEIGHT = 46; // px — matches the header logo height used elsewhere in the template (see .cover-logos img)
const FOOTER_STRIP_HEIGHT = 50; // px — matches pdf-body-print.css's `@bottom-center` strip height

// The frontend's CKEditor auto-appends the weather graphic to every body
// using this frontend-relative path (see ItineraryPdfEditor.tsx). That path
// only resolves in the browser (Next.js serves it from its own /public
// folder) — Puppeteer, running here on the backend with no page origin to
// resolve a relative URL against, can never load it. Rather than baking a
// ~1.7MB base64 string into itinerary.pdfBodyHtml itself (bloats every save/
// load of the editor), we keep the cheap path reference in the stored HTML
// and swap it for the cached data URI only at render time, right before
// Puppeteer sees it — same technique as the header/footer assets above.
const FRONTEND_WEATHER_IMAGE_SRC = '/pdf-assets/weather.png';

function resolveWeatherImageForRender(html: string): string {
  if (!html.includes(FRONTEND_WEATHER_IMAGE_SRC)) return html;
  return html.split(FRONTEND_WEATHER_IMAGE_SRC).join(WEATHER_GRAPHIC());
}

/**
 * Same root cause as the weather graphic above, generalized: the cover photo
 * and any image dropped into the CKEditor body (uploadImage's return value —
 * see ItineraryPdfEditor.tsx's bodyImageUpload/uploadCoverMutation) are
 * stored as absolute "https://<this-server>/static/itinerary-pdf-images/..."
 * URLs (built from the request's own host in ItineraryController#uploadImage).
 * That URL resolves fine in the browser preview, but asking Puppeteer —
 * running as a headless browser on this same server — to fetch that same
 * "public" URL back over the network is exactly the kind of request that
 * silently fails in production (the container/VM often can't hairpin back
 * to its own public domain, a reverse proxy rejects a request with no real
 * browser headers, a self-signed cert gets rejected outright, etc.), even
 * though the identical URL loads fine in an actual browser tab. Since the
 * file is already sitting on this server's own disk,
 * resolveImageSrcForRender / rewriteHtmlImgSrcsForRender
 * (backend/modules/shared/pdf-render.util.ts) recognize our own
 * "/static/..." uploads and read them straight off disk as a data URI
 * instead of ever making that network round-trip — see that file's doc
 * comments for the full explanation. Any other root-relative src still
 * gets absolutized as a fallback, same as before.
 */

/**
 * Backend twin of ItineraryPdfEditor.tsx's withDefaultWeatherImage() — every
 * Full Detail itinerary PDF body should end with the weather graphic (Short
 * Detail deliberately doesn't get one — see buildShortDetailBodyHtml). Only
 * called from the tail of buildDefaultBodyHtml()'s Full Detail branch, so
 * the weather graphic is baked in once at generation time and every caller
 * (getWysiwygDocument's fallback, getPdfBuffer's fallback, etc.) inherits it
 * automatically without needing to force it back in at render time. Safe to
 * call unconditionally — it's a no-op if the image is already present.
 */
function withDefaultWeatherImage(html: string): string {
  if (!html) return `<figure class="image"><img src="${FRONTEND_WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
  if (html.includes(FRONTEND_WEATHER_IMAGE_SRC)) return html;
  return `${html}<figure class="image"><img src="${FRONTEND_WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
}

// ── Auto per-day photo ────────────────────────────────────────────────────────
// Every day block gets exactly ONE system-managed image — the office can no
// longer drop arbitrary images into the body via the CKEditor toolbar (see
// RichTextEditor.tsx's `disableImageInsert` prop, wired on from
// ItineraryPdfEditor.tsx). Position is derived purely from the day number
// and cycles every 3 days:
//   day 1, 4, 7...  -> LEFT   (image floats left, text wraps to its right)
//   day 2, 5, 8...  -> CENTER (its own row, no text wrap)
//   day 3, 6, 9...  -> RIGHT  (image floats right, text wraps to its left)
// Nothing about the position is stored anywhere — it's recomputed from
// day.dayNumber every time the body is (re)generated — so there is no
// "position" field for the office to change. They can only change WHICH
// photo shows for a given day (see ItineraryPdfEditor.tsx's day-photo
// upload controls, which call itineraryApi.uploadImage(..., day.dayNumber)).
const DAY_IMAGE_POSITIONS = ['left', 'center', 'right'] as const;
type DayImagePosition = (typeof DAY_IMAGE_POSITIONS)[number];

function dayImagePosition(dayNumber: number): DayImagePosition {
  const n = Number.isFinite(dayNumber) && dayNumber > 0 ? dayNumber : 1;
  return DAY_IMAGE_POSITIONS[(n - 1) % DAY_IMAGE_POSITIONS.length];
}

// Shown until the office uploads a real photo for that day. A plain inline
// SVG data URI — unlike the weather graphic this needs no on-disk asset
// lookup at all, so a brand-new itinerary never ships a broken-image icon.
const DAY_IMAGE_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">' +
      '<rect width="640" height="420" fill="#e2e8f0"/>' +
      '<g fill="#94a3b8" font-family="Arial, sans-serif" font-size="26" text-anchor="middle">' +
      '<text x="320" y="220">Day photo</text>' +
      '</g></svg>',
  );

/**
 * Builds the fixed-position `<figure>` for one day's auto photo.
 * Deliberately NOT `class="image"` — that's the exact class CKEditor's
 * Image plugin matches to turn a `<figure>` into an editable/resizable/
 * movable/deletable Image widget (see ckeditor5-image's image data-schema
 * converter), which is precisely what this must NOT become. Using a
 * different class name keeps CKEditor from ever recognizing it as an Image
 * widget; GeneralHtmlSupport (loaded only when `disableImageInsert` is set
 * — see RichTextEditor.tsx) instead passes it through as inert,
 * non-editable raw HTML, `contenteditable="false"` and all, so the office
 * can never drag, resize, realign, retype into, or delete it out of its
 * slot from inside the editor — the ONLY way to change it is the dedicated
 * "Change Day Photo" control outside the rich-text canvas.
 */
function buildDayImageFigure(dayNumber: number, imageUrl: string): string {
  const position = dayImagePosition(dayNumber);
  return `<figure class="day-photo-row day-photo-row--${position}" data-day-photo="${dayNumber}" contenteditable="false"><img class="day-photo-img" src="${escapeHtml(imageUrl)}" alt="Day ${dayNumber} photo"></figure>`;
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

// ── Description resolution (accommodation / transport / permit / guide /
//    activity / activity-supplier) ───────────────────────────────────────────
//
// The itinerary's day selections (hotelSelections, transportSelections, etc.)
// only carry pricing + a name/id reference — no descriptive copy. The actual
// marketing/informational description for each lives on the vendor or
// service record it was selected from:
//   • Accommodation      → Vendor.customRoomTypes[].description (per room
//                           type actually booked), falling back to the
//                           vendor's own Vendor.description.
//   • Transport           → Service.transportVendorRates[].description,
//                           matched by vehicle type.
//   • Airline               → No dedicated description field exists on the
//                           airline Service, so this resolves via the
//                           selection's serviceId → Service.notes (same
//                           fallback Guide uses), falling back further to
//                           the airline Vendor's own Vendor.description if
//                           the service has no notes.
//   • Permit               → Service.permitRates[].shortDescription.
//   • Guide                → Service has no per-role description field, so
//                           this falls back to Service.notes.
//   • Activity              → Activity.description (inventory module).
//   • Activity Supplier    → Vendor.activityVendorRates[].description,
//                           matched by activity name.
//
// `ResolvedDescriptions` is a small lookup bundle built once per document via
// resolveDescriptions() below, then threaded through the day-block and
// accommodation-section builders so every place a name is rendered can also
// render its resolved description right underneath, without re-querying the
// DB per item.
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
  // Fall back to the service's first rate entry if the specific vehicle
  // type couldn't be matched (or wasn't provided) — same safety net
  // roomTypeDescription() uses, so a stale/renamed vehicleTypeId degrades
  // gracefully instead of silently dropping the description.
  return (match ?? service.transportVendorRates[0])?.description ?? null;
}

function permitDescription(service: Service | undefined, permitName?: string | null): string | null {
  if (!service?.permitRates?.length) return null;
  const match = permitName
    ? service.permitRates.find((r) => r.name === permitName)
    : undefined;
  // Fall back to the service's first permit rate entry if the specific
  // name couldn't be matched (or wasn't provided) — same safety net
  // roomTypeDescription() uses, so a stale/mismatched permitName degrades
  // gracefully instead of silently dropping the description.
  return (match ?? service.permitRates[0])?.shortDescription ?? null;
}

/** No dedicated description field exists for guide roles — best available fallback is the service record's own notes. */
function guideDescription(service: Service | undefined): string | null {
  return service?.notes ?? null;
}

function activityDescription(activity: Activity | undefined): string | null {
  return activity?.description ?? null;
}

/**
 * No dedicated "airline" description field exists on either Service or
 * Vendor, so this resolves the same way Guide does — via the selected
 * Service's own notes (now that airline selections carry a serviceId,
 * same as transport) — falling back to the airline vendor's own
 * Vendor.description if the service has no notes.
 */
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

/** Same ordered, de-duplicated destination list as deriveRoute(), as an array for narrative text. */
function deriveDestinationList(days: any[]): string[] {
  const route = deriveRoute(days);
  return route ? route.split(' - ').filter(Boolean) : [];
}

/**
 * Best-effort split of a destination name that's been chained with hyphens
 * (e.g. a single day titled "Kathmandu-Pokhara-Narchyang") into its parts, so
 * the narrative sections below read naturally instead of quoting one long
 * hyphenated day title as if it were a single place.
 */
function splitDestinationSegments(destinations: string[]): string[] {
  const out: string[] = [];
  for (const d of destinations) {
    for (const part of d.split('-').map((p) => p.trim()).filter(Boolean)) {
      if (out[out.length - 1] !== part) out.push(part);
    }
  }
  return out;
}

/** Heuristic: does this accommodation name read as a community homestay rather than a hotel/lodge? */
function isHomestay(accommodationName: string): boolean {
  return /homestay|\bch\b/i.test(accommodationName);
}

/**
 * Company intro — identical on every itinerary's default PDF body,
 * regardless of destination. Reproduced as-is from the company's standard
 * "Namaste from Nepal!" opening.
 */
const RMT_INTRO_HTML = `
  <p>Namaste from Nepal!</p>
  <p>At Royal Mountain Travel (RMT), we believe in the power of change through tourism.</p>
  <p>Established in 2005, Royal Mountain Travel is a Nepal‑based tour operator renowned for its steadfast commitment to sustainable tourism and community empowerment. Guided by internationally recognized accreditations including Travelife, Skal International, PATA, and IIPT, our team of travel experts designs transformative journeys across Nepal, Tibet, and Bhutan.</p>
  <p>At the heart of our approach is a deep dedication to Community Empowerment, Environmental Stewardship and Giving Back. Through initiatives like our Community Homestay Network that has impacted over 2000 beneficiaries, featuring over 40 community homestays and 10 artisan experiences across several rural and urban communities led primarily by women, we continuously champion authentic cultural engagement and socioeconomic upliftment. From replacing single-use plastics on expeditions to piloting electric vehicles and supporting local conservation efforts, we weave sustainability into every facet of our operations.</p>
  <p>Since our inception, we have curated journeys that celebrate Nepal's iconic natural beauty and cultural heritage, while creating meaningful opportunities for travelers to connect with local communities on a deeper level.</p>
`;

/**
 * General-info tail — identical on every itinerary's default PDF body,
 * regardless of destination. Covers RMT's standing policies and Nepal travel
 * info (meals, transport, guides, money, tipping, health, visas, weather)
 * that don't change trip to trip, reproduced as-is from the company's
 * standard document.
 */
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

  /**
   * Resolves itinerary.selectedAgentIds -> agent NAMES — the land-package
   * pricing engine (buildLandPackageQuotes / ResolvePricing.ts) matches
   * agent-specific pricing by name, not id, exactly like the Pricing page's
   * own resolution (see itinerary/pricing/[id]/page.tsx: agents are fetched,
   * then filtered down to the itinerary's selectedAgentIds, then mapped to
   * `.name`).
   */
  private async resolveAgentNames(itinerary: Itinerary): Promise<string[]> {
    const selectedAgentIds = itinerary.selectedAgentIds ?? [];
    if (!selectedAgentIds.length) return [];
    const agents = await this.agentRepo.find({ where: { id: In(selectedAgentIds) } });
    return agents.map((a) => a.name);
  }

  /**
   * Current Settings -> Financial Policy VAT rate (global policy, same
   * record the frontend's `/api/settings/financial-policy` reads for
   * PricingSheet.tsx). Guide/Staff-only; used so this PDF's "QUOTES FOR
   * LAND PACKAGE" section matches the VAT-inclusive totals shown on the
   * Pricing page and Cost Breakdown. Falls back to 13 (same default the
   * FinancialPolicy entity itself uses for a brand-new policy row) if no
   * policy row exists yet.
   */
  private async resolveVatRate(): Promise<number> {
    const policy = await this.financialPolicyRepo.findOne({ where: { fiscalYearId: IsNull() } });
    return policy?.vatRate != null ? Number(policy.vatRate) : 13;
  }

  /**
   * Batch-fetches every vendor/service/activity referenced by this
   * itinerary's day selections (one query per entity type, not one per
   * selection) so buildDefaultBodyHtml can look up descriptions by id
   * as it assembles each day block and the accommodation section.
   */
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

  /**
   * Builds the seed content for the CKEditor "Edit PDF" tab the first time an
   * itinerary is opened there — a fully-editable rich-text document assembled
   * from the live itinerary, structured like the source Word template (trip
   * meta, nights table, day-by-day itinerary, footer note). The office can
   * then rewrite any part of it freely; it's just a starting point. Unlike
   * the booking version, there's no customer name or finalized costing yet
   * at this stage — those get authored once a booking exists.
   *
   * Async because assembling the day-by-day section and the accommodation
   * section now resolves real descriptions from the vendor/service modules
   * (see the ResolvedDescriptions doc comment above) instead of leaving
   * "Add a short description here" placeholders.
   */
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

    // Ordered, de-duplicated destinations used to fill in the "Trip Summary",
    // "Why This Circuit Matters", "Trip Highlights" and "Trip Impact"
    // sections below — these read like the source template's narrative
    // copy, but with the place names driven live from this itinerary
    // instead of being hardcoded to one trip.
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

        // ── Resolved descriptions per selection actually made on this day —
        // additive to the lines above (which come from the free-form
        // `day.activities` list), since a day can carry structured
        // selections (hotel/transport/permit/guide/activity/activity
        // supplier) that never made it into `day.activities` at all.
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
          // Previously this only pushed a line when a description existed,
          // which silently dropped the selected activity from the day block
          // entirely whenever Activity.description was empty. Now the
          // selected activity name always shows (matching every other
          // selection type below), with its description underneath only
          // when one is actually available.
          lines.push(`<p><strong>Activity: </strong>${escapeHtml(a.activityName)}</p>`);
          lines.push(`<p><em>${escapeHtml(a.description)}</em></p>`);
        }
        for (const s of day.activitySupplierSelections ?? []) {
          const vendor = resolved.vendorById.get(s.vendorId);
          const desc = activitySupplierDescription(vendor, s.activityName);
          lines.push(`<p><strong>Activity Supplier: </strong>${escapeHtml(s.vendorName)}${s.activityName ? ` — ${escapeHtml(s.activityName)}` : ''}</p>`);
          if (desc) lines.push(`<p><em>${escapeHtml(desc)}</em></p>`);
        }

        // Auto per-day photo — see buildDayImageFigure's doc comment. Placed
        // right after the heading so the figure's float (left/right days)
        // has the rest of the day's paragraphs available to wrap around;
        // a center-day figure just sits on its own line above them.
        const dayImageHtml = buildDayImageFigure(day.dayNumber, imagesByDay.get(day.dayNumber) ?? DAY_IMAGE_PLACEHOLDER);

        return `<h3>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</h3>${dayImageHtml}${lines.join('')}`;
      })
      .join('');

    const nightsTableHtml = nightsTable.length
      ? `<table><thead><tr><th>NO OF NIGHT</th><th>DESTINATION</th><th>ACCOMMODATION</th></tr></thead><tbody>${nightsTable
          .map((r) => `<tr><td>${r.nights}</td><td>${escapeHtml(r.destination)}</td><td>${escapeHtml(r.accommodation)}</td></tr>`)
          .join('')}</tbody></table>`
      : '';

    // ── Trip Summary — same paragraph shape as the source template, with
    //    the itinerary's own destinations dropped in live.
    const tripSummaryHtml = `
      <h3>Trip Summary</h3>
      <p>We proudly present to you, "${escapeHtml(itinerary.title)}" — a ${escapeHtml(duration || `${sortedDays.length}-day`)} journey through ${escapeHtml(destinationTour)}, combining Nepal's mountains, culture, and communities into one immersive route.</p>
      <p>This journey begins in ${escapeHtml(firstDestination)}${midDestinations.length ? ` and travels through ${escapeHtml(midDestinations.join(', '))}` : ''}${lastDestination && lastDestination !== firstDestination ? `, concluding in ${escapeHtml(lastDestination)}` : ', before returning to conclude the trip'}. Along the way, you'll experience the landscapes, hospitality, and living heritage that make this route unforgettable. <em>(Detailed itinerary below)</em></p>
    `;

    // ── Why This Circuit Matters — bullet template, one per destination
    //    (capped so a long multi-stop itinerary doesn't produce an
    //    overlong list), cycling through a few phrasing patterns.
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

    // ── Trip Highlights — one bullet per day, naming the day's destination
    //    plus its lead activity (experiential activity preferred, since
    //    those are usually the most distinctive part of the day).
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

    // ── Trip Impact — generic community/sustainability bullets, calling
    //    out homestay destinations specifically wherever this itinerary
    //    actually includes one.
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

    // ── Accommodation — grouped Hotel vs Homestay, listing each unique
    //    property this itinerary actually stays at (deduped from the
    //    nights table), in the same "Hotel Accommodation" / "Homestay
    //    Accommodation" format as the source template. Descriptive copy per
    //    property is pulled from the vendor module: each room type actually
    //    booked uses its own description (Vendor.customRoomTypes), and the
    //    vendor's own Vendor.description is shown alongside as the general
    //    property description — falling back to an editable placeholder only
    //    when nothing has been entered for that vendor yet.
    const uniqueStays = new Map<string, { accommodation: string; destination: string }>();
    for (const r of nightsTable) {
      if (!uniqueStays.has(r.accommodation)) uniqueStays.set(r.accommodation, r);
    }
    const hotelStays = [...uniqueStays.values()].filter((s) => !isHomestay(s.accommodation));
    const homestayStays = [...uniqueStays.values()].filter((s) => isHomestay(s.accommodation));

    // vendorId + every room type actually selected, keyed by accommodation
    // name — the nights table only carries the name, so this is rebuilt
    // directly from each day's hotelSelections to get at the vendor record.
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
          // Only surface a room type's own description here — the general
          // vendor description above already covers the property as a
          // whole, so this stays additive rather than repeating it per room.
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

    // Only the Full Detail branch reaches this return (Short Detail returns
    // earlier, via buildShortDetailBodyHtml) — so this is the one place the
    // weather graphic gets baked in at generation time. See
    // withDefaultWeatherImage()'s doc comment for why nothing downstream
    // (render, load) needs to force it back in.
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

  /** Shared typography so CKEditor's plain h2/h3/table/ul output matches the template look. */
  private bodyStyles(): string {
    return `
      * { box-sizing: border-box; }
      body { margin: 0; padding: 0; color: #000; font-family: Calibri, "Carlito", Arial, Helvetica, sans-serif; font-size: 11.5pt; line-height: 1.5; }
      /* No extra inset here — pdf-body-print.css (the live preview) reserves
         all of its spacing via the @page margin alone with nothing added
         on top of it, so .doc must not add its own padding either. The
         previous "padding: 8px 4px" nudged every body page's content a few
         px further from the page margin than the preview showed — small on
         its own, but compounding page after page it's part of why the
         download's line/page breaks didn't line up with what was proofread
         in the preview. */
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
      /* Support for CKEditor's image alignment styles in the rendered PDF —
         without these, an image aligned left/right/centered/as a "side"
         image in the editor would silently render as a plain full-width
         block here instead, since these are CKEditor's own semantic classes
         (see ckeditor5-image/theme/imagestyle.css) and have to be styled
         again for any surface outside the editor itself. Mirrors the
         equivalent rules in public/pdf-assets/pdf-body-print.css so the
         live preview and the real PDF always match. */
      figure.image-style-side,
      figure.image-style-align-left,
      figure.image-style-align-center,
      figure.image-style-align-right { max-width: 50%; }
      figure.image-style-side { float: right; margin-left: 16px; clear: both; }
      figure.image-style-align-left { float: left; margin-right: 16px; clear: both; }
      figure.image-style-align-right { float: right; margin-left: 16px; clear: both; }
      figure.image-style-align-center { margin-left: auto; margin-right: auto; }
      figure.image_resized { max-width: 100%; }
      /* height:auto is the actual fix here — without it, an <img> that only
         gets a CSS width (no matching height rule) can still end up sized
         off whatever height its own HTML height="" attribute or a stale
         layout box carries, instead of scaling proportionally with the
         width it's actually rendered at. That's what "the image renders the
         right width but a totally wrong height" (stretched/squished) always
         traces back to. Explicit height:auto forces the browser to always
         recompute height from the image's real aspect ratio, no matter what
         width the image ends up at — this is what keeps it looking
         identical to what was dropped into the editor. */
      figure.image_resized img { width: 100%; height: auto; }
      /* CASCADE FIX: a manually resized image that's ALSO floated/aligned
         (e.g. dragged to "Align left" AND resized with the resize handles —
         by far the most common combination, since resizing an image is
         usually done together with wrapping text around it) carries BOTH
         classes at once: "image-style-align-left image_resized". Both of
         the rules above match it at equal specificity (one class each), so
         whichever is declared LAST in the stylesheet silently wins — which
         used to be figure.image_resized's max-width: 100%, completely
         canceling out the alignment rule's max-width: 50% cap immediately
         above it. That's what let a small, intentionally-resized side image
         balloon back out to full content width in the download. These
         two-class compound selectors have higher specificity than either
         rule alone, so they always win over both, restoring the intended
         50% cap regardless of declaration order. */
      figure.image-style-side.image_resized,
      figure.image-style-align-left.image_resized,
      figure.image-style-align-center.image_resized,
      figure.image-style-align-right.image_resized { max-width: 50%; }
      /* THE FIX for "images all end up dumped at the bottom of the downloaded
         PDF, everything else unstyled": this is a well-documented Chromium
         print-engine bug, not a Paged.js one — which is exactly why the live
         preview (rendered by the Paged.js polyfill) always looked right
         while only the Puppeteer-rendered download broke, even though both
         share this same CSS. The two use completely different pagination
         engines.
         Chromium's native page.pdf() pagination does not correctly handle a
         float (or any block) that would need to be split across a page
         boundary inside a container spanning many printed pages (here,
         .doc, which is the entire multi-page body). Rather than flowing the
         element's remainder onto the next page like it does for ordinary
         text, Chromium's print layout silently detaches the whole box from
         its in-flow position and re-renders it after all other content —
         i.e. exactly "every image ends up at the bottom". And because every
         paragraph that was supposed to float/wrap around that image now
         renders full-width instead, the rest of the page reads as plain,
         unstyled text.
         "break-inside: avoid" (plus the legacy "page-break-inside: avoid"
         for older Chromium/Skia print paths) forces Chromium to treat each
         figure/table as one atomic, unsplittable unit: it either fits
         entirely on the current page or moves whole onto the next one — it
         is never partially split, so the relocation-to-the-end bug never
         triggers. This has no effect on the Paged.js preview's own
         pagination (which already handled float pagination correctly), so
         both renders end up visually identical. */
      figure,
      figure.image-style-side,
      figure.image-style-align-left,
      figure.image-style-align-right,
      figure.image-style-align-center,
      figure.image_resized { break-inside: avoid; page-break-inside: avoid; }
      /* Same fix, extended to any bare <img> that ISN'T wrapped in a
         <figure> — e.g. a row of partner/accreditation logos pasted or
         inserted without CKEditor's figure wrapper. An un-wrapped <img> hits
         the identical Chromium relocation bug described above whenever it
         falls near a page boundary, and it was previously unprotected since
         only figure/table were covered. Also guards the immediate parent
         paragraph, since CKEditor commonly wraps a bare image in a plain
         <p>, and it's the <p> — not the <img> — that Chromium actually
         tries to split across the page boundary. */
      img { break-inside: avoid; page-break-inside: avoid; }
      p:has(> img), p:has(> a > img) { break-inside: avoid; page-break-inside: avoid; }
      /* NOTE: there used to be a
         ".doc > figure:last-child img[alt=\"Weather\"] { break-before: page }"
         rule here that unconditionally sent the trailing weather graphic to
         a fresh page — even when it would have fit fine in whatever space
         was left on the current page. That's gone now. It's no longer
         needed: the "figure { break-inside: avoid; page-break-inside: avoid; }"
         rule above already makes Chromium treat the weather figure (like
         every other figure/table) as one atomic, unsplittable box — it
         renders on the current page if it fits, and moves whole onto the
         next page if it doesn't, exactly like ordinary content. Forcing a
         break unconditionally was actively wrong: it always burned a whole
         extra page for the weather graphic even on days with a mostly-empty
         final page, and it also fired even if the office had moved the
         image elsewhere in the body (see the matching, now-removed
         :last-child scoping comment that used to live here) or resized it.
         The live preview (pdf-body-print.css / PagedPdfPreview.tsx) mirrors
         this exact same behavior — see findOverflowingImageSrcs() there for
         how it detects (and only then corrects) a genuinely-overflowing
         image instead of forcing every image onto its own page. */
      figcaption { font-size: 9pt; color: #444; text-align: center; margin-top: 4px; }
      hr { border: none; border-top: 1px solid #ccc; margin: 24px 0; }
      a { color: inherit; }
      /* Auto per-day photo — see buildDayImageFigure()/dayImagePosition()
         above. Fixed left/center/right rotation by day number; the office
         can change which photo shows but never this layout. Mirrors the
         equivalent rules in public/pdf-assets/pdf-body-print.css so the
         live preview and the real PDF always match, and reuses the same
         "figure { break-inside: avoid }" rule above so it's never split
         across a page boundary. */
      .day-photo-row { margin: 0 0 12px; }
      .day-photo-row--left,
      .day-photo-row--right { max-width: 45%; clear: both; }
      .day-photo-row--left { float: left; margin: 0 16px 10px 0; }
      .day-photo-row--right { float: right; margin: 0 0 10px 16px; }
      .day-photo-row--center { max-width: 70%; margin: 0 auto 14px; clear: both; }
      .day-photo-img { width: 100%; height: auto; display: block; border-radius: 4px; }
      /* Gallery images — see buildGalleryImageFigureHtml() /
         applyGalleryImagesToHtml() in ItineraryPdfEditor.tsx (the "Images"
         panel). Unlike the per-day photo above, these are NOT one-per-day —
         the office picks a count (0-10) and each one is auto-scattered to a
         different point in the document as a full-width section-break
         banner (matching the sample-PDF pattern of a full-bleed photo
         sitting at the top of a page under a heading, or as the last thing
         on a page before the next section) — never a small floated
         thumbnail with text wrapping around it. Mirrors the equivalent
         rules in public/pdf-assets/pdf-body-print.css so the live preview
         and the real PDF always match, and reuses the "figure { break-inside:
         avoid }" rule above so a gallery image is never split across a page
         break. */
      .gallery-photo-row { width: 100%; margin: 20px 0; clear: both; }
      .gallery-photo-img { width: 100%; height: auto; display: block; border-radius: 4px; object-fit: cover; }
      /* Size buckets — the more gallery images selected, the shorter (never
         narrower — these stay full width) each one renders, which is what
         keeps a 2-page document at roughly 2 pages whether 2 or 10 images
         are picked, instead of every added image linearly adding page
         length. */
      .gallery-photo-row--lg .gallery-photo-img { max-height: 340px; }
      .gallery-photo-row--md .gallery-photo-img { max-height: 260px; }
      .gallery-photo-row--sm .gallery-photo-img { max-height: 200px; }
    `;
  }

  /**
   * Builds the "QUOTES FOR LAND PACKAGE" block shared by both Full Detail
   * and Short Detail — real per-pax-tier figures from `buildLandPackageQuotes`
   * (the same engine that powers the Itinerary → Pricing page), not the
   * flat/naive "sum of line totals ÷ pax" approximation used previously.
   * Every figure comes back already resolved to plain USD, so there's never
   * a second "+ NPR ..." amount to show alongside it.
   *
   * Full Detail also gets the "Additional Cost: Domestic Flight Fare" line
   * (flights are quoted separately from the land package, same as the
   * office's own Word-doc quotes) — Short Detail's sample format doesn't
   * carry that line, so `includeAdditionalCost` is false there.
   */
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

  /**
   * "Short Detail" variant — the bare-facts quotation format the office also
   * sends as a plain Word doc (see SHORT_VERSION_SAMPLE.docx): agency/pax/
   * validity header, the accommodation list as a table, one line per fact
   * per day (no resolved vendor/service descriptions, no narrative
   * sections), a per-pax-group land-package quote table, and the same
   * included/excluded placeholders "Full Detail" uses. Everything the
   * office hasn't entered yet (agency name, validity window, meals, extra
   * services, surcharge) is left as an editable placeholder — same
   * convention as "List what's included…" in the full version — rather
   * than guessed at.
   */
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
        // Short detail lists every activity on one line (not split into
        // "regular" vs "experiential" — that distinction is Full Detail's
        // narrative flourish), matching the sample's single "Activity of
        // the day:" line per day.
        const activityLine = activities.length
          ? activities.map((a: any) => escapeHtml(a.title)).join(', ')
          : 'None';
        const accommodation = day.hotelSelections?.[0]?.vendorName;
        // Short Detail is the bare-facts quotation format — no per-day
        // photo here (unlike Full Detail's buildDayImageFigure() call
        // above). See the "Day Photos" strip in ItineraryPdfEditor.tsx,
        // which is hidden entirely while a Short Detail body is open, for
        // why: there is deliberately nothing to place a photo next to in
        // this format.

        return `
          <p><strong>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</strong></p>
          <p><strong>Activity of the day: </strong>${activityLine}</p>
          <p><strong>Accommodation: </strong>${accommodation ? escapeHtml(accommodation) : 'None'}</p>
          <p><strong>Meals Included: </strong>[Add meals]</p>
        `;
      })
      .join('');

    // ── Per-pax-group land package quotes — real tiered figures from the
    //    same pricing engine as the Itinerary → Pricing page (see
    //    buildLandPackageSectionHtml), not a flat/naive approximation.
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

  /** Cover page: full-bleed photo with the editable title/subtitle overlaid, no header/footer. */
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

  /** Body pages: the office-authored CKEditor HTML, styled to match the template's flowing pages. */
  buildBodyDocumentHtml(bodyHtml: string): string {
    // Render exactly what's persisted — whether the weather graphic is
    // present depends on detail level and was already decided at
    // generation time (see withDefaultWeatherImage()'s doc comment above),
    // so this just resolves the frontend-only weather image path to an
    // embeddable data URI before this ever reaches Puppeteer, without
    // forcing the graphic back in for Short Detail bodies that never had
    // one — see resolveWeatherImageForRender(). Any other content image
    // that happens to be one of our own "/static/..." uploads (or any other
    // root-relative src) is likewise rewritten — read straight off disk as a
    // data URI when possible — via rewriteHtmlImgSrcsForRender, so Puppeteer
    // never has to fetch it back over the network at all.
    const resolvedBodyHtml = rewriteHtmlImgSrcsForRender(resolveWeatherImageForRender(bodyHtml || ''));
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  /* Deliberately NO @page rule here (unlike buildCoverHtml's @page with
     margin: 0). This body document is rendered with displayHeaderFooter
     plus a JS-side margin option on page.pdf() (see renderWysiwygPdfBuffer)
     — that margin is what reserves HEADER_BAND_HEIGHT/FOOTER_BAND_HEIGHT/
     SIDE_MARGIN of space on every page for the header/footer templates.
     Declaring an @page margin:0 rule here as well used to fight that
     same-page JS-side margin — this is a known Chromium/Puppeteer footgun
     where a CSS @page margin and the printToPDF margin option don't
     reliably reconcile when both are present, and the CSS one silently
     won. The visible result was the entire reserved margin collapsing to
     0: side margins disappeared, content ran edge-to-edge, and the header
     logos / footer strip — still generated at their intended size — ended
     up stamped directly on top of the body text instead of sitting in the
     empty band that was supposed to exist above/below it. Leaving page
     size and margin unset here means page.pdf()'s own format:A4 plus
     margin options (set once, in the one place that also defines
     HEADER_BAND_HEIGHT etc.) are the only source of truth for this page's
     geometry. */
  ${this.bodyStyles()}
</style>
</head>
<body><div class="doc">${resolvedBodyHtml}</div></body></html>`;
  }

  /**
   * Header/footer templates repeated on every body page by Puppeteer's page.pdf().
   *
   * Puppeteer/Chromium renders these into a box that spans the FULL page
   * width (ignoring the left/right margin passed to page.pdf()) and is sized
   * to exactly match whatever is passed as `margin.top` (header) /
   * `margin.bottom` (footer) — anchored flush against the physical page edge
   * (y=0 for the header, the page's bottom edge for the footer). None of
   * that inner spacing is given to you automatically.
   *
   * Setting the wrapper's own `height` to the exact same HEADER_BAND_HEIGHT /
   * FOOTER_BAND_HEIGHT passed as the page margin (+ `box-sizing:border-box`
   * + `align-items:center`) centers the logo/strip inside that full box,
   * which — since the logo/strip itself is much smaller than the box —
   * leaves a wide, even buffer between it and both the physical page edge
   * above/below AND the body content on the other side of that same box.
   * `padding:0 SIDE_MARGIN` insets the header logos horizontally to line up
   * with where the body text itself starts and ends, matching the preview's
   * `@top-left`/`@top-right` boxes. footerTemplate() below applies the same
   * horizontal inset, plus its own top padding — see that method's comment.
   */
  private headerTemplate(): string {
    return `
      <div style="width:100%; height:${HEADER_BAND_HEIGHT}px; box-sizing:border-box; padding:0 ${SIDE_MARGIN}px; margin:0; display:flex; justify-content:space-between; align-items:center; -webkit-print-color-adjust:exact;">
        <img src="${HEADER_LOGO_LEFT()}" style="height:${HEADER_LOGO_HEIGHT}px; object-fit:contain;" />
        <img src="${HEADER_LOGO_RIGHT()}" style="height:${HEADER_LOGO_HEIGHT}px; object-fit:contain;" />
      </div>`;
  }

  private footerTemplate(): string {
    // Inset by SIDE_MARGIN on both sides — same as headerTemplate() — so the
    // footer strip lines up flush with the header logos and the body content
    // column instead of stretching edge-to-edge across the full physical
    // page. (A previous version deliberately went full-bleed here on the
    // assumption the preview's `@bottom-center` page-margin box was
    // full-bleed too, but that box only spans the width between the page's
    // own left/right margins — same as the header boxes — so the two were
    // never actually consistent with each other; full-bleed was simply
    // wrong. Puppeteer's header/footer templates render into a box spanning
    // the FULL physical page width regardless of the margin passed to
    // page.pdf(), so this padding is what actually recreates that inset
    // here, the same way it already does for headerTemplate().)
    //
    // FOOTER_TOP_GAP is the actual fix for "content runs right up against
    // the footer strip with zero breathing room": this box's top edge is
    // exactly where page.pdf()'s reserved bottom margin begins, which is
    // also exactly where the body content is forced to stop flowing — so
    // an align-items:flex-start box with no top padding put the strip
    // immediately flush against that same line, with nothing visually
    // separating "last line of content" from "top of the footer strip".
    // padding-top pushes the strip down by a real, fixed amount instead,
    // guaranteeing that gap on every page regardless of how the content
    // happens to end. The remaining space below the strip (FOOTER_BAND_HEIGHT
    // - FOOTER_TOP_GAP - FOOTER_STRIP_HEIGHT) is left as-is for the gap
    // between the strip and the physical bottom page edge.
    const FOOTER_TOP_GAP = 40;
    return `
      <div style="width:100%; height:${FOOTER_BAND_HEIGHT}px; box-sizing:border-box; padding:${FOOTER_TOP_GAP}px ${SIDE_MARGIN}px 0; margin:0; display:flex; align-items:flex-start; justify-content:center; -webkit-print-color-adjust:exact;">
        <img src="${FOOTER_STRIP()}" style="display:block; width:100%; height:${FOOTER_STRIP_HEIGHT}px; object-fit:cover; -webkit-print-color-adjust:exact;" />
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

    const browser = await puppeteer.launch({
      headless: 'new',
      // Lets you point at a system-installed Chrome (e.g.
      // /usr/bin/google-chrome-stable) instead of Puppeteer's bundled
      // Chromium build, in case that bundled build segfaults on your distro.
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
        // Must exactly match HEADER_BAND_HEIGHT / FOOTER_BAND_HEIGHT / SIDE_MARGIN
        // above — this is what actually reserves that much space for the body
        // content to flow inside of, on EVERY printed page (not just the
        // first/last), so the content can never be drawn underneath the
        // header/footer bands regardless of how many pages the document runs to.
        margin: {
          top: `${HEADER_BAND_HEIGHT}px`,
          bottom: `${FOOTER_BAND_HEIGHT}px`,
          left: `${SIDE_MARGIN}px`,
          right: `${SIDE_MARGIN}px`,
        },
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