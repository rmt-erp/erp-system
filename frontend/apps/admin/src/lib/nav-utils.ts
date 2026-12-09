// lib/nav-utils.ts
// Helpers for a navbar that mixes plain links and dropdown groups.
import type { NavLink } from "@/app/types/types";

const matches = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(href + "/");

/** Every clickable item: plain top-level links plus the children of groups. */
export function flattenNav(links: NavLink[]): NavLink[] {
  return links.flatMap((nav) => (nav.children?.length ? nav.children : [nav]));
}

function itemScore(item: NavLink, pathname: string): number {
  const hrefs = [item.href, ...(item.subLinks?.map((s) => s.href) ?? [])];
  return hrefs.reduce(
    (best, h) => (matches(pathname, h) ? Math.max(best, h.length) : best),
    -1,
  );
}

/** The leaf item (plain link or group child) that best matches the path. */
export function getActiveItem(
  links: NavLink[],
  pathname: string,
): NavLink | null {
  let best: NavLink | null = null;
  let bestScore = -1;
  for (const item of flattenNav(links)) {
    const score = itemScore(item, pathname);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

/** Id of the top-level navbar entry to highlight (a group if a child is active). */
export function getActiveTopId(
  links: NavLink[],
  pathname: string,
): string | null {
  const active = getActiveItem(links, pathname);
  if (!active) return null;
  const top = links.find(
    (nav) => nav.id === active.id || nav.children?.some((c) => c.id === active.id),
  );
  return top?.id ?? null;
}