// Fills the empty space left under a "Day by Day Itinerary" day with extra AI-written text.
//
// WHY
// Each day block (`.chn-dd`) is kept whole on a page (break-inside: avoid). When the next day does not fit in what is
// left of the page, it moves to the next page and the foot of the current page stays empty — e.g. Day 1 fills half a
// page and Days 2 and 3 start on the next one. This planner finds those pages and lets the AI continue the day's text
// so the page is filled.
//
// HOW
// 1. A real pagination pass (Paged.js + pdf-body-print.css, off-screen — see paginate() in galleryPagePlanner.ts)
//    finds every page whose LAST content is a whole day block that is followed by another day on a later page, and
//    measures the free space under it. Pages with less than a few lines of room are left alone, and so is the very
//    last day (what follows it is a new section that starts on its own page anyway).
// 2. One request asks the AI for new text for all of those days, each with a target word count worked out from the
//    free space (`fetchFill` — POST .../pdf-document/ai-day-fill). The AI sees the day's title, activities,
//    accommodation and existing paragraphs, and is told to continue the text without repeating it or inventing facts.
// 3. The text is added to the day, one gap at a time, as extra `<p class="chn-dd-fill">` paragraphs under the day's
//    own text (before its "Pick up time" line). After each insertion the document is paginated again and the result
//    is checked: the day must stay on the same page, still end at least SAFETY_PX above the foot of the page, and
//    the page count must not change. Text that does not fit is cut sentence by sentence (largest number of sentences
//    that fits wins). A day that cannot take even one sentence is left as it was.
//
// The result is plain static HTML, so the saved body, the live preview and the downloaded PDF all render the same
// markup. Every call is a full re-plan: fill paragraphs added earlier are removed first. Never throws — on any
// problem (no AI key, network error, ...) the body is returned without fill text.

import { paginate, type Snapshot } from '@/lib/galleryPagePlanner';

/** Class of the extra paragraphs (allow-listed in RichTextEditor.tsx; styled like the day's other paragraphs). */
export const DAY_FILL_CLASS = 'chn-dd-fill';

// MUST match `.chn-overview .chn-dd-body p` in pdf-body-print.css / bodyStyles(): 10pt text, line-height 1.45, 12px under each paragraph.
const LINE_HEIGHT_PX = 19.33;
const PARAGRAPH_GAP_PX = 12;
/** Room kept free under the day after filling, so a slightly different line break in the real PDF can't push the whole day onto the next page. */
export const DAY_FILL_SAFETY_PX = 60;
/** A gap must take at least this many lines of text to be worth filling. */
const MIN_LINES = 3;
/** Words per line the target is worked out with — a little under what 10pt Playfair really sets, so the AI is asked for slightly less than fits. */
const WORDS_PER_LINE = 12;
const MAX_TARGET_WORDS = 400;
/** The day block counts as "last on the page" when the page's last block ends within this many px of it (its own bottom margin). */
const END_TOLERANCE_PX = 36;

export interface DayFillRequestDay {
  dayNumber: number;
  title: string;
  activities: string[];
  accommodation: string[];
  existing: string[];
  targetWords: number;
}

/** Asks the AI for extra text. Resolves with dayNumber -> paragraphs; days it could not write are simply missing. */
export type DayFillFetcher = (days: DayFillRequestDay[]) => Promise<{ dayNumber: number; paragraphs: string[] }[]>;

export interface DayFillResult {
  html: string;
  /** Day numbers that got extra text. */
  filled: number[];
  /** How many gaps were found worth filling. */
  gaps: number;
}

interface Gap {
  n: number;
  pageIndex: number;
  free: number;
  targetWords: number;
}

// ── HTML helpers ─────────────────────────────────────────────────────────────

function parse(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(`<div id="gp-root">${html}</div>`, 'text/html');
  return doc.getElementById('gp-root') as HTMLElement;
}

/** Removes every fill paragraph this planner added earlier. Returns the same string when there are none. */
export function stripDayFill(html: string): string {
  if (!html || !html.includes(DAY_FILL_CLASS)) return html;
  const root = parse(html);
  const found = root.querySelectorAll(`p.${DAY_FILL_CLASS}`);
  if (!found.length) return html;
  found.forEach((el) => el.remove());
  return root.innerHTML;
}

