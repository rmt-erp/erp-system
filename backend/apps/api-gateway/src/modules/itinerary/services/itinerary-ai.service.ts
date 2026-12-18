import { BadRequestException, Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { AiSettingsService } from '../../ai-settings/ai-settings.service';
import type { BodyDetailLevel } from './itinerary-pdf.service';
import type { RoutePlanInput } from '../utils/itinerary-route-map.util';

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Longest route-map prompt sent to the model (characters). */
export const ROUTE_MAP_PROMPT_MAX_CHARS = 14_000;

/**
 * The "prompt" behind the Trip Summary route map: the trip brief the AI reads to work out the route (trip name,
 * destination and every day title with the items listed inside it). It is the default text shown in the editor's
 * "Generate with new prompt" dialog, and exactly what generateRouteMapPlan sends when the office has not edited it.
 */
export function buildRouteMapPrompt(input: {
  title: string;
  destination?: string | null;
  days: { dayNumber: number; title: string; activities: string[] }[];
}): string {
  const dayLines = input.days
    .map((d) => `Day ${d.dayNumber}: ${d.title || '(untitled)'}${d.activities.length ? ` | ${d.activities.join('; ')}` : ''}`)
    .join('\n')
    .slice(0, ROUTE_MAP_PROMPT_MAX_CHARS);
  return `Trip name: ${input.title || '-'}\nDestination: ${input.destination || '-'}\n\nDays:\n${dayLines}`;
}

/**
 * Tone presets offered by the "Generate with AI" tone dropdown (Edit PDF
 * page). Each entry's `instruction`/`example` is handed to ChatGPT verbatim
 * as the tone directive to calibrate the model — the office user only ever
 * sees `label`/`description`.
 */
export const AI_TONE_PRESETS = {
  formal: {
    label: 'Formal',
    description: 'Professional and respectful',
    example: 'I would appreciate your prompt assistance regarding this matter.',
  },
  'semi-formal': {
    label: 'Semi-formal',
    description: 'Professional but conversational',
    example: 'Could you please look into this issue?',
  },
  neutral: {
    label: 'Neutral',
    description: 'Straightforward and objective',
    example: 'The issue still persists.',
  },
  friendly: {
    label: 'Friendly',
    description: 'Warm and approachable',
    example: "Hi! Hope you're doing well. Could you help me with this?",
  },
  polite: {
    label: 'Polite',
    description: 'Courteous and respectful',
    example: 'Would you mind checking this when you have a chance?',
  },
  passive: {
    label: 'Passive',
    description: 'Indirect and non-confrontational',
    example: 'I was wondering if this could perhaps be reviewed.',
  },
  'passive-aggressive': {
    label: 'Passive-aggressive',
    description: 'Indirectly critical or sarcastic',
    example: 'I assumed this would have been resolved by now.',
  },
  diplomatic: {
    label: 'Diplomatic',
    description: 'Tactful and solution-oriented',
    example: "I'd appreciate discussing a solution that works for everyone.",
  },
  empathetic: {
    label: 'Empathetic',
    description: 'Understanding and compassionate',
    example: 'I understand these situations can be challenging.',
  },
  persuasive: {
    label: 'Persuasive',
    description: 'Designed to convince',
    example: 'Addressing this now will prevent future complications.',
  },
  confident: {
    label: 'Confident',
    description: 'Self-assured',
    example: "I'm confident this approach will resolve the issue.",
  },
  humble: {
    label: 'Humble',
    description: 'Modest and respectful',
    example: 'I may be mistaken, but I believe there is an issue.',
  },
  respectful: {
    label: 'Respectful',
    description: 'Maintains courtesy throughout',
    example: 'Thank you for your attention to this matter.',
  },
  professional: {
    label: 'Professional',
    description: 'Business-appropriate',
    example: 'Please find the requested information attached.',
  },
  'customer-service': {
    label: 'Customer-service',
    description: 'Helpful and reassuring',
    example: "We're happy to assist and will resolve this as quickly as possible.",
  },
  enthusiastic: {
    label: 'Enthusiastic',
    description: 'Positive and energetic',
    example: 'This is an exciting opportunity!',
  },
  encouraging: {
    label: 'Encouraging',
    description: 'Motivating and supportive',
    example: "You're making great progress—keep going!",
  },
} as const;

export type AiTone = keyof typeof AI_TONE_PRESETS;

export const AI_TONE_VALUES = Object.keys(AI_TONE_PRESETS) as AiTone[];

export const DEFAULT_AI_TONE: AiTone = 'professional';

/**
 * "rephrase" (default) preserves each section's original length/wording
 * density — used by the itinerary PDF editor's "Generate with AI", where
 * sections can contain pricing/facts blocks that shouldn't balloon.
 * "compose" is for the Send Email modal's tone picker: the input is a short
 * template stub ("Hi, please find attached...") and the office wants a
 * complete, natural, ready-to-send email in the chosen tone — not a
 * same-length rephrase of three sentences.
 */
export type AiRephraseMode = 'rephrase' | 'compose';

/**
 * "Generate with AI" for the itinerary "Edit PDF" body — sends everything
 * EXCEPT the ITINERARY and ACCOMMODATION sections to ChatGPT for a rephrase,
 * then stitches the response back into place.
 *
 * How the split works: buildDefaultBodyHtml() (see itinerary-pdf.service.ts)
 * lays the body out as a flat sequence of top-level blocks, each optionally
 * introduced by an <h2>/<h3> heading — "ACCOMMODATION LIST:", "ITINERARY:",
 * "LAND PACKAGE QUOTES BASED ON:", "EXTRA SERVICES QUOTES:", "SERVICES
 * INCLUDED…", "SERVICES EXCLUDED…". Because the office can freely edit that
 * HTML afterward in CKEditor, we can't rely on a fixed structure — instead
 * we walk the *current* body's top-level children at call time and start a
 * new "section" every time we hit a heading, carrying that heading's
 * excluded/included status forward until the next one. Anything before the
 * first heading (the AGENCY/GROUP NAME/VALIDITY preamble) counts as
 * "included" — it isn't itinerary or accommodation copy.
 */
@Injectable()
export class ItineraryAiService {
  constructor(private readonly aiSettings: AiSettingsService) {}

  async rephraseBodyHtml(
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    mode: AiRephraseMode = 'rephrase',
  ): Promise<string> {
    return this.rephraseBodyHtmlStream(bodyHtml, detailLevel, tone, undefined, mode);
  }

  /**
   * Same rephrase as above, but streams the raw model output back through
   * `onChunk` as it's generated (SSE from OpenAI's `stream: true`) instead
   * of only resolving once the whole ~20-30s response is done. `onChunk` is
   * purely a live-progress side channel for the UI ("AI is writing…") — the
   * segments/marker extraction still only happens on the FULLY accumulated
   * text at the end, same as the non-streaming path, since a marker like
   * `@@AI_SECTION_2_END@@` can't be reliably matched against a half-arrived
   * chunk. `onChunk` is optional so `rephraseBodyHtml` above can delegate
   * straight to this without every caller needing to care about streaming.
   */
  async rephraseBodyHtmlStream(
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    onChunk?: (delta: string) => void,
    mode: AiRephraseMode = 'rephrase',
  ): Promise<string> {
    const credentials = await this.aiSettings.getCredentials();
    if (!credentials) {
      throw new BadRequestException(
        'No ChatGPT API key is configured yet. Add one under Settings → AI Integration, then try again.',
      );
    }
    if (!bodyHtml || !bodyHtml.trim()) return bodyHtml;

    const strippedBodyHtml = this.stripWeatherImage(bodyHtml);
    const segments = this.splitSegments(strippedBodyHtml);
    const rephraseIndices = segments
      .map((s, i) => (s.excluded ? -1 : i))
      .filter((i) => i >= 0 && segments[i].html.trim());

    // Nothing eligible to send (e.g. the body is currently just the
    // itinerary/accommodation blocks) — return unchanged rather than
    // making a pointless API call.
    if (rephraseIndices.length === 0) return bodyHtml;

    const markedInput = rephraseIndices
      .map((idx) => `${this.startMarker(idx)}\n${segments[idx].html}\n${this.endMarker(idx)}`)
      .join('\n\n');

    const aiResponse = await this.callChatGpt(credentials, markedInput, detailLevel, tone, onChunk, mode);
    const rephrasedByIndex = this.extractSections(aiResponse, rephraseIndices);

    for (const idx of rephraseIndices) {
      const replacement = rephrasedByIndex.get(idx);
      // If a marker went missing from the model's response for some reason,
      // that one segment is silently left as-is rather than losing content.
      if (replacement && replacement.trim()) segments[idx].html = replacement.trim();
    }

    return segments.map((s) => s.html).join('\n');
  }

  // ── Trip Summary generation ───────────────────────────────────────────────

  /**
   * Writes the "Trip Summary" (three paragraphs) for the itinerary PDF from the days
   * on the plan page (day titles + their activity titles), via the office's
   * own ChatGPT key. Returns plain text — paragraphs separated by a blank
   * line, no HTML — or `null` when no key is configured or the call fails or
   * times out, so the caller can fall back to its built-in wording instead
   * of ever failing a PDF/regenerate over a summary.
   */
  async generateTripSummary(input: {
    title: string;
    durationLabel: string;
    days: { dayNumber: number; title: string; activities: string[] }[];
  }): Promise<string | null> {
    if (!input.days.length) return null;
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return null;
    }
    if (!credentials) return null;

    const dayLines = input.days
      .map((d) => `Day ${d.dayNumber}: ${d.title || '(untitled)'}${d.activities.length ? ` — ${d.activities.join('; ')}` : ''}`)
      .join('\n');

    const systemPrompt = [
      'You are a professional travel copywriter for a community-based tourism company in Nepal.',
      'Write a "Trip Summary" for a client-facing trip document, as exactly three paragraphs (about 230-270 words in total, roughly 70-90 words each).',
      'Summarise the journey day by day as a flowing story. Paragraph 1: where the journey starts and its first stretch. Paragraph 2: the places it moves through in order and the experiences along the way. Paragraph 3: how the journey builds towards its close, where it ends, and what travellers take home from it.',
      'Use ONLY the places and activities listed in the input. Never invent hotels, prices, dates, distances, or activities.',
      'Warm, polished, professional tone. Plain text only — no HTML, no markdown, no bullet points, no headings.',
      'Separate the three paragraphs with one blank line. Return only the paragraphs.',
      // Fresh wording on every generation: a random style angle is added each call.
      `Style for this version: ${pickRandom(ItineraryAiService.SUMMARY_STYLE_ANGLES)}. Do not reuse stock opening phrases such as "Embark on" or "Join us".`,
    ].join(' ');

    const userPrompt = `Trip name: ${input.title}\nDuration: ${input.durationLabel}\n\nDays:\n${dayLines}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.apiKey}` },
        body: JSON.stringify({
          model: credentials.model || 'gpt-4o-mini',
          temperature: 0.9,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!response.ok) return null;
      const data: any = await response.json();
      const text = String(data?.choices?.[0]?.message?.content ?? '')
        .replace(/```[a-z]*|```/g, '')
        .trim();
      return text || null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── Trip Highlights generation ────────────────────────────────────────────

  /**
   * Writes the five "Trip Highlights" titles for the itinerary PDF. The input
   * is every plan-page day accordion title with all of its items (activity
   * titles); the model condenses that whole trip into exactly five specific,
   * client-facing highlight titles. Returns the five titles, or `null` when no
   * key is configured, the call fails / times out, or the output is not
   * exactly five usable titles — so the caller can fall back to titles taken
   * straight from the plan instead of ever failing a PDF/regenerate over it.
   */
  async generateTripHighlights(input: {
    title: string;
    durationLabel: string;
    days: { dayNumber: number; title: string; activities: string[] }[];
  }): Promise<string[] | null> {
    if (!input.days.length) return null;
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return null;
    }
    if (!credentials) return null;

    const dayLines = input.days
      .map((d) => `Day ${d.dayNumber}: ${d.title || '(untitled)'}${d.activities.length ? ` — ${d.activities.join('; ')}` : ''}`)
      .join('\n');

    const systemPrompt = [
      'You are a professional travel copywriter for a community-based tourism company in Nepal.',
      'From the day-by-day plan below, pick the FIVE strongest highlights of the whole trip and write one title for each, for the "Trip Highlights" page of a client-facing trip document.',
      'Return a JSON object with exactly one field "titles": an array of exactly five strings, listed in the order the experiences happen on the trip.',
      'Each title must be specific: name the actual place, experience or activity from the plan (for example "Sunrise Over the Himalaya at Nagarkot"), never a generic phrase such as "Cultural Experience" or "Scenic Beauty".',
      'Each title is 3-9 words, in Title Case, with no numbering, no day labels, no trailing full stop, and no description or extra sentence.',
      'Use ONLY the places and activities listed in the input. Never invent hotels, prices, dates, distances or activities. The five titles must cover five different experiences, not the same one worded differently.',
      'Plain text only — no HTML, no markdown.',
    ].join(' ');

    const userPrompt = `Trip name: ${input.title}\nDuration: ${input.durationLabel}\n\nDays:\n${dayLines}`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.apiKey}` },
          body: JSON.stringify({
            model: credentials.model || 'gpt-4o-mini',
            temperature: 0.7,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!response.ok) continue;
        const data: any = await response.json();
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
        const raw: unknown[] = Array.isArray(parsed?.titles) ? parsed.titles : [];
        const titles = raw
          .map((t) =>
            String(t ?? '')
              .replace(/<[^>]*>/g, '')
              .replace(/\s+/g, ' ')
              .replace(/^\s*(?:day\s*\d+\s*[:.\-–—]\s*|\d+[.)]\s*|[-•*]\s*)/i, '')
              .replace(/[.\s]+$/, '')
              .trim(),
          )
          .filter((t) => t && t.length <= 90);
        if (titles.length !== 5) continue;
        if (new Set(titles.map((t) => t.toLowerCase())).size !== 5) continue;
        return titles;
      } catch {
        /* retry once, then fall back to titles taken from the plan */
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // ── Trip route map generation ─────────────────────────────────────────────

  /**
   * Reads the WHOLE itinerary — the trip name plus every day accordion title and every item listed inside it —
   * and returns the trip's route as an ordered list of stops (towns, villages, trek camps, base camps), each with
   * how it is reached from the previous stop (road / trek / flight) and approximate coordinates. The route-map
   * builder (utils/itinerary-route-map.util.ts) turns this into the illustrated map shown on the Trip Summary page.
   * Returns `null` when no key is configured, the call fails / times out, or fewer than two stops come back — the
   * caller then reads the route straight from the day titles + items instead, so a PDF never fails over the map.
   */
  async generateRouteMapPlan(input: {
    title: string;
    destination?: string | null;
    days: { dayNumber: number; title: string; activities: string[] }[];
    /**
     * An edited route-map prompt from the editor's "Generate with new prompt" dialog. When set (non-blank) it is read
     * INSTEAD of the brief built from `days` (the fixed drawing rules below still apply), so `days` may be empty.
     */
    customPrompt?: string;
  }): Promise<RoutePlanInput | null> {
    const customPrompt = (input.customPrompt ?? '').trim().slice(0, ROUTE_MAP_PROMPT_MAX_CHARS);
    if (!input.days.length && !customPrompt) return null;
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return null;
    }
    if (!credentials) return null;

    const systemPrompt = [
      'You draw the route map for a client-facing trip document of a tour company in Nepal / the Himalaya.',
      'Read the trip name and EVERY day title and every item listed inside it (transfers, flights, treks, sightseeing, hotels, activities), then list the route the travellers follow as an ordered list of stops.',
      'Return a JSON object with exactly one field \"stops\": an array of 2 to 16 objects, in the order the travellers visit them, each with: \"name\" (string), \"lat\" (number), \"lon\" (number) and \"legFromPrevious\" (\"road\", \"trek\" or \"flight\"; null for the first stop).',
      'A stop is a named place: a city, town, village, trek camp / lodge stop, pass, lake or base camp (for example \"Kathmandu\", \"Pokhara\", \"Ghorepani\", \"Annapurna Base Camp\"). Never list an individual hotel, restaurant, shop or museum as a stop, and never invent a place that is not in the input.',
      'Use the place name in common English spelling, without day numbers or descriptions. Do not repeat a stop twice in a row, and list a place again only when the route really returns to it (for example the way back through Pokhara to Kathmandu).',
      'If the trip starts in a city and returns to it at the end, list that city again as the final stop so the route closes the loop.',
      '\"legFromPrevious\" is how the travellers get from the previous stop to this one: \"trek\" when they walk / hike / trek, \"flight\" when they fly (including helicopter flights), otherwise \"road\" (car, bus, jeep, drive, train, boat).',
      '\"lat\" and \"lon\" are the approximate decimal coordinates of the place (Himalayan region: latitude 24-33, longitude 78-94).',
      'Return only the JSON object.',
      // Only when the office edited the prompt: tell the model the text may be a free-form brief, not a day list.
      ...(customPrompt
        ? [
            'The text you receive was written or edited by the office. It may be a trip brief, a list of places or extra instructions about the route (places to add, remove, reorder or how legs are travelled): follow it for the route, and still answer in the JSON format above.',
          ]
        : []),
    ].join(' ');

    const userPrompt = customPrompt || buildRouteMapPrompt(input);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.apiKey}` },
          body: JSON.stringify({
            model: credentials.model || 'gpt-4o-mini',
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!response.ok) continue;
        const data: any = await response.json();
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
        const stops: unknown[] = Array.isArray(parsed?.stops) ? parsed.stops : [];
        if (stops.length < 2) continue;
        return { stops: stops as NonNullable<RoutePlanInput['stops']> };
      } catch {
        /* retry once, then the caller reads the route from the day titles + items */
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // ── Day-by-day narratives ─────────────────────────────────────────────────

  /**
   * Writes the short narrative under each day of the Descriptive Itinerary's "Day by Day Itinerary"
   * (the text under "DAY 1: KATHMANDU" and its ACTIVITIES / ACCOMMODATION row). Every day gets EXACTLY
   * three paragraphs of about the same length, summarising everything planned on that day (its
   * activities, accommodation and the descriptions of every item on the day).
   *
   * Days are sent in small batches (run in parallel) and each batch gets one retry for the days that came
   * back unusable. Returns a map dayNumber -> three paragraphs for the days it could write; a day that
   * is missing from the map (no ChatGPT key, call failed / timed out, wrong paragraph count or length) is
   * rendered by the caller's built-in fallback, so a PDF / regenerate never fails over it.
   */
  async generateDayNarratives(input: {
    title: string;
    days: { dayNumber: number; title: string; activities: string[]; accommodation: string[]; details: string[] }[];
  }): Promise<Map<number, string[]>> {
    const result = new Map<number, string[]>();
    if (!input.days.length) return result;
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return result;
    }
    if (!credentials) return result;
    const creds = credentials;

    const MIN_WORDS = 25;
    const MAX_WORDS = 70;
    const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
    const clip = (t: string, max: number) => (t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t);

    const systemPrompt = [
      'You are a professional travel copywriter for a community-based tourism company in Nepal.',
      'For each day below, write the short narrative that sits under that day\'s heading in a client-facing day-by-day itinerary, summarising everything planned on that day.',
      'Return a JSON object with exactly one field "days": an array with one object per input day, each shaped {"dayNumber": <the same number as the input>, "paragraphs": [<three strings>]}.',
      'Every day has EXACTLY three paragraphs of 40-50 words each (about 135 words per day) — the same length for every day, however much or little source text a day has.',
      'Paragraph 1: how the day begins — the place, the arrival or the transfer and travel of the day. Paragraph 2: the main experiences and activities of the day. Paragraph 3: the accommodation, when one is named, and how the day comes to a close; when the accommodation is "not yet selected", do not mention any hotel.',
      'Use ONLY the information given for that day. Never invent hotels, prices, times, distances, altitudes, names or activities; when little is given, write calmly about the place and the listed activities without adding new facts.',
      'Address the guests as "you". Warm, polished, professional tone. Plain text only — no HTML, no markdown, no bullet points, no headings, no emojis. Do not begin with "Day N" and do not repeat the day heading as a title. Do not start two days with the same words.',
    ].join(' ');

    const dayBlock = (d: (typeof input.days)[number]) => {
      const details = d.details
        .slice(0, 8)
        .map((t) => `- ${clip(t.replace(/\s+/g, ' ').trim(), 600)}`)
        .join('\n');
      return [
        `Day ${d.dayNumber}: ${d.title || '(untitled)'}`,
        `Activities: ${d.activities.length ? d.activities.join('; ') : 'none listed'}`,
        `Accommodation: ${d.accommodation.length ? d.accommodation.join('; ') : 'not yet selected'}`,
        `Planned on this day (source text):\n${details || '- (nothing further listed)'}`,
      ].join('\n');
    };

    const runBatch = async (batch: typeof input.days) => {
      let pending = batch;
      for (let attempt = 0; attempt < 2 && pending.length; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 40_000);
        try {
          const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${creds.apiKey}` },
            body: JSON.stringify({
              model: creds.model || 'gpt-4o-mini',
              temperature: 0.6,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: `Trip name: ${input.title}\n\n${pending.map(dayBlock).join('\n\n')}` },
              ],
            }),
          });
          if (!response.ok) continue;
          const data: any = await response.json();
          const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
          const wanted = new Set(pending.map((d) => d.dayNumber));
          for (const entry of Array.isArray(parsed?.days) ? parsed.days : []) {
            const dayNumber = Number(entry?.dayNumber);
            if (!wanted.has(dayNumber)) continue;
            const paragraphs: string[] = (Array.isArray(entry?.paragraphs) ? entry.paragraphs : []).map((p: unknown) =>
              String(p ?? '')
                .replace(/<[^>]*>/g, '')
                .replace(/\s+/g, ' ')
                .trim(),
            );
            if (paragraphs.length !== 3) continue;
            if (!paragraphs.every((p) => wordCount(p) >= MIN_WORDS && wordCount(p) <= MAX_WORDS)) continue;
            result.set(dayNumber, paragraphs);
          }
        } catch {
          /* retry once for the days still missing, then the caller's fallback text is used */
        } finally {
          clearTimeout(timer);
        }
        pending = pending.filter((d) => !result.has(d.dayNumber));
      }
    };

    const BATCH_SIZE = 4;
    const batches: (typeof input.days)[] = [];
    for (let i = 0; i < input.days.length; i += BATCH_SIZE) batches.push(input.days.slice(i, i + BATCH_SIZE));
    await Promise.all(batches.map((b) => runBatch(b)));
    return result;
  }

  /**
   * Writes EXTRA text for days of the "Day by Day Itinerary" that leave empty space at the foot of their page.
   * The caller (the Edit PDF page's day-gap planner) measures the space, asks for about `targetWords` new words per
   * day and trims the text sentence by sentence until it really fits, so a little too much is fine but too little
   * leaves the gap. The text continues the day's existing narrative: it never repeats it and never adds facts that
   * are not in the day's own data (no new hotels, prices, times, distances, altitudes or names).
   *
   * Returns a map dayNumber -> 1-3 paragraphs for the days it could write. A day that is missing (no ChatGPT key,
   * call failed or timed out, unusable answer) is simply left as it is, so nothing ever fails over this.
   */
  async generateDayGapText(input: {
    title: string;
    days: { dayNumber: number; title: string; activities: string[]; accommodation: string[]; existing: string[]; targetWords: number }[];
  }): Promise<Map<number, string[]>> {
    const result = new Map<number, string[]>();
    if (!input.days.length) return result;
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return result;
    }
    if (!credentials) return result;
    const creds = credentials;

    const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
    const clip = (t: string, max: number) => (t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t);
    // One paragraph per ~70 words, at most three.
    const paragraphsFor = (words: number) => Math.min(3, Math.max(1, Math.round(words / 70)));

    const systemPrompt = [
      'You are a professional travel copywriter for a community-based tourism company in Nepal.',
      'Each day below already has a short narrative under its heading in a client-facing day-by-day itinerary, but there is empty space left under it on the page. Write ADDITIONAL text that continues that narrative and fills the space.',
      'Return a JSON object with exactly one field "days": an array with one object per input day, each shaped {"dayNumber": <the same number as the input>, "paragraphs": [<strings>]}.',
      'For each day write the number of paragraphs and the total number of words that day asks for (a little over is fine, never under by much). Each paragraph is 2-4 full sentences.',
      'Continue naturally from the existing text: do NOT repeat or rephrase what it already says, do not summarise it, and do not start with a greeting or a heading. Add depth — the atmosphere of the place, what the listed activities are like for the guests, the pace of the day and how it connects to the journey.',
      'Use ONLY the information given for that day. Never invent hotels, prices, times, distances, altitudes, names, weather, facilities or activities that are not listed; when little is given, write calmly about the place and the listed activities without adding new facts. When the accommodation is "not yet selected", do not mention any hotel.',
      'Address the guests as "you". Warm, polished, professional tone, in the same voice as the existing text. Plain text only — no HTML, no markdown, no bullet points, no headings, no emojis. Every paragraph must end with a complete sentence.',
    ].join(' ');

    const dayBlock = (d: (typeof input.days)[number]) =>
      [
        `Day ${d.dayNumber}: ${d.title || '(untitled)'}`,
        `Activities: ${d.activities.length ? d.activities.join('; ') : 'none listed'}`,
        `Accommodation: ${d.accommodation.length ? d.accommodation.join('; ') : 'not yet selected'}`,
        `Existing text (already on the page — continue from it, do not repeat it):\n${
          d.existing.length ? d.existing.map((t) => `- ${clip(t.replace(/\s+/g, ' ').trim(), 700)}`).join('\n') : '- (none)'
        }`,
        `Write: ${paragraphsFor(d.targetWords)} paragraph(s), about ${d.targetWords} words in total.`,
      ].join('\n');

    const runBatch = async (batch: typeof input.days) => {
      let pending = batch;
      for (let attempt = 0; attempt < 2 && pending.length; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 40_000);
        try {
          const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${creds.apiKey}` },
            body: JSON.stringify({
              model: creds.model || 'gpt-4o-mini',
              temperature: 0.6,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: `Trip name: ${input.title}\n\n${pending.map(dayBlock).join('\n\n')}` },
              ],
            }),
          });
          if (!response.ok) continue;
          const data: any = await response.json();
          const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
          const wanted = new Map(pending.map((d) => [d.dayNumber, d]));
          for (const entry of Array.isArray(parsed?.days) ? parsed.days : []) {
            const dayNumber = Number(entry?.dayNumber);
            const day = wanted.get(dayNumber);
            if (!day) continue;
            const paragraphs: string[] = (Array.isArray(entry?.paragraphs) ? entry.paragraphs : [])
              .map((p: unknown) =>
                String(p ?? '')
                  .replace(/<[^>]*>/g, '')
                  .replace(/\s+/g, ' ')
                  .trim(),
              )
              .filter(Boolean)
              .slice(0, 3);
            if (!paragraphs.length) continue;
            const total = paragraphs.reduce((n, p) => n + wordCount(p), 0);
            // Far too short to be worth placing, or wildly over what was asked for (the caller trims, but not that much).
            if (total < Math.min(15, day.targetWords) || total > day.targetWords * 2 + 40) continue;
            result.set(dayNumber, paragraphs);
          }
        } catch {
          /* retry once for the days still missing, then the day is left as it is */
        } finally {
          clearTimeout(timer);
        }
        pending = pending.filter((d) => !result.has(d.dayNumber));
      }
    };

    const BATCH_SIZE = 4;
    const batches: (typeof input.days)[] = [];
    for (let i = 0; i < input.days.length; i += BATCH_SIZE) batches.push(input.days.slice(i, i + BATCH_SIZE));
    await Promise.all(batches.map((b) => runBatch(b)));
    return result;
  }

  /** Same as generateDayGapText, taking the request body as posted and returning a plain list (for the controllers). */
  async generateDayGapTextList(input: {
    title?: string;
    days: { dayNumber: number; title?: string; activities: string[]; accommodation: string[]; existing: string[]; targetWords: number }[];
  }): Promise<{ dayNumber: number; paragraphs: string[] }[]> {
    const map = await this.generateDayGapText({
      title: input.title ?? '',
      days: (input.days ?? []).map((d) => ({ ...d, title: d.title ?? '' })),
    });
    return Array.from(map.entries()).map(([dayNumber, paragraphs]) => ({ dayNumber, paragraphs }));
  }

  /** Random style angles for the Trip Summary — one is picked per generation so the text differs each time. */
  private static readonly SUMMARY_STYLE_ANGLES = [
    'open with the arrival and let the journey unfold in order, with a calm and inviting voice',
    'open with the landscapes and scenery, then move through the places with a vivid, descriptive voice',
    'open with the people and communities travellers will meet, then follow the route with a warm, personal voice',
    'open with the cultural and spiritual character of the trip, then follow the route with a reflective, elegant voice',
    'open with the sense of adventure and discovery, then follow the route with an energetic yet polished voice',
    'open with the rhythm of the journey from start to finish, with a smooth, storytelling voice',
  ];

  // ── "Namaste from Nepal" intro generation ─────────────────────────────────

  /** Random angles for the intro — one is picked per generation so the wording differs each time. */
  private static readonly NAMASTE_STYLE_ANGLES = [
    'a warm, welcoming voice that speaks directly to the travel professional reading it',
    'an elegant, story-led voice that opens with the idea of Nepal as a living story',
    'a confident, professional voice that leads with community impact and credibility',
    'a reflective, gentle voice that leads with connection between travellers and hosts',
    'an inspiring voice that leads with the people and places behind the journey',
  ];

  /**
   * Fixed facts the "Namaste from Nepal" page must always carry. Every phrase
   * must appear verbatim in the AI output (checked below) — otherwise the
   * caller falls back to the built-in static text rather than shipping an
   * intro with a missing figure, award or partner name.
   */
  private static readonly NAMASTE_REQUIRED_PHRASES = [
    'Community Homestay Network (CHN)',
    '51 community homestays',
    '95 immersive cultural experiences',
    '408 households',
    '2,000 community members',
    'Global Good Awards',
    'IWTFF Awards',
    'Arival Spotlight Award',
    'BBC',
    'National Geographic',
    'TIME',
    'The Guardian',
    'Outside',
    'Community Connect',
    'Royal Mountain Travel',
    'We are proud to present this journey.',
  ];

  /**
   * Writes the "Namaste from Nepal" intro page text via the office's ChatGPT
   * key, with a fixed instruction prefix (the facts and structure below) plus
   * a random style angle so every generation reads differently. Returns six
   * plain-text paragraphs (a–f, in page order: a+b left column, c–f right
   * column) or `null` when no key is configured, the call fails/times out, or
   * the output drops a required fact — so a PDF/regenerate never fails over it.
   */
  async generateNamasteIntro(): Promise<Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f', string> | null> {
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return null;
    }
    if (!credentials) return null;

    const systemPrompt = [
      'You are a professional travel copywriter for Community Homestay Network (CHN) and Royal Mountain Travel (RMT) in Nepal.',
      'Write the "Namaste from Nepal" welcome page of a client-facing trip document for travel agents.',
      'Return a JSON object with exactly six string fields "a","b","c","d","e","f" — six plain-text paragraphs, no HTML, no markdown.',
      'Rewrite the FACTS below in fresh wording; keep every fact and slightly expand the prose, so the page is a little LONGER than the facts as written (about 10-15% more words overall), never shorter.',
      'Do not invent any figure, award, publication, partner, date or claim that is not in the FACTS.',
      'Paragraph plan — a: why Nepal and CHN\'s community-first belief (80-95 words). b: the size and reach of the network, ending on a full stop (50-60 words). c: the awards and media recognition, as one complete sentence-group (50-65 words). d: the Community Connect programme (60-75 words). e: the CHN + RMT partnership, the Travel Agents Special Edition (85-100 words). f: a short closing about this itinerary combining luxury, meaning, community connection and wellness, whose last words are exactly "We are proud to present:" (30-40 words).',
      'These phrases must appear VERBATIM (same spelling and capitalisation) somewhere in your text: ' +
        ItineraryAiService.NAMASTE_REQUIRED_PHRASES.map((x) => `"${x}"`).join(', ') + '.',
      `Style for this version: ${pickRandom(ItineraryAiService.NAMASTE_STYLE_ANGLES)}. Warm, polished and professional.`,
    ].join(' ');

    const userPrompt = [
      'FACTS:',
      '- Nepal is a living story of culture, wellness and community. CHN believes tourism can do more than showcase landscapes: by placing communities at the heart of travel, CHN empowers local hosts, artisans and cultural custodians to shape experiences that honour their heritage, generate equitable benefits and forge genuine connections between travellers and the people they meet.',
      '- The network spans over 51 community homestays and 95 immersive cultural experiences, reaching over 408 households and 2,000 community members, the majority of whom are women.',
      '- CHN\'s leadership in responsible community tourism has been recognised globally with the Global Good Awards, IWTFF Awards and the Arival Spotlight Award; its work has been featured in the BBC, National Geographic, TIME and The Guardian. Recently, Outside recognised CHN as one of the Best Adventure Travel Companies.',
      '- This familiarisation journey is part of Community Connect, CHN\'s flagship programme for co-creating meaningful connections between Nepal\'s communities and the global travel industry. Since its launch in 2024 it has welcomed over 100 travel professionals, journalists and content creators, offering them the chance to experience Nepal through the people, cultures and women-led enterprises that make each destination unique.',
      '- The Travel Agents Special Edition brings together CHN\'s deep-rooted community network and entrepreneurial spirit with Royal Mountain Travel (RMT)\'s two decades of expertise in crafting and delivering exceptional tours, treks and community-centred journeys across Nepal, Tibet and Bhutan. Together they combine immersive, community-driven experiences with a commitment to shared impact, sustainability and service excellence, creating journeys that reward travellers and local hosts alike.',
      '- This itinerary is an opportunity to experience how a luxury journey can also be deeply meaningful through genuine community connection and wellness experiences. We are proud to present this journey.',
    ].join('\n');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.apiKey}` },
          body: JSON.stringify({
            model: credentials.model || 'gpt-4o-mini',
            temperature: 0.9,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!response.ok) continue;
        const data: any = await response.json();
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
        const out = {} as Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f', string>;
        for (const k of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
          const v = String(parsed?.[k] ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
          if (!v) throw new Error('missing paragraph');
          out[k] = v;
        }
        const all = Object.values(out).join(' ');
        if (!ItineraryAiService.NAMASTE_REQUIRED_PHRASES.every((ph) => all.includes(ph))) continue;
        if (!out.f.trim().endsWith('We are proud to present this journey.')) continue;
        return out;
      } catch {
        /* retry once, then fall back to the static text */
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // ── Destination country (drives the Namaste page) ──────────────────────────

  /**
   * Reads the itinerary title, destination and every day title + item and decides which country the trip is
   * mainly in: Nepal, Bhutan or Tibet. Returns `null` when no key is configured, the call fails/times out or the
   * answer is not one of the three — the caller then falls back to a keyword scan, so a PDF never fails over it.
   */
  async detectDestinationCountry(input: {
    title: string;
    destination?: string | null;
    days: { dayNumber: number; title: string; activities: string[] }[];
  }): Promise<'Nepal' | 'Bhutan' | 'Tibet' | null> {
    let credentials: { apiKey: string; model: string } | null = null;
    try {
      credentials = await this.aiSettings.getCredentials();
    } catch {
      return null;
    }
    if (!credentials) return null;

    const systemPrompt = [
      'You classify a travel itinerary by country.',
      'Read the itinerary title, destination and every day title and item (places, hotels, activities, flights, transfers).',
      'Decide which ONE country the trip is mainly in: "Nepal", "Bhutan" or "Tibet".',
      'If the trip covers more than one of them, answer with the country where most of the days are spent (if tied, the country the trip starts in).',
      'Return a JSON object with exactly one string field "country" whose value is exactly one of: Nepal, Bhutan, Tibet.',
    ].join(' ');
    const userPrompt = [
      `Title: ${input.title || '-'}`,
      `Destination: ${input.destination || '-'}`,
      ...input.days.map(
        (d) => `Day ${d.dayNumber}: ${d.title || '-'}${d.activities.length ? ` | ${d.activities.join('; ')}` : ''}`,
      ),
    ]
      .join('\n')
      .slice(0, 12_000);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      try {
        const response: any = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.apiKey}` },
          body: JSON.stringify({
            model: credentials.model || 'gpt-4o-mini',
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!response.ok) continue;
        const data: any = await response.json();
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? '{}'));
        const answer = String(parsed?.country ?? '').trim().toLowerCase();
        if (answer === 'nepal') return 'Nepal';
        if (answer === 'bhutan') return 'Bhutan';
        if (answer === 'tibet') return 'Tibet';
      } catch {
        /* retry once, then the caller's keyword fallback is used */
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // ── Weather graphic ───────────────────────────────────────────────────────

  /**
   * The trailing weather graphic (see ItineraryPdfEditor.tsx /
   * itinerary-pdf.service.ts's withDefaultWeatherImage()) is a plain <img>,
   * not rephrasable content — sending it to ChatGPT wastes tokens and risks
   * the model mangling the tag despite instructions not to. Whether it
   * belongs in the result is purely a function of detail level, decided
   * back on the frontend once the rephrase comes back (see
   * ItineraryPdfEditor.tsx's aiRephraseMutation), so it's simplest to just
   * drop it here before splitting into segments and never send it at all.
   */
  private stripWeatherImage(bodyHtml: string): string {
    const $ = cheerio.load(bodyHtml, null, false);
    $('img[alt="Weather"]').each((_, img) => {
      const $img = $(img);
      const $figure = $img.parent('figure');
      // Remove the wrapping <figure> too if the image was the only thing
      // in it (the usual case — see withDefaultWeatherImage()) rather than
      // leaving an empty <figure></figure> behind.
      if ($figure.length && $figure.contents().length === 1) {
        $figure.remove();
      } else {
        $img.remove();
      }
    });
    return $.root().html() ?? '';
  }

  // ── Section splitting ─────────────────────────────────────────────────────

  private static readonly EXCLUDE_HEADING_PATTERN = /itinerary|accommodat|accomodat/i;

  private splitSegments(bodyHtml: string): { html: string; excluded: boolean }[] {
    // Fragment parse (no <html>/<body> wrapper injected) so re-serializing
    // each child's outerHTML below reproduces exactly what was there.
    const $ = cheerio.load(bodyHtml, null, false);
    const children = $.root().children().toArray();

    const segments: { html: string; excluded: boolean }[] = [];
    let currentExcluded = false;
    let currentParts: string[] = [];

    const flush = () => {
      if (currentParts.length) segments.push({ html: currentParts.join(''), excluded: currentExcluded });
      currentParts = [];
    };

    for (const el of children) {
      const tag = (el as any).tagName?.toLowerCase();
      const $el = $(el);
      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        flush();
        currentExcluded = ItineraryAiService.EXCLUDE_HEADING_PATTERN.test($el.text());
      }
      currentParts.push($.html($el));
    }
    flush();

    return segments;
  }

  // ── Marker helpers ────────────────────────────────────────────────────────

  private startMarker(idx: number): string {
    return `@@AI_SECTION_${idx}_START@@`;
  }

  private endMarker(idx: number): string {
    return `@@AI_SECTION_${idx}_END@@`;
  }

  private extractSections(aiResponse: string, indices: number[]): Map<number, string> {
    const out = new Map<number, string>();
    for (const idx of indices) {
      const start = this.startMarker(idx);
      const end = this.endMarker(idx);
      const startPos = aiResponse.indexOf(start);
      const endPos = aiResponse.indexOf(end);
      if (startPos === -1 || endPos === -1 || endPos < startPos) continue;
      out.set(idx, aiResponse.slice(startPos + start.length, endPos));
    }
    return out;
  }

  // ── ChatGPT call ──────────────────────────────────────────────────────────

  // A different opening line is picked (plus a unique nonce appended) on
  // every call — this is the "different suffix every time" the rephrase
  // prompt starts with, so repeated "Generate with AI" clicks on the same
  // content don't keep coming back with the same wording. Kept tone-neutral
  // now that tone is a separate, explicit instruction (see toneInstruction
  // in callChatGpt) driven by the office's dropdown selection — these lines
  // only vary the phrasing of "rephrase this", not the voice.
  private static readonly OPENING_LINES = [
    'Please rephrase the following travel-document sections.',
    'Rewrite the following travel-document sections.',
    'Refresh the wording of the following travel-document sections.',
    'Rework the following travel-document sections.',
    'Rephrase the following travel-document sections with fresh phrasing.',
    'Restyle the wording of the following travel-document sections.',
  ];

  private randomOpeningLine(): string {
    const line = ItineraryAiService.OPENING_LINES[
      Math.floor(Math.random() * ItineraryAiService.OPENING_LINES.length)
    ];
    const nonce = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    return `${line} (variation ${nonce})`;
  }

  private async callChatGpt(
    credentials: { apiKey: string; model: string },
    markedInput: string,
    detailLevel: BodyDetailLevel,
    tone: AiTone,
    onChunk?: (delta: string) => void,
    mode: AiRephraseMode = 'rephrase',
  ): Promise<string> {
    const detailInstruction =
      mode === 'compose'
        ? 'Do not just preserve the original wording length. Expand each section into a complete, natural, ' +
          'ready-to-send email written fully in the requested tone: include a fitting greeting and sign-off if the ' +
          'section reads like the start of a message, add natural transitions, and write full sentences rather than ' +
          'a bare rephrase. Keep every fact, name, number, date, and price exactly as given — only add natural ' +
          'language around them, never invent new facts or details.'
        : detailLevel === 'short'
        ? 'Condense each section down to its most essential wording while keeping every fact — shorter than the original.'
        : 'Keep each section at roughly its original length and level of detail — rephrase the wording, not the amount of information.';

    const tonePreset = AI_TONE_PRESETS[tone] ?? AI_TONE_PRESETS[DEFAULT_AI_TONE];
    const toneInstruction =
      `Write EVERY section strictly in a "${tonePreset.label}" tone — ${tonePreset.description.toLowerCase()}. ` +
      `For calibration only (do not copy it or reuse its wording/subject matter), here is an example of that ` +
      `tone's voice: "${tonePreset.example}". Apply this tone consistently to all sections and do not blend in ` +
      `any other tone or voice.`;

    const systemPrompt = [
      'You are a professional travel-document copywriter.',
      'You will receive one or more HTML sections, each wrapped between a start marker line ' +
        '(e.g. "@@AI_SECTION_2_START@@") and a matching end marker line (e.g. "@@AI_SECTION_2_END@@").',
      'Rephrase ONLY the human-readable text inside each section. Keep every HTML tag exactly as given ' +
        '(same tags, same attributes, same nesting) — only the wording should change.',
      'Never change numbers, prices, totals, currency codes, dates, percentages, or proper nouns ' +
        '(company, agency, vendor, or place names).',
      'Never add, remove, merge, reorder, or rename sections or markers — return exactly the markers you were given.',
      detailInstruction,
      toneInstruction,
      'Return ONLY the HTML with its original markers — no commentary, no markdown code fences, no extra text.',
    ].join(' ');

    const userPrompt = `${this.randomOpeningLine()}\n\n${markedInput}`;

    // Typed `any` rather than the DOM `Response` type — this file only
    // needs Node's built-in global `fetch` (Node 18+), and the backend's
    // tsconfig may not include DOM lib types.
    let response: any;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${credentials.apiKey}`,
        },
        body: JSON.stringify({
          model: credentials.model || 'gpt-4o-mini',
          temperature: 0.9,
          stream: true,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
    } catch (err: any) {
      throw new BadRequestException(`Could not reach ChatGPT: ${err?.message || 'network error'}`);
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      let message = errText;
      try {
        message = JSON.parse(errText)?.error?.message || errText;
      } catch {
        /* keep raw text */
      }
      throw new BadRequestException(`ChatGPT request failed (${response.status}): ${message || response.statusText}`);
    }

    // ── Consume the SSE stream ────────────────────────────────────────────
    // OpenAI's `stream: true` response body is a sequence of
    // `data: {json}\n\n` lines (and a final `data: [DONE]\n\n`). We read it
    // as raw bytes, split on newlines ourselves (chunk boundaries from the
    // network don't line up with "one line per read" — a line can arrive
    // split across two reads, hence the `buffer` carry-over below), and
    // forward each token's text through `onChunk` the moment it arrives so
    // the caller (the SSE controller endpoint) can relay it to the browser
    // in near-real-time instead of the person staring at a spinner for the
    // whole ~20-30s round trip.
    if (!response.body || typeof response.body.getReader !== 'function') {
      // Extremely old runtime/polyfill without a streamable body — fall
      // back to reading it all at once (still correct, just not streamed).
      const data: any = await response.json();
      const content = data?.choices?.[0]?.message?.content ?? '';
      if (content && onChunk) onChunk(content);
      if (!content) throw new BadRequestException('ChatGPT returned an empty response.');
      return String(content).replace(/```html|```/g, '').trim();
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? ''; // last (possibly incomplete) line carried over to the next read

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice('data:'.length).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const delta: string | undefined = parsed?.choices?.[0]?.delta?.content;
          if (delta) {
            full += delta;
            onChunk?.(delta);
          }
        } catch {
          // Malformed/partial JSON on a line boundary — skip rather than
          // crash the whole generation over one unparsable SSE frame.
        }
      }
    }

    if (!full) throw new BadRequestException('ChatGPT returned an empty response.');
    return full.replace(/```html|```/g, '').trim();
  }
}