// ─────────────────────────────────────────────────────────────────────────────
// HotelSeasons
//
// Shared helper used when a hotel's `hotelInventory[].seasons[]` is built from
// the vendor's rate card. It is used by BOTH:
//   • itinerary/plan/[id]/components/DayAccordion.tsx  → handleItemSelected("hotel")
//   • itinerary/components/PriceVerify.ts              → buildHotelInventoryFromVendor
// (DayAccordion is the single component behind the itinerary plan page,
// create-booking and edit-booking, so every "add hotel" entry point is covered.)
//
// WHY THIS EXISTS
// Everything downstream identifies the active season by its NAME:
//   • RoomAssignmentEditor  → find(s => s.name === selectedSeasonName), chip keys
//   • buildHotelPricing     → find(s => s.name === sel._selectedSeasonName)
//   • backend resolve-pricing.util.ts → same lookup
// The vendor form names every new season "Default Season", so a hotel with two
// seasons whose names were never edited ended up with two seasons sharing one
// name. The name lookup always resolved to the FIRST one, so the second
// season's price was neither visible nor selectable.
//
// This helper keeps names untouched whenever they are already unique (so all
// existing, correctly-saved selections keep resolving exactly as before) and
// only renames the 2nd, 3rd … season that collides, e.g.
//   "Default Season", "Default Season (2)".
// It also drops seasons that are exact duplicates (same name, dates AND prices),
// which can appear when several rate rows are merged for one room.
// ─────────────────────────────────────────────────────────────────────────────

interface SeasonLike {
  name?: string;
  dateFrom?: string;
  dateTo?: string;
  roomTypes?: Array<{
    roomTypeName?: string;
    capacity?: number;
    nettPayable?: Record<string, number>;
    fit?: Record<string, number>;
    git?: Record<string, number>;
  }>;
}

const nameKey = (n: unknown) => String(n ?? "").trim().toLowerCase();

function seasonSignature(s: SeasonLike): string {
  return JSON.stringify([
    nameKey(s.name),
    s.dateFrom ?? "",
    s.dateTo ?? "",
    (s.roomTypes ?? []).map((rt) => [
      rt.roomTypeName ?? "",
      rt.capacity ?? 0,
      rt.nettPayable ?? {},
      rt.fit ?? {},
      rt.git ?? {},
    ]),
  ]);
}

/**
 * Returns the seasons with (1) exact duplicates removed and (2) colliding
 * names made unique. Order is preserved. When nothing needs changing the
 * original array is returned untouched.
 */
export function uniqueSeasons<T extends SeasonLike>(seasons: T[]): T[] {
  if (!Array.isArray(seasons) || seasons.length < 2) return seasons;

  // 1) drop exact duplicates
  const seenSig = new Set<string>();
  const deduped: T[] = [];
  for (const s of seasons) {
    const sig = seasonSignature(s);
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);
    deduped.push(s);
  }

  // 2) make colliding names unique (first occurrence keeps its name)
  const used = new Set<string>(deduped.map((s) => nameKey(s.name)));
  const claimed = new Set<string>();
  let changed = deduped.length !== seasons.length;

  const result = deduped.map((s) => {
    const k = nameKey(s.name);
    if (!claimed.has(k)) {
      claimed.add(k);
      return s;
    }
    const base = String(s.name ?? "").trim() || "Season";
    let n = 2;
    while (used.has(nameKey(`${base} (${n})`))) n++;
    const newName = `${base} (${n})`;
    used.add(nameKey(newName));
    claimed.add(nameKey(newName));
    changed = true;
    return { ...s, name: newName };
  });

  return changed ? result : seasons;
}