/** True when the body holds at least one fill paragraph. */
export function hasDayFill(html: string): boolean {
  return !!html && html.includes(DAY_FILL_CLASS);
}

// The fixed lines at the end of a day's body: its "Pick up time" and its flight lines ("Flight number", "Flight departure
// date", "Flight arrival date"). They are neither narrative text to continue nor a place to insert fill text after.
const PICKUP_RE = /^\s*(pick\s*up\s*time|flight\s+(number|departure\s+date|arrival\s+date))/i;

function textOf(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** What the AI needs to know about each `.chn-dd` block, in document order. `hasBody` = it has narrative text to continue. */
function readDays(html: string): (Omit<DayFillRequestDay, 'targetWords'> & { hasBody: boolean })[] {
  const root = parse(html);
  return Array.from(root.querySelectorAll<HTMLElement>('.chn-dd')).map((dd, n) => {
    const num = textOf(dd.querySelector('.chn-dd-num'));
    const dayNumber = Number(num.match(/\d+/)?.[0]) || n + 1;
    const titleEl = dd.querySelector('.chn-dd-title')?.cloneNode(true) as HTMLElement | undefined;
    titleEl?.querySelector('.chn-dd-num')?.remove();
    const cols = dd.querySelectorAll('.chn-dd-col');
    const vals = (col: Element | undefined, skip: string) =>
      Array.from(col?.querySelectorAll('.chn-dd-val') ?? [])
        .map((v) => textOf(v))
        .filter((t) => t && t !== skip);
    const existing = Array.from(dd.querySelectorAll('.chn-dd-body p'))
      .map((p) => textOf(p))
      .filter((t) => t && !PICKUP_RE.test(t));
    return {
      dayNumber,
      title: textOf(titleEl),
      activities: vals(cols[0], '–'),
      accommodation: vals(cols[1], 'TBD'),
      existing,
      hasBody: existing.length > 0,
    };
  });
}

/** Splits paragraphs into sentences, remembering which paragraph each came from. */
function toSentences(paragraphs: string[]): { text: string; para: number }[] {
  const out: { text: string; para: number }[] = [];
  paragraphs.forEach((p, para) => {
    const parts = p.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+["')\]”’]*|[^.!?]+$/g) ?? [];
    parts.forEach((t) => {
      const text = t.trim();
      if (text) out.push({ text, para });
    });
  });
  return out;
}

/** The first `k` sentences, grouped back into their paragraphs. */
function paragraphsOf(sentences: { text: string; para: number }[], k: number): string[] {
  const groups = new Map<number, string[]>();
  sentences.slice(0, k).forEach((s) => {
    const list = groups.get(s.para) ?? [];
    list.push(s.text);
    groups.set(s.para, list);
  });
  return Array.from(groups.keys())
    .sort((a, b) => a - b)
    .map((para) => (groups.get(para) as string[]).join(' '));
}

/** Adds `paragraphs` as fill paragraphs to the n-th day block, after its own text and before its "Pick up time" / flight lines. */
function insertFill(html: string, n: number, paragraphs: string[]): string {
  const root = parse(html);
  const dd = root.querySelectorAll('.chn-dd')[n];
  const body = dd?.querySelector('.chn-dd-body');
  if (!dd || !body) return html;
  const own = Array.from(body.children).filter((el) => el.tagName === 'P' && !PICKUP_RE.test(el.textContent ?? ''));
  const anchor = own[own.length - 1] ?? null;
  const doc = root.ownerDocument;
  let after: Element | null = anchor;
  paragraphs.forEach((text) => {
    const p = doc.createElement('p');
    p.className = DAY_FILL_CLASS;
    p.textContent = text;
    if (after) after.insertAdjacentElement('afterend', p);
    else body.insertBefore(p, body.firstChild);
    after = p;
  });
  return root.innerHTML;
}

// ── Finding the gaps ─────────────────────────────────────────────────────────

function findGaps(snap: Snapshot, totalDays: number, hasBody: boolean[]): Gap[] {
  const gaps: Gap[] = [];
  for (const page of snap.pages) {
    const last = page.dds[page.dds.length - 1];
    if (!last || last.splitFrom || last.splitTo) continue;
    // The very last day is followed by a new section on its own page — that gap is normal.
    if (last.n >= totalDays - 1) continue;
    if (!hasBody[last.n]) continue;
    // Something other than this day (a day photo, ...) ends the page -> no gap to fill.
    const lastBlock = page.blocks[page.blocks.length - 1];
    if (!lastBlock || lastBlock.bottom - last.bottom > END_TOLERANCE_PX) continue;
    const free = page.contentBottom - last.bottom;
    const lines = Math.floor((free - DAY_FILL_SAFETY_PX - PARAGRAPH_GAP_PX) / LINE_HEIGHT_PX);
    if (lines < MIN_LINES) continue;
    gaps.push({ n: last.n, pageIndex: page.index, free, targetWords: Math.min(MAX_TARGET_WORDS, lines * WORDS_PER_LINE) });
  }
  return gaps;
}

// ── The planner ──────────────────────────────────────────────────────────────

/**
 * Returns `baseHtml` with AI-written fill text added under every Day by Day day that leaves empty space at the foot
 * of its page (fill text added earlier is removed first, so this is always a full re-plan). Never throws.
 */
export async function planDayGapFill(baseHtml: string, fetchFill: DayFillFetcher): Promise<DayFillResult> {
  const clean = stripDayFill(baseHtml || '');
  const none: DayFillResult = { html: clean, filled: [], gaps: 0 };
  try {
    if (!clean.trim() || !clean.includes('chn-dd')) return none;
    const days = readDays(clean);
    if (!days.length) return none;

    let snap = await paginate(clean);
    const gaps = findGaps(snap, days.length, days.map((d) => d.hasBody));
    if (!gaps.length) return none;

    const written = new Map<number, string[]>();
    const answer = await fetchFill(
      gaps.map((g) => {
        const d = days[g.n];
        return {
          dayNumber: d.dayNumber,
          title: d.title,
          activities: d.activities,
          accommodation: d.accommodation,
          existing: d.existing,
          targetWords: g.targetWords,
        };
      }),
    );
    answer.forEach((a) => {
      const paragraphs = (a.paragraphs ?? []).map((p) => String(p ?? '').trim()).filter(Boolean);
      if (paragraphs.length) written.set(a.dayNumber, paragraphs);
    });
    if (!written.size) return { ...none, gaps: gaps.length };

    let html = clean;
    const filled: number[] = [];
    for (const gap of gaps) {
      const day = days[gap.n];
      const sentences = toSentences(written.get(day.dayNumber) ?? []);
      if (!sentences.length) continue;
      const basePage = snap.pages.find((p) => p.dds.some((d) => d.n === gap.n));
      if (!basePage) continue;

      // Does the day still sit cleanly on its page with its first `k` fill sentences?
      const tryFit = async (k: number): Promise<{ html: string; snap: Snapshot } | null> => {
        const trial = insertFill(html, gap.n, paragraphsOf(sentences, k));
        if (trial === html) return null;
        const trialSnap = await paginate(trial);
        const page = trialSnap.pages.find((p) => p.dds.some((d) => d.n === gap.n && !d.splitFrom && !d.splitTo));
        const dd = page?.dds.find((d) => d.n === gap.n);
        const ok =
          !!page &&
          !!dd &&
          page.index === basePage.index &&
          trialSnap.pages.length === snap.pages.length &&
          dd.bottom <= page.contentBottom - DAY_FILL_SAFETY_PX;
        return ok ? { html: trial, snap: trialSnap } : null;
      };

      // All sentences first; otherwise the largest number of sentences that fits (fit is monotonic in k).
      let best = await tryFit(sentences.length);
      if (!best) {
        let lo = 1;
        let hi = sentences.length - 1;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          const fit = await tryFit(mid);
          if (fit) {
            best = fit;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
      }
      if (!best) continue;
      html = best.html;
      snap = best.snap;
      filled.push(day.dayNumber);
    }
    return { html, filled, gaps: gaps.length };
  } catch {
    return none;
  }
}