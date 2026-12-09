/**
 * Trip route map for the "Trip Summary" page.
 *
 * The AI step (ItineraryAiService.generateRouteMapPlan) reads the whole itinerary and returns the ordered stops
 * with how each leg is travelled. This file turns that into a clean illustrated route map (SVG): grey country
 * borders, red route (solid = road, dotted = trek, dashed = flight), black stops, open rings where the road
 * ends and the trek begins, bus / hiker icons, a bold START • END marker and a small locator inset.
 *
 * Coordinates of well-known places come from the built-in gazetteer below (more reliable than model-written
 * numbers); the AI's own coordinates are only used for places the gazetteer does not know. If the AI is not
 * available, routeFromDays() reads the day titles + items for known places instead, so a map still appears.
 */

export type RouteMode = 'road' | 'trek' | 'flight';

export interface RouteStop {
  name: string;
  lat: number;
  lon: number;
  /** How this stop is reached from the previous one (null for the first stop). */
  mode: RouteMode | null;
}

export interface RoutePlanInput {
  stops?: { name?: unknown; lat?: unknown; lon?: unknown; legFromPrevious?: unknown }[];
}

/** Frame the map is shown in on the PDF page (CSS px). The SVG uses the same aspect ratio, so nothing is cropped. */
export const ROUTE_MAP_FRAME_W = 340;
export const ROUTE_MAP_FRAME_H = 300;

// ───────────────────────────── Gazetteer ─────────────────────────────

type Place = { name: string; lat: number; lon: number; aliases?: string[] };

