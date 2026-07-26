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
const WEATHER_GRAPHIC = () => assetDataUri('weather.png', 'image/png');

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

        return `<h3>DAY ${String(day.dayNumber).padStart(2, '0')}: ${escapeHtml((day.title ?? '').toUpperCase())}</h3>${lines.join('')}`;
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
    //    property is left as an editable placeholder since that's bespoke
    //    marketing text the office writes per venue.
    const uniqueStays = new Map<string, { accommodation: string; destination: string }>();
    for (const r of nightsTable) {
      if (!uniqueStays.has(r.accommodation)) uniqueStays.set(r.accommodation, r);
    }
    const hotelStays = [...uniqueStays.values()].filter((s) => !isHomestay(s.accommodation));
    const homestayStays = [...uniqueStays.values()].filter((s) => isHomestay(s.accommodation));

    const accommodationHtml = `
      <h2>Accommodation</h2>
      ${hotelStays.length ? `
        <h3>Hotel Accommodation</h3>
        ${hotelStays.map((s) => `<p><strong>${escapeHtml(s.accommodation)}</strong> (${escapeHtml(s.destination)}) — <em>Add a short description of this property here.</em></p>`).join('')}
      ` : ''}
      ${homestayStays.length ? `
        <h3>Homestay Accommodation</h3>
        ${homestayStays.map((s) => `<p>In <strong>${escapeHtml(s.destination)}</strong>, you'll stay at <strong>${escapeHtml(s.accommodation)}</strong> — <em>add a short description of the host community and what to expect here.</em></p>`).join('')}
      ` : ''}
    `;

    return `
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

      <h2>SERVICES INCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's included…</li></ul>

      <h2>SERVICES EXCLUDED IN THE PACKAGE</h2>
      <ul><li>List what's excluded…</li></ul>

      ${accommodationHtml}

      ${RMT_GENERAL_INFO_HTML}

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
      /* Keep the real PDF visually consistent with the live browser preview's
         forced page-break for the trailing weather graphic — see the matching
         comment in public/pdf-assets/pdf-body-print.css. */
      img[alt="Weather"] { break-before: page; }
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
    // Resolve the frontend-only weather image path to an embeddable data URI
    // before this ever reaches Puppeteer — see resolveWeatherImageForRender().
    const resolvedBodyHtml = resolveWeatherImageForRender(bodyHtml || '');
    return `
<!DOCTYPE html>
<html><head><meta charset="utf-8" />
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