const PLACES: Place[] = [
  // Kathmandu valley & around
  { name: 'Kathmandu', lat: 27.7172, lon: 85.324, aliases: ['kathmandu valley'] },
  { name: 'Patan', lat: 27.6644, lon: 85.3188, aliases: ['lalitpur'] },
  { name: 'Bhaktapur', lat: 27.671, lon: 85.4298 },
  { name: 'Nagarkot', lat: 27.7172, lon: 85.52 },
  { name: 'Dhulikhel', lat: 27.6196, lon: 85.5389 },
  { name: 'Namobuddha', lat: 27.58, lon: 85.56 },
  { name: 'Nuwakot', lat: 27.917, lon: 85.167 },
  // Central / western Nepal
  { name: 'Pokhara', lat: 28.2096, lon: 83.9856 },
  { name: 'Sarangkot', lat: 28.2437, lon: 83.9486 },
  { name: 'Chitwan', lat: 27.5291, lon: 84.3542, aliases: ['sauraha', 'chitwan national park'] },
  { name: 'Lumbini', lat: 27.4833, lon: 83.276 },
  { name: 'Bandipur', lat: 27.939, lon: 84.409 },
  { name: 'Gorkha', lat: 28.0, lon: 84.63 },
  { name: 'Janakpur', lat: 26.7288, lon: 85.926 },
  { name: 'Biratnagar', lat: 26.4525, lon: 87.2718 },
  { name: 'Bhairahawa', lat: 27.505, lon: 83.45 },
  { name: 'Nepalgunj', lat: 28.05, lon: 81.617 },
  { name: 'Bardia', lat: 28.35, lon: 81.5, aliases: ['bardiya'] },
  { name: 'Jomsom', lat: 28.78, lon: 83.723 },
  { name: 'Kagbeni', lat: 28.835, lon: 83.779 },
  { name: 'Muktinath', lat: 28.817, lon: 83.871 },
  { name: 'Lo Manthang', lat: 29.183, lon: 83.95, aliases: ['upper mustang'] },
  { name: 'Rara Lake', lat: 29.526, lon: 82.087, aliases: ['rara'] },
  { name: 'Ilam', lat: 26.909, lon: 87.928 },
  // Annapurna region
  { name: 'Annapurna Base Camp', lat: 28.53, lon: 83.878, aliases: ['abc', 'annapurna sanctuary'] },
  { name: 'Machhapuchhre Base Camp', lat: 28.4975, lon: 83.91, aliases: ['machapuchare base camp', 'mbc'] },
  { name: 'Deurali', lat: 28.464, lon: 83.865 },
  { name: 'Himalaya Hotel', lat: 28.44, lon: 83.853, aliases: ['himalaya'] },
  { name: 'Dovan', lat: 28.417, lon: 83.842 },
  { name: 'Bamboo', lat: 28.404, lon: 83.833 },
  { name: 'Sinuwa', lat: 28.388, lon: 83.825 },
  { name: 'Chhomrong', lat: 28.377, lon: 83.819, aliases: ['chomrong'] },
  { name: 'Jhinudanda', lat: 28.362, lon: 83.829, aliases: ['jhinu danda', 'jhinu'] },
  { name: 'Tadapani', lat: 28.39, lon: 83.8 },
  { name: 'Ghorepani', lat: 28.4, lon: 83.7, aliases: ['ghandruk'] },
  { name: 'Poon Hill', lat: 28.4, lon: 83.69 },
  { name: 'Tirkhedhunga', lat: 28.3, lon: 83.74, aliases: ['tikhedhunga', 'ulleri'] },
  { name: 'Birethanti', lat: 28.2745, lon: 83.8 },
  { name: 'Ghattekhola', lat: 28.2995, lon: 83.9, aliases: ['ghatte khola'] },
  { name: 'Pothana', lat: 28.3265, lon: 83.8915, aliases: ['potana', 'dhampus', 'landruk'] },
  { name: 'Nayapul', lat: 28.2705, lon: 83.795 },
  // Everest / Khumbu
  { name: 'Lukla', lat: 27.6869, lon: 86.7314 },
  { name: 'Phakding', lat: 27.744, lon: 86.712 },
  { name: 'Namche Bazaar', lat: 27.8069, lon: 86.714, aliases: ['namche', 'namche bazar'] },
  { name: 'Khumjung', lat: 27.825, lon: 86.714 },
  { name: 'Tengboche', lat: 27.836, lon: 86.764 },
  { name: 'Pangboche', lat: 27.862, lon: 86.792 },
  { name: 'Dingboche', lat: 27.892, lon: 86.831 },
  { name: 'Chhukung', lat: 27.902, lon: 86.914, aliases: ['chukhung'] },
  { name: 'Lobuche', lat: 27.95, lon: 86.81 },
  { name: 'Gorak Shep', lat: 27.98, lon: 86.828, aliases: ['gorakshep'] },
  { name: 'Kala Patthar', lat: 27.996, lon: 86.827 },
  { name: 'Everest Base Camp', lat: 28.0043, lon: 86.8528, aliases: ['ebc'] },
  { name: 'Gokyo', lat: 27.954, lon: 86.694 },
  { name: 'Kanchenjunga Base Camp', lat: 27.722, lon: 88.185 },
  { name: 'Tumlingtar', lat: 27.316, lon: 87.195 },
  // Langtang / Manaslu
  { name: 'Syabrubesi', lat: 28.16, lon: 85.3, aliases: ['syabru besi'] },
  { name: 'Kyanjin Gompa', lat: 28.211, lon: 85.568, aliases: ['kyanjin'] },
  { name: 'Langtang', lat: 28.2135, lon: 85.5185, aliases: ['langtang valley'] },
  { name: 'Gosainkunda', lat: 28.083, lon: 85.415, aliases: ['gosaikunda', 'gosainkund'] },
  { name: 'Arughat', lat: 28.04, lon: 84.82 },
  { name: 'Samagaon', lat: 28.55, lon: 84.63, aliases: ['sama gaon'] },
  { name: 'Larkya La', lat: 28.63, lon: 84.63, aliases: ['larkya pass'] },
  // Bhutan
  { name: 'Paro', lat: 27.4305, lon: 89.4134 },
  { name: 'Thimphu', lat: 27.4728, lon: 89.639 },
  { name: 'Punakha', lat: 27.592, lon: 89.878 },
  { name: 'Wangdue Phodrang', lat: 27.486, lon: 89.899, aliases: ['wangdue'] },
  { name: 'Phobjikha', lat: 27.467, lon: 90.183, aliases: ['gangtey', 'phobjikha valley'] },
  { name: 'Trongsa', lat: 27.5, lon: 90.508 },
  { name: 'Bumthang', lat: 27.549, lon: 90.746, aliases: ['jakar'] },
  { name: 'Haa', lat: 27.387, lon: 89.284, aliases: ['haa valley'] },
  { name: 'Dochula Pass', lat: 27.496, lon: 89.749, aliases: ['dochula'] },
  { name: "Tiger's Nest", lat: 27.4916, lon: 89.3633, aliases: ['taktsang', 'tigers nest', 'paro taktsang'] },
  { name: 'Mongar', lat: 27.275, lon: 91.237 },
  { name: 'Trashigang', lat: 27.333, lon: 91.553 },
  { name: 'Gelephu', lat: 26.856, lon: 90.493 },
  { name: 'Phuentsholing', lat: 26.85, lon: 89.383 },
  // Tibet
  { name: 'Lhasa', lat: 29.65, lon: 91.1 },
  { name: 'Shigatse', lat: 29.267, lon: 88.88 },
  { name: 'Gyantse', lat: 28.917, lon: 89.6 },
  { name: 'Tsedang', lat: 29.26, lon: 91.77, aliases: ['tsetang', 'samye'] },
  { name: 'Yamdrok Lake', lat: 28.98, lon: 90.4, aliases: ['yamdrok', 'yamdrok tso'] },
  { name: 'Namtso Lake', lat: 30.73, lon: 90.55, aliases: ['namtso', 'nam tso'] },
  { name: 'Kyirong', lat: 28.333, lon: 85.3, aliases: ['gyirong', 'kerung'] },
  { name: 'Zhangmu', lat: 27.983, lon: 85.983, aliases: ['khasa', 'kodari'] },
  { name: 'Nyalam', lat: 28.18, lon: 85.97 },
  { name: 'Tingri', lat: 28.65, lon: 87.12 },
  { name: 'Rongbuk', lat: 28.195, lon: 86.85, aliases: ['rongbuk monastery'] },
  { name: 'Saga', lat: 29.33, lon: 85.23 },
  { name: 'Mount Kailash', lat: 31.069, lon: 81.312, aliases: ['kailash', 'darchen', 'mt kailash'] },
  { name: 'Lake Manasarovar', lat: 30.667, lon: 81.45, aliases: ['manasarovar', 'mansarovar'] },
  // Gateways just across the border
  { name: 'Darjeeling', lat: 27.041, lon: 88.2663 },
  { name: 'Siliguri', lat: 26.7271, lon: 88.3953 },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const PLACE_BY_KEY = new Map<string, Place>();
for (const p of PLACES) {
  PLACE_BY_KEY.set(norm(p.name), p);
  for (const a of p.aliases ?? []) PLACE_BY_KEY.set(norm(a), p);
}
/** Longest names first, so "Everest Base Camp" is matched before anything shorter inside it. */
const SCAN_KEYS = [...PLACE_BY_KEY.keys()].sort((a, b) => b.length - a.length);

// ───────────────────────────── Route extraction ─────────────────────────────

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const toMode = (v: unknown): RouteMode | null => {
  const s = String(v ?? '').toLowerCase();
  if (s === 'trek' || s === 'walk' || s === 'hike') return 'trek';
  if (s === 'flight' || s === 'fly' || s === 'air') return 'flight';
  if (s === 'road' || s === 'drive' || s === 'bus' || s === 'train') return 'road';
  return null;
};

function dedupeConsecutive(stops: RouteStop[]): RouteStop[] {
  const out: RouteStop[] = [];
  for (const s of stops) {
    if (out.length && norm(out[out.length - 1].name) === norm(s.name)) continue;
    out.push(out.length ? s : { ...s, mode: null });
  }
  return out;
}

/** AI answer -> validated stops. Known places use gazetteer coordinates; unknown ones need sane coordinates. */
export function routeFromPlan(plan: RoutePlanInput | null | undefined): RouteStop[] {
  const raw = Array.isArray(plan?.stops) ? plan!.stops! : [];
  const stops: RouteStop[] = [];
  for (const r of raw) {
    const name = String(r?.name ?? '').trim();
    if (!name) continue;
    const known = PLACE_BY_KEY.get(norm(name));
    let lat: number | undefined;
    let lon: number | undefined;
    let label = name;
    if (known) {
      lat = known.lat;
      lon = known.lon;
      label = known.name;
    } else if (isNum(r.lat) && isNum(r.lon) && r.lat > 24 && r.lat < 33 && r.lon > 78 && r.lon < 94) {
      lat = r.lat;
      lon = r.lon;
    }
    if (lat === undefined || lon === undefined) continue;
    stops.push({ name: label, lat, lon, mode: toMode(r.legFromPrevious) ?? 'road' });
  }
  return trimStops(dedupeConsecutive(stops));
}

/** No AI: read the day titles + items in order and pick up every known place. */
export function routeFromDays(days: { title?: string | null; activities?: string[] }[]): RouteStop[] {
  const stops: RouteStop[] = [];
  for (const d of days) {
    const text = ` ${norm([d.title ?? '', ...(d.activities ?? [])].join(' | '))} `;
    const mode: RouteMode = /\b(trek|trekking|hike|hiking|walk)\b/.test(text)
      ? 'trek'
      : /\b(fly|flight|flies)\b/.test(text)
        ? 'flight'
        : 'road';
    const hits: { idx: number; place: Place }[] = [];
    let masked = text;
    for (const key of SCAN_KEYS) {
      const re = new RegExp(`(?<![a-z0-9])${key}(?![a-z0-9])`);
      const m = re.exec(masked);
      if (!m) continue;
      hits.push({ idx: m.index, place: PLACE_BY_KEY.get(key)! });
      masked = masked.slice(0, m.index) + ' '.repeat(key.length) + masked.slice(m.index + key.length);
    }
    hits.sort((a, b) => a.idx - b.idx);
    for (const h of hits) stops.push({ name: h.place.name, lat: h.place.lat, lon: h.place.lon, mode });
  }
  return trimStops(dedupeConsecutive(stops));
}

/** At most 18 stops, keeping the first and last (an even sample in between). */
function trimStops(stops: RouteStop[]): RouteStop[] {
  const MAX = 18;
  if (stops.length <= MAX) return stops;
  const out: RouteStop[] = [];
  for (let i = 0; i < MAX; i += 1) out.push(stops[Math.round((i * (stops.length - 1)) / (MAX - 1))]);
  return dedupeConsecutive(out);
}

// ───────────────────────────── Borders (decorative) ─────────────────────────────

// [lon, lat] — simplified outlines, only used as light grey boundary lines.
const NEPAL: [number, number][] = [
  [81.03, 30.23], [80.78, 30.15], [80.55, 29.85], [80.4, 29.6], [80.25, 29.2], [80.07, 28.83], [80.6, 28.67],
  [81.1, 28.3], [81.7, 27.95], [82.4, 27.62], [83.0, 27.4], [83.4, 27.45], [83.9, 27.4], [84.4, 27.3], [84.87, 27.02],
  [85.4, 26.7], [86.0, 26.62], [86.6, 26.42], [87.3, 26.38], [87.9, 26.42], [88.17, 26.37], [88.1, 26.8], [88.08, 27.4],
  [88.15, 27.87], [87.55, 27.82], [87.0, 27.95], [86.65, 28.12], [86.1, 27.95], [85.8, 28.25], [85.35, 28.35],
  [84.75, 28.55], [84.2, 28.85], [84.05, 29.3], [83.45, 29.28], [83.0, 29.4], [82.5, 29.65], [82.05, 30.05], [81.45, 30.4],
];
const BHUTAN: [number, number][] = [
  [88.75, 27.35], [89.0, 27.95], [89.6, 28.25], [90.3, 28.25], [91.0, 28.05], [91.6, 27.98], [91.95, 27.5], [92.1, 26.9],
  [91.5, 26.8], [90.4, 26.85], [89.4, 26.85], [88.9, 26.95],
];

// ───────────────────────────── SVG renderer ─────────────────────────────

const W = ROUTE_MAP_FRAME_W * 2;
const H = ROUTE_MAP_FRAME_H * 2;
// Brochure palette: red routes, black stops + names, light-grey boundaries, white page, blue centre of the START marker.
const RED = '#E94B4B';
const PURPLE = '#344C91';
const INK = '#171717';
const GREY = '#D9D9D9';
const FONT = `'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif`;

type Box = { x: number; y: number; w: number; h: number };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (n: number) => Math.round(n * 10) / 10;

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function smoothClosed(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n < 3) return '';
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  let d = `M${f(mid(pts[n - 1], pts[0]).x)} ${f(mid(pts[n - 1], pts[0]).y)}`;
  for (let i = 0; i < n; i += 1) {
    const c = pts[i];
    const m = mid(pts[i], pts[(i + 1) % n]);
    d += ` Q${f(c.x)} ${f(c.y)} ${f(m.x)} ${f(m.y)}`;
  }
  return `${d}Z`;
}

function splitLabel(name: string): string[] {
  if (name.length <= 13 || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

const BUS_ICON = (x: number, y: number) =>
  `<g transform="translate(${f(x)} ${f(y)})" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><rect x="-17" y="-10" width="34" height="19" rx="4.5" fill="#fff"/><line x1="-17" y1="-1" x2="17" y2="-1" fill="none"/><line x1="-6" y1="-10" x2="-6" y2="-1"/><line x1="5" y1="-10" x2="5" y2="-1"/><circle cx="-9" cy="10" r="3" fill="${INK}"/><circle cx="9" cy="10" r="3" fill="${INK}"/></g>`;
const HIKER_ICON = (x: number, y: number) =>
  `<g transform="translate(${f(x)} ${f(y)})" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" fill="none"><circle cx="0" cy="-14" r="3.6" fill="${INK}" stroke="none"/><path d="M0 -9 L0 3 M0 3 L-6 14 M0 3 L5 14 M0 -6 L-7 1 M7 -5 L10 14"/></g>`;
const PLANE_ICON = (x: number, y: number, deg: number) =>
  `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)})"><path d="M0 -15 L3.5 -4 L15 3 L15 6.5 L3.5 3.5 L2.5 11 L6 13.5 L6 16 L0 14.5 L-6 16 L-6 13.5 L-2.5 11 L-3.5 3.5 L-15 6.5 L-15 3 L-3.5 -4 Z" fill="${INK}"/></g>`;

/**
 * Draws the route map. Returns the SVG markup, or null when there are fewer than two distinct places.
 */
export function buildRouteMapSvg(input: RouteStop[]): string | null {
  const stops = dedupeConsecutive(input);
  const names = new Set(stops.map((s) => norm(s.name)));
  if (names.size < 2) return null;

  // ── Projection (equirectangular, corrected for latitude) ──
  const lats = stops.map((s) => s.lat);
  const lons = stops.map((s) => s.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  // ── Schematic warp ──
  // A trek cluster (a dozen villages inside ~0.3°) is tiny next to a far-away start / end city (Kathmandu is
  // ~1.5° away), so on a true-to-scale map the cluster collapses into one blob. Like a hand-drawn route map, the
  // distance of far-away places from the cluster is compressed and the dense middle of the cluster is magnified,
  // which gives the villages room while keeping their order and direction.
  const distinct = new Map<string, { x: number; y: number }>();
  for (const s of stops) distinct.set(norm(s.name), { x: s.lon * kx, y: -s.lat });
  const dpts = [...distinct.values()];
  const median = (a: number[]) => {
    const t = [...a].sort((p, q) => p - q);
    const m = t.length >> 1;
    return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
  };
  const wcx = median(dpts.map((p) => p.x));
  const wcy = median(dpts.map((p) => p.y));
  const wd = dpts.map((p) => Math.hypot(p.x - wcx, p.y - wcy)).sort((a, b) => a - b);
  const warpR0 = Math.max(wd[Math.floor((wd.length - 1) * 0.75)] * 1.5, 0.15);
  const WARP_FAR = 0.3;
  const WARP_NEAR_POWER = 0.4; // < 1 magnifies the dense middle of the cluster (a fisheye); order and direction are kept
  const warp = (x: number, y: number) => {
    const dx = x - wcx;
    const dy = y - wcy;
    const r = Math.hypot(dx, dy);
    if (r === 0) return { x, y };
    const r2 =
      r <= warpR0
        ? warpR0 * Math.pow(r / warpR0, WARP_NEAR_POWER)
        : warpR0 + (r - warpR0) * WARP_NEAR_POWER * WARP_FAR;
    return { x: wcx + (dx * r2) / r, y: wcy + (dy * r2) / r };
  };
  const wpts = dpts.map((p) => warp(p.x, p.y));
  let minX = Math.min(...wpts.map((p) => p.x));
  let maxX = Math.max(...wpts.map((p) => p.x));
  let minY = Math.min(...wpts.map((p) => p.y));
  let maxY = Math.max(...wpts.map((p) => p.y));
  const minSpanX = 1.3 * kx;
  const minSpanY = 0.75;
  if (maxX - minX < minSpanX) {
    const c = (minX + maxX) / 2;
    minX = c - minSpanX / 2;
    maxX = c + minSpanX / 2;
  }
  if (maxY - minY < minSpanY) {
    const c = (minY + maxY) / 2;
    minY = c - minSpanY / 2;
    maxY = c + minSpanY / 2;
  }
  const padX = 120;
  const padY = 100;
  const scale = Math.min((W - 2 * padX) / (maxX - minX), (H - 2 * padY) / (maxY - minY));
  const offX = (W - (maxX - minX) * scale) / 2;
  const offY = (H - (maxY - minY) * scale) / 2;
  const proj = (lon: number, lat: number) => {
    const w = warp(lon * kx, -lat);
    return { x: offX + (w.x - minX) * scale, y: offY + (w.y - minY) * scale };
  };

  // ── One node per distinct place; spread apart nodes that would sit on top of each other ──
  type Node = { key: string; name: string; x: number; y: number; ox: number; oy: number };
  const nodes = new Map<string, Node>();
  for (const s of stops) {
    const k = norm(s.name);
    if (!nodes.has(k)) {
      const p = proj(s.lon, s.lat);
      nodes.set(k, { key: k, name: s.name, x: p.x, y: p.y, ox: p.x, oy: p.y });
    }
  }
  const list = [...nodes.values()];
  const MIN_D = 64;
  for (let it = 0; it < 160; it += 1) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= MIN_D) continue;
        if (d < 0.01) {
          const ang = (i * 2.399 + j) % (Math.PI * 2);
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const push = (MIN_D - d) / 2;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
      }
    }
    for (const n of list) {
      n.x += (n.ox - n.x) * 0.04;
      n.y += (n.oy - n.y) * 0.04;
      n.x = Math.min(W - 70, Math.max(70, n.x));
      n.y = Math.min(H - 60, Math.max(60, n.y));
    }
  }

  // ── Legs ──
  type Leg = { a: Node; b: Node; mode: RouteMode; bow: number; paired: boolean };
  const legs: Leg[] = [];
  for (let i = 1; i < stops.length; i += 1) {
    const a = nodes.get(norm(stops[i - 1].name))!;
    const b = nodes.get(norm(stops[i].name))!;
    if (a === b) continue;
    legs.push({ a, b, mode: stops[i].mode ?? 'road', bow: 0, paired: false });
  }
  const pairCount = new Map<string, number>();
  const pairKey = (l: Leg) => [l.a.key, l.b.key].sort().join('|');
  legs.forEach((l) => pairCount.set(pairKey(l), (pairCount.get(pairKey(l)) ?? 0) + 1));
  // Every route line is a smooth curve — never a straight segment. A leg that is travelled more than once (out and
  // back) bows to its own side; all other legs bow alternately left / right so the route flows like a hand-drawn
  // line. The bow is 14–34px deep, so even a short leg is visibly curved and a long one never swings wide.
  const bowFor = (len: number) => Math.min(34, Math.max(14, len * 0.12)) / Math.max(len, 1);
  legs.forEach((l, idx) => {
    const len = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
    if ((pairCount.get(pairKey(l)) ?? 0) > 1) {
      l.paired = true;
      l.bow = bowFor(len);
    } else {
      l.bow = bowFor(len) * (idx % 2 === 0 ? -1 : 1);
    }
  });

  const ctrl = (l: Leg) => {
    const mx = (l.a.x + l.b.x) / 2;
    const my = (l.a.y + l.b.y) / 2;
    const dx = l.b.x - l.a.x;
    const dy = l.b.y - l.a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: mx + (dy / len) * len * l.bow * 2, y: my - (dx / len) * len * l.bow * 2, len, dx, dy };
  };
  const at = (l: Leg, t: number) => {
    const c = ctrl(l);
    const x = (1 - t) * (1 - t) * l.a.x + 2 * (1 - t) * t * c.x + t * t * l.b.x;
    const y = (1 - t) * (1 - t) * l.a.y + 2 * (1 - t) * t * c.y + t * t * l.b.y;
    const tx = 2 * (1 - t) * (c.x - l.a.x) + 2 * t * (l.b.x - c.x);
    const ty = 2 * (1 - t) * (c.y - l.a.y) + 2 * t * (l.b.y - c.y);
    const tl = Math.hypot(tx, ty) || 1;
    return { x, y, tx: tx / tl, ty: ty / tl };
  };

  // ── Which stops are mode changes (road ends / trek starts) ──
  const transition = new Set<string>();
  for (let i = 1; i < stops.length - 1; i += 1) {
    const inM = stops[i].mode;
    const outM = stops[i + 1].mode;
    if (inM && outM && inM !== outM && (inM === 'trek' || outM === 'trek')) transition.add(norm(stops[i].name));
  }
  const startKey = norm(stops[0].name);
  const endKey = norm(stops[stops.length - 1].name);
  const isLoop = startKey === endKey;
  transition.delete(startKey);
  transition.delete(endKey);

  // ── Obstacles for label placement ──
  const obstacles: { box: Box; weight: number }[] = [];
  for (const n of list) {
    const r = n.key === startKey ? 20 : 11;
    obstacles.push({ box: { x: n.x - r, y: n.y - r, w: r * 2, h: r * 2 }, weight: 4 });
  }
  for (const l of legs) {
    for (let t = 0.05; t < 1; t += 0.06) {
      const p = at(l, t);
      obstacles.push({ box: { x: p.x - 4, y: p.y - 4, w: 8, h: 8 }, weight: 0.5 });
    }
  }

  // ── Icons (bus on road legs, hiker on trek legs, plane on flights) ──
  const icons: string[] = [];
  const iconCount = { road: 0, trek: 0, flight: 0 };
  for (const l of legs) {
    const c = ctrl(l);
    if (c.len < 80 || iconCount[l.mode] >= 4) continue;
    const mid = at(l, 0.5);
    const nx = c.dy / c.len;
    const ny = -c.dx / c.len;
    // the icon sits on the outer side of the curve, clear of the line itself
    const side = l.bow < 0 ? -1 : 1;
    const off = l.mode === 'trek' ? 24 : 26;
    const x = mid.x + nx * off * side;
    const y = mid.y + ny * off * side;
    if (l.mode === 'road') icons.push(BUS_ICON(x, y));
    else if (l.mode === 'trek') icons.push(HIKER_ICON(x, y));
    else icons.push(PLANE_ICON(mid.x, mid.y, (Math.atan2(mid.ty, mid.tx) * 180) / Math.PI + 90));
    iconCount[l.mode] += 1;
    obstacles.push({ box: { x: x - 20, y: y - 18, w: 40, h: 36 }, weight: 3 });
  }

  // ── Locator inset (corner with the fewest nodes nearby) ──
  const INS = 128;
  const insMargin = 16;
  const corners: Box[] = [
    { x: insMargin, y: H - INS - insMargin, w: INS, h: INS },
    { x: insMargin, y: insMargin, w: INS, h: INS },
    { x: W - INS - insMargin, y: H - INS - insMargin, w: INS, h: INS },
    { x: W - INS - insMargin, y: insMargin, w: INS, h: INS },
  ];
  const cornerScore = (c: Box) =>
    list.reduce((s, n) => {
      const dx = Math.max(c.x - n.x, 0, n.x - (c.x + c.w));
      const dy = Math.max(c.y - n.y, 0, n.y - (c.y + c.h));
      return s + (Math.hypot(dx, dy) < 70 ? 1 : 0);
    }, 0);
  const inset = corners.reduce((best, c) => (cornerScore(c) < cornerScore(best) ? c : best), corners[0]);
  obstacles.push({ box: inset, weight: 6 });

  // ── Labels ──
  type Label = { lines: string[]; fs: number; italic: boolean; box: Box; anchor: 'start' | 'middle' | 'end'; sub?: string };
  const placed: Box[] = [];
  const labels: Label[] = [];
  const order = [...list].sort((a, b) => (a.key === startKey ? -1 : b.key === startKey ? 1 : 0));
  for (const n of order) {
    const isStart = n.key === startKey;
    const fs = isStart ? 27 : 21;
    const lines = splitLabel(n.name);
    const sub = isStart ? (isLoop ? 'START • END' : 'START') : n.key === endKey ? 'END' : undefined;
    const subFs = 13;
    const w = Math.max(...lines.map((l) => l.length)) * fs * 0.58 + 4;
    const h = lines.length * fs * 1.12 + (sub ? subFs * 1.3 : 0);
    const r = isStart ? 20 : 10;
    const gap = 9;
    const cands: { box: Box; anchor: Label['anchor'] }[] = [
      { box: { x: n.x + r + gap, y: n.y - h / 2, w, h }, anchor: 'start' },
      { box: { x: n.x - r - gap - w, y: n.y - h / 2, w, h }, anchor: 'end' },
      { box: { x: n.x - w / 2, y: n.y - r - gap - h, w, h }, anchor: 'middle' },
      { box: { x: n.x - w / 2, y: n.y + r + gap, w, h }, anchor: 'middle' },
      { box: { x: n.x + r * 0.6, y: n.y - r - gap - h + 4, w, h }, anchor: 'start' },
      { box: { x: n.x - r * 0.6 - w, y: n.y - r - gap - h + 4, w, h }, anchor: 'end' },
      { box: { x: n.x + r * 0.6, y: n.y + r + gap - 4, w, h }, anchor: 'start' },
      { box: { x: n.x - r * 0.6 - w, y: n.y + r + gap - 4, w, h }, anchor: 'end' },
    ];
    let best = cands[0];
    let bestScore = Infinity;
    cands.forEach((c, idx) => {
      let score = idx * 6;
      const own = { x: n.x - r, y: n.y - r, w: r * 2, h: r * 2 };
      const outW = c.box.w * c.box.h - overlap(c.box, { x: 4, y: 4, w: W - 8, h: H - 8 });
      score += outW * 8;
      for (const p of placed) score += overlap(c.box, p) * 3;
      for (const o of obstacles) {
        const ov = overlap(c.box, o.box);
        if (!ov) continue;
        // the node's own dot is not an obstacle for its own label
        if (overlap(own, o.box) > own.w * own.h * 0.8 && o.weight === 4) continue;
        score += ov * o.weight;
      }
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    });
    placed.push(best.box);
    labels.push({ lines, fs, italic: false, box: best.box, anchor: best.anchor, sub });
    n.name = n.name; // (kept for clarity — label text uses `lines`)
  }

  // ── Country names (only where there is room) ──
  const countryLabels: string[] = [];
  const countries: { text: string; lon: number; lat: number }[] = [
    { text: 'CHINA', lon: 84.9, lat: 29.35 },
    { text: 'NEPAL', lon: 84.0, lat: 27.55 },
    { text: 'INDIA', lon: 84.2, lat: 26.3 },
    { text: 'BHUTAN', lon: 90.3, lat: 27.15 },
  ];
  for (const c of countries) {
    const p = proj(c.lon, c.lat);
    const w = c.text.length * 15 + 10;
    const box: Box = { x: p.x - w / 2, y: p.y - 12, w, h: 24 };
    if (box.x < 20 || box.x + box.w > W - 20 || box.y < 20 || box.y + box.h > H - 20) continue;
    if (placed.some((b) => overlap(box, b)) || obstacles.some((o) => o.weight >= 3 && overlap(box, o.box))) continue;
    placed.push(box);
    countryLabels.push(
      `<text x="${f(p.x)}" y="${f(p.y + 5)}" text-anchor="middle" font-family="${FONT}" font-size="15" letter-spacing="3" fill="#8b8b8b">${c.text}</text>`,
    );
  }

  // ── Compose ──
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ROUTE_MAP_FRAME_W}" height="${ROUTE_MAP_FRAME_H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="#ffffff"/>`,
  );
  const border = (poly: [number, number][]) => smoothClosed(poly.map(([lon, lat]) => proj(lon, lat)));
  out.push(
    `<g fill="none" stroke="${GREY}" stroke-width="2" stroke-linejoin="round"><path d="${border(NEPAL)}"/><path d="${border(BHUTAN)}"/></g>`,
    ...countryLabels,
  );

  // locator inset
  const rb = { lon0: 79.5, lon1: 92.8, lat0: 25.6, lat1: 31.0 };
  const ik = Math.cos((28.3 * Math.PI) / 180);
  const isc = Math.min((INS - 16) / ((rb.lon1 - rb.lon0) * ik), (INS - 16) / (rb.lat1 - rb.lat0));
  const ix = (lon: number) => inset.x + 8 + (lon - rb.lon0) * ik * isc;
  const iy = (lat: number) => inset.y + 8 + (rb.lat1 - lat) * isc;
  const insPath = (poly: [number, number][]) => smoothClosed(poly.map(([lon, lat]) => ({ x: ix(lon), y: iy(lat) })));
  const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cLon = (Math.min(...lons) + Math.max(...lons)) / 2;
  out.push(
    `<rect x="${f(inset.x)}" y="${f(inset.y)}" width="${INS}" height="${INS}" rx="8" fill="#f7f7f7" stroke="#bdbdbd" stroke-width="2"/>`,
    `<g fill="#ffffff" stroke="${GREY}" stroke-width="1.8" stroke-linejoin="round"><path d="${insPath(NEPAL)}"/><path d="${insPath(BHUTAN)}"/></g>`,
    `<circle cx="${f(ix(cLon))}" cy="${f(iy(cLat))}" r="9" fill="none" stroke="${RED}" stroke-width="3.5"/>`,
  );

  // legs: roads/flights first, treks on top
  const legPath = (l: Leg) => {
    const c = ctrl(l);
    return `M${f(l.a.x)} ${f(l.a.y)} Q${f(c.x)} ${f(c.y)} ${f(l.b.x)} ${f(l.b.y)}`;
  };
  for (const l of legs.filter((x) => x.mode === 'road')) {
    out.push(`<path d="${legPath(l)}" fill="none" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>`);
    if (l.paired) {
      const m = at(l, 0.62);
      const px = -m.ty;
      const py = m.tx;
      out.push(
        `<path d="M${f(m.x - m.tx * 7 + px * 7)} ${f(m.y - m.ty * 7 + py * 7)} L${f(m.x + m.tx * 3)} ${f(m.y + m.ty * 3)} L${f(m.x - m.tx * 7 - px * 7)} ${f(m.y - m.ty * 7 - py * 7)}" fill="none" stroke="${RED}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }
  for (const l of legs.filter((x) => x.mode === 'flight')) {
    out.push(`<path d="${legPath(l)}" fill="none" stroke="${RED}" stroke-width="3.5" stroke-dasharray="14 10" stroke-linecap="round"/>`);
  }
  for (const l of legs.filter((x) => x.mode === 'trek')) {
    out.push(`<path d="${legPath(l)}" fill="none" stroke="${RED}" stroke-width="4.5" stroke-dasharray="0.1 10" stroke-linecap="round"/>`);
  }
  out.push(...icons);

  // stops
  for (const n of list) {
    if (n.key === startKey) {
      out.push(
        `<circle cx="${f(n.x)}" cy="${f(n.y)}" r="21" fill="#fff" stroke="${RED}" stroke-width="6"/>`,
        `<circle cx="${f(n.x)}" cy="${f(n.y)}" r="14" fill="${PURPLE}"/>`,
      );
    } else {
      out.push(`<circle cx="${f(n.x)}" cy="${f(n.y)}" r="10" fill="${INK}"/>`);
    }
  }

  // labels
  for (const lb of labels) {
    const x = lb.anchor === 'start' ? lb.box.x : lb.anchor === 'end' ? lb.box.x + lb.box.w : lb.box.x + lb.box.w / 2;
    lb.lines.forEach((line, i) => {
      out.push(
        `<text x="${f(x)}" y="${f(lb.box.y + lb.fs * (0.9 + i * 1.12))}" text-anchor="${lb.anchor}" font-family="${FONT}" font-size="${lb.fs}" font-weight="${lb.italic ? 400 : 600}" font-style="${lb.italic ? 'italic' : 'normal'}" fill="${INK}">${esc(line)}</text>`,
      );
    });
    if (lb.sub) {
      out.push(
        `<text x="${f(x)}" y="${f(lb.box.y + lb.lines.length * lb.fs * 1.12 + 11)}" text-anchor="${lb.anchor}" font-family="${FONT}" font-size="13" font-weight="600" letter-spacing="1.4" fill="${RED}">${lb.sub}</text>`,
      );
    }
  }
  out.push('</svg>');
  return out.join('');
}

/** `<img>` src for the generated map (base64 SVG data URI — same kind of src the editor's upload placeholder uses). */
export function routeMapDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}