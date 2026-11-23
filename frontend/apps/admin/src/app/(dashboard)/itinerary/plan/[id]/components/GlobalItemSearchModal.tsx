"use client";

// ─────────────────────────────────────────────────────────────────────────────
// GlobalItemSearchModal
//
// Opened from the search icon in TypePickerModal ("Add item to day").
// One search box that looks across EVERY item type at once — hotels, transport,
// airlines, guides, permits, activities and activity suppliers — instead of
// making the user pick a type first. Matches vendor / service names and codes,
// and (for hotels + activity suppliers) package names.
//
// Typing is debounced; stale responses are ignored. Picking a result hands
// back `(option, type)` so the caller can run the exact same add-item logic
// it already uses for ItemSearchModal.
//
// Self-contained on purpose: it only READS from planHelpers / types and does
// not change any existing helper.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from "react";
import { X, ArrowLeft, Search, Loader2, ChevronRight } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import {
  AddItemType,
  SelectOption,
  InventoryRoomType,
  TYPE_META,
} from "./types";
import {
  fetchHotels,
  fetchServicesByCategory,
  fetchGuideServices,
  fetchActivityGroups,
  fetchAirlinePartnerGroups,
  fetchActivitySupplierVendors,
  fetchPartnerInboundVendors,
  extractVendorPackages,
  filterHotels,
  unwrapList,
  resolveVendorCategoryId,
} from "./planHelpers";

// ── Tunables ────────────────────────────────────────────────────────────────
const DEBOUNCE_MS = 350;
const MIN_QUERY_LENGTH = 2;
/** Max rows requested per type per search. */
const PER_TYPE = 8;
/** Package index: how long a built index is reused (ms). */
const PKG_INDEX_TTL_MS = 10 * 60 * 1000;
/** Package index: safety caps so a huge vendor table can't flood the API. */
const PKG_INDEX_MAX_PAGES = 5; // × 100 vendors per category
const PKG_INDEX_MAX_VENDORS = 300; // detail fetches per category
const PKG_INDEX_CONCURRENCY = 6;

// Order the result sections are shown in.
const TYPE_ORDER: AddItemType[] = [
  "hotel",
  "activitySupplier",
  "partnerInbound",
  "activity",
  "transport",
  "airline",
  "guide",
  "permit",
];

export interface GlobalSearchContext {
  gitFitType: "GIT" | "FIT";
  hasAgent: boolean;
  groupSize: number;
  inventoryRoomTypes: InventoryRoomType[];
  selectedAgentIds?: string[];
}

interface ResultGroup {
  type: AddItemType;
  items: SelectOption[];
  more: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Package index
//
// The vendor LIST endpoint does not return packages (only /vendors/:id does),
// so package names can't be matched from list data. We build a small index
// once (hotel + activity-supplier vendors → package names), cache it at module
// level, and match against it client-side.
// ─────────────────────────────────────────────────────────────────────────────

interface PackageIndexEntry {
  id: string;
  name: string;
  code?: string | null;
  city?: string | null;
  type: "hotel" | "activitySupplier";
  packageNames: string[];
  activityNames: string[];
  raw: any;
}

let _pkgIndexCache: { at: number; entries: PackageIndexEntry[] } | null = null;
let _pkgIndexPromise: Promise<PackageIndexEntry[]> | null = null;

function getCachedPackageIndex(): PackageIndexEntry[] {
  if (_pkgIndexCache && Date.now() - _pkgIndexCache.at < PKG_INDEX_TTL_MS) {
    return _pkgIndexCache.entries;
  }
  return [];
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (true) {
        const idx = next++;
        if (idx >= items.length) return;
        results[idx] = await fn(items[idx]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

async function listVendorsInCategory(categoryId: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= PKG_INDEX_MAX_PAGES; page++) {
    const res = await apiClient.get<any>("/vendors", {
      params: { page, limit: 100, categoryId },
    });
    const batch = unwrapList<any>(res.data);
    out.push(...batch);
    const total: number = res.data?.total ?? batch.length;
    if (batch.length === 0 || out.length >= total) break;
  }
  return out.slice(0, PKG_INDEX_MAX_VENDORS);
}

async function buildIndexForCategory(
  keyword: string,
  type: "hotel" | "activitySupplier",
): Promise<PackageIndexEntry[]> {
  const categoryId = await resolveVendorCategoryId(keyword);
  if (!categoryId) return [];
  const vendors = await listVendorsInCategory(categoryId);

  const entries = await mapPool(vendors, PKG_INDEX_CONCURRENCY, async (v) => {
    try {
      // Use the list row if it happens to already carry packages; otherwise
      // fetch the detail record (the only place packages are guaranteed).
      let full = v;
      if (extractVendorPackages(v).length === 0) {
        const res = await apiClient.get<any>(`/vendors/${v.id}`);
        full = res.data ?? v;
      }
      const packageNames = extractVendorPackages(full)
        .map((p) => String(p.name ?? "").trim())
        .filter(Boolean);
      const activityNames: string[] = Array.isArray(full?.activityVendorRates)
        ? full.activityVendorRates
            .map((r: any) => String(r?.name ?? "").trim())
            .filter(Boolean)
        : [];
      if (packageNames.length === 0 && activityNames.length === 0) return null;
      const entry: PackageIndexEntry = {
        id: String(full.id ?? v.id),
        name: full.name ?? v.name,
        code: full.code ?? v.code ?? null,
        city: full.city ?? v.city ?? null,
        type,
        packageNames,
        activityNames,
        raw: full,
      };
      return entry;
    } catch {
      return null;
    }
  });

  return entries.filter((e): e is PackageIndexEntry => e !== null);
}

function ensurePackageIndex(): Promise<PackageIndexEntry[]> {
  if (_pkgIndexCache && Date.now() - _pkgIndexCache.at < PKG_INDEX_TTL_MS) {
    return Promise.resolve(_pkgIndexCache.entries);
  }
  if (_pkgIndexPromise) return _pkgIndexPromise;
  _pkgIndexPromise = (async () => {
    try {
      const [hotels, suppliers] = await Promise.all([
        buildIndexForCategory("hotel", "hotel").catch(() => []),
        buildIndexForCategory("activity supplier", "activitySupplier").catch(
          () => [],
        ),
      ]);
      const entries = [...hotels, ...suppliers];
      _pkgIndexCache = { at: Date.now(), entries };
      return entries;
    } finally {
      // Always allow a retry later (a failed build is never cached).
      _pkgIndexPromise = null;
    }
  })();
  return _pkgIndexPromise;
}

// ─────────────────────────────────────────────────────────────────────────────
// Airline partner groups (cached briefly — they rarely change)
// ─────────────────────────────────────────────────────────────────────────────

let _airlineGroupsCache: {
  at: number;
  groups: Awaited<ReturnType<typeof fetchAirlinePartnerGroups>>;
} | null = null;

async function getAirlineGroups() {
  if (_airlineGroupsCache && Date.now() - _airlineGroupsCache.at < 5 * 60 * 1000) {
    return _airlineGroupsCache.groups;
  }
  const groups = await fetchAirlinePartnerGroups();
  _airlineGroupsCache = { at: Date.now(), groups };
  return groups;
}

// ─────────────────────────────────────────────────────────────────────────────
// Search
// ─────────────────────────────────────────────────────────────────────────────

const includesCI = (haystack: unknown, needle: string) =>
  String(haystack ?? "").toLowerCase().includes(needle);

/** Activity-supplier vendors by name/code, paginated by the backend. */
async function searchActivitySuppliers(
  q: string,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveVendorCategoryId("activity supplier");
  if (!categoryId) {
    // Category couldn't be resolved — reuse the existing (slower) helper that
    // identifies suppliers by the data they carry.
    return fetchActivitySupplierVendors(q, 1, PER_TYPE);
  }
  const res = await apiClient.get<any>("/vendors", {
    params: { page: 1, limit: PER_TYPE, categoryId, search: q },
  });
  const all = unwrapList<any>(res.data);
  const total: number = res.data?.total ?? all.length;
  return {
    items: all.map((v: any) => ({
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: (v.activityVendorRates ?? [])[0]?.name ?? undefined,
      raw: v,
    })),
    total,
  };
}

async function searchAirlines(q: string): Promise<ResultGroup> {
  const groups = await getAirlineGroups();
  const settled = await Promise.allSettled(
    groups.map(async (g) => {
      const r =
        g.airlineType === "international" || g.airlineType === "charter"
          ? await fetchServicesByCategory("airline", q, 1, PER_TYPE, undefined, g.airlineType)
          : await fetchServicesByCategory("airline", q, 1, PER_TYPE, g.id);
      return {
        total: r.total,
        items: r.items.map<SelectOption>((o) => ({
          ...o,
          subtitle: o.subtitle ?? g.name,
          // Same flag ItemSearchModal sets after choosing a partner group;
          // handleItemSelected reads it to price the airline correctly.
          raw: { ...o.raw, _selectedAirlineType: g.airlineType },
        })),
      };
    }),
  );
  const seen = new Set<string>();
  const items: SelectOption[] = [];
  let more = false;
  for (const s of settled) {
    if (s.status !== "fulfilled") continue;
    if (s.value.total > s.value.items.length) more = true;
    for (const o of s.value.items) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      items.push(o);
    }
  }
  return { type: "airline", items: items.slice(0, PER_TYPE), more: more || items.length > PER_TYPE };
}

async function searchActivities(q: string): Promise<ResultGroup> {
  const { groups } = await fetchActivityGroups(q);
  const seen = new Set<string>();
  const items: SelectOption[] = [];
  for (const g of groups) {
    for (const s of g.services) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      items.push({
        ...s,
        subtitle: s.subtitle ? `${g.group} · ${s.subtitle}` : g.group,
      });
    }
  }
  return { type: "activity", items: items.slice(0, PER_TYPE), more: items.length > PER_TYPE };
}

/** Adds package / activity-name matches from the index into a vendor result list. */
function mergeIndexMatches(
  base: SelectOption[],
  entries: PackageIndexEntry[],
  type: "hotel" | "activitySupplier",
  q: string,
  ctx: GlobalSearchContext,
): SelectOption[] {
  const byId = new Map<string, SelectOption>(base.map((o) => [o.id, o]));
  const order = base.map((o) => o.id);

  for (const e of entries) {
    if (e.type !== type) continue;
    const pkgHits = e.packageNames.filter((n) => includesCI(n, q));
    const actHits = type === "activitySupplier" ? e.activityNames.filter((n) => includesCI(n, q)) : [];
    if (pkgHits.length === 0 && actHits.length === 0) continue;

    // Hotels: respect the same GIT/FIT + group-size rules as the normal picker.
    if (type === "hotel") {
      try {
        const ok = filterHotels(
          [e.raw],
          ctx.gitFitType,
          ctx.hasAgent,
          ctx.groupSize,
          ctx.inventoryRoomTypes,
          ctx.selectedAgentIds,
        );
        if (ok.length === 0) continue;
      } catch {
        /* if the rule check itself fails, keep the match */
      }
    }

    const hitText = [
      pkgHits.length ? `Package: ${pkgHits.slice(0, 2).join(", ")}${pkgHits.length > 2 ? ` +${pkgHits.length - 2}` : ""}` : "",
      actHits.length ? `Activity: ${actHits.slice(0, 2).join(", ")}${actHits.length > 2 ? ` +${actHits.length - 2}` : ""}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const subtitle = [e.city, hitText].filter(Boolean).join(" · ");

    const existing = byId.get(e.id);
    if (existing) {
      byId.set(e.id, { ...existing, subtitle });
    } else {
      byId.set(e.id, {
        id: e.id,
        label: e.name,
        badge: e.code ?? undefined,
        subtitle,
        raw: e.raw,
      });
      order.push(e.id);
    }
  }
  return order.map((id) => byId.get(id)!).filter(Boolean);
}

async function searchEverything(
  q: string,
  ctx: GlobalSearchContext,
  index: PackageIndexEntry[],
): Promise<ResultGroup[]> {
  const ql = q.toLowerCase();

  const jobs: Promise<ResultGroup>[] = [
    // Hotels
    (async () => {
      const r = await fetchHotels(
        q,
        ctx.gitFitType,
        ctx.hasAgent,
        ctx.groupSize,
        ctx.inventoryRoomTypes,
        ctx.selectedAgentIds,
        1,
        PER_TYPE,
      );
      return { type: "hotel" as const, items: r.items, more: r.total > r.items.length };
    })(),
    // Activity suppliers
    (async () => {
      const r = await searchActivitySuppliers(q);
      return { type: "activitySupplier" as const, items: r.items, more: r.total > r.items.length };
    })(),
    // Partner Inbound vendors (by name / code)
    (async () => {
      const r = await fetchPartnerInboundVendors(q, 1, PER_TYPE);
      return { type: "partnerInbound" as const, items: r.items, more: r.total > r.items.length };
    })(),
    // Activities (services grouped by inventory activity)
    searchActivities(q),
    // Transport
    (async () => {
      const r = await fetchServicesByCategory("transport", q, 1, PER_TYPE);
      return { type: "transport" as const, items: r.items, more: r.total > r.items.length };
    })(),
    // Airlines
    searchAirlines(q),
    // Guides
    (async () => {
      const r = await fetchGuideServices(q, 1, PER_TYPE);
      return { type: "guide" as const, items: r.items, more: r.total > r.items.length };
    })(),
    // Permits
    (async () => {
      const r = await fetchServicesByCategory("permit", q, 1, PER_TYPE);
      return { type: "permit" as const, items: r.items, more: r.total > r.items.length };
    })(),
  ];

  const settled = await Promise.allSettled(jobs);
  const byType = new Map<AddItemType, ResultGroup>();
  for (const s of settled) {
    if (s.status === "fulfilled") byType.set(s.value.type, s.value);
  }

  // Fold package-name matches into the hotel / activity-supplier sections
  // (works even if the name search for that type failed or found nothing).
  for (const type of ["hotel", "activitySupplier"] as const) {
    const existing = byType.get(type) ?? { type, items: [], more: false };
    const merged = mergeIndexMatches(existing.items, index, type, ql, ctx);
    byType.set(type, { ...existing, items: merged });
  }

  return TYPE_ORDER.map((t) => byType.get(t))
    .filter((g): g is ResultGroup => !!g && g.items.length > 0);
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal
// ─────────────────────────────────────────────────────────────────────────────

export function GlobalItemSearchModal({
  onSelect,
  onBack,
  onClose,
  gitFitType,
  hasAgent,
  groupSize,
  inventoryRoomTypes,
  selectedAgentIds,
}: GlobalSearchContext & {
  onSelect: (opt: SelectOption, type: AddItemType) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<ResultGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [indexVersion, setIndexVersion] = useState(0);

  // Latest props, read inside async work without re-triggering the search
  // effect (inventoryRoomTypes / selectedAgentIds are arrays whose identity
  // can change on every parent render).
  const ctxRef = useRef<GlobalSearchContext>({
    gitFitType,
    hasAgent,
    groupSize,
    inventoryRoomTypes,
    selectedAgentIds,
  });
  ctxRef.current = { gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds };

  const reqIdRef = useRef(0);

  // Warm the package index as soon as the modal opens.
  useEffect(() => {
    let cancelled = false;
    if (getCachedPackageIndex().length === 0) setIndexing(true);
    ensurePackageIndex()
      .then(() => {
        if (cancelled) return;
        setIndexing(false);
        setIndexVersion((v) => v + 1); // re-run the current query with package data
      })
      .catch(() => {
        if (!cancelled) setIndexing(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced search.
  useEffect(() => {
    const q = query.trim();
    const myReq = ++reqIdRef.current; // invalidates any in-flight request

    if (q.length < MIN_QUERY_LENGTH) {
      setGroups([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await searchEverything(q, ctxRef.current, getCachedPackageIndex());
        if (reqIdRef.current !== myReq) return;
        setGroups(found);
        setSearched(true);
      } catch {
        if (reqIdRef.current !== myReq) return;
        setGroups([]);
        setSearched(true);
      } finally {
        if (reqIdRef.current === myReq) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, indexVersion]);

  // Ignore anything still in flight after unmount.
  useEffect(() => {
    return () => {
      reqIdRef.current++;
    };
  }, []);

  // Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const trimmed = query.trim();
  const tooShort = trimmed.length < MIN_QUERY_LENGTH;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(15,23,42,0.45)",
        backdropFilter: "blur(4px)",
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 20,
          width: 520,
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 80px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "16px 18px",
            borderBottom: "1px solid #F1F5F9",
          }}
        >
          <button
            onClick={onBack}
            title="Back"
            style={{
              border: "none",
              background: "rgba(0,0,0,0.06)",
              cursor: "pointer",
              color: "#334155",
              borderRadius: 8,
              width: 30,
              height: 30,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ArrowLeft size={15} />
          </button>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", flex: 1 }}>
            Search all items
          </span>
          <button
            onClick={onClose}
            title="Close"
            style={{
              border: "none",
              background: "none",
              cursor: "pointer",
              color: "#94A3B8",
              display: "flex",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Search box */}
        <div style={{ padding: "12px 18px", borderBottom: "1px solid #F8FAFC" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "#F8FAFC",
              borderRadius: 10,
              padding: "8px 12px",
              border: "1px solid #F1F5F9",
            }}
          >
            <Search size={14} color="#94A3B8" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vendors, services or package names…"
              style={{
                flex: 1,
                border: "none",
                background: "none",
                fontSize: 13,
                color: "#0F172A",
                outline: "none",
              }}
            />
            {loading && (
              <Loader2
                size={14}
                color="#94A3B8"
                style={{ animation: "spin 1s linear infinite" }}
              />
            )}
          </div>
          {indexing && (
            <div style={{ marginTop: 6, fontSize: 11, color: "#94A3B8" }}>
              Loading package names for search…
            </div>
          )}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          {tooShort && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              Type at least {MIN_QUERY_LENGTH} characters to search hotels, transport,
              airlines, guides, permits, activities and suppliers.
            </div>
          )}

          {!tooShort && searched && !loading && groups.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              No results for “{trimmed}”
            </div>
          )}

          {!tooShort &&
            groups.map((g) => {
              const meta = TYPE_META[g.type];
              return (
                <div key={g.type}>
                  <div
                    style={{
                      position: "sticky",
                      top: 0,
                      zIndex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "7px 18px",
                      background: meta.bg,
                      color: meta.text,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.3,
                      textTransform: "uppercase",
                    }}
                  >
                    <span>{meta.label}</span>
                    <span style={{ opacity: 0.7 }}>
                      {g.items.length}
                      {g.more ? "+" : ""}
                    </span>
                  </div>
                  {g.items.map((opt) => (
                    <button
                      key={`${g.type}:${opt.id}`}
                      onClick={() => onSelect(opt, g.type)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 12,
                        padding: "12px 18px",
                        border: "none",
                        background: "none",
                        cursor: "pointer",
                        borderBottom: "1px solid #F8FAFC",
                        textAlign: "left",
                        transition: "background 0.1s",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#F8FAFC")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>
                          {opt.label}
                        </div>
                        {opt.subtitle && (
                          <div
                            style={{
                              fontSize: 11,
                              color: "#94A3B8",
                              marginTop: 2,
                              wordBreak: "break-word",
                            }}
                          >
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                      {opt.badge && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: meta.bg,
                            color: meta.text,
                            flexShrink: 0,
                          }}
                        >
                          {opt.badge}
                        </span>
                      )}
                      <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
                    </button>
                  ))}
                  {g.more && (
                    <div
                      style={{
                        padding: "8px 18px",
                        fontSize: 11,
                        color: "#CBD5E1",
                        textAlign: "center",
                        borderBottom: "1px solid #F8FAFC",
                      }}
                    >
                      More {meta.label.toLowerCase()} matches — refine your search or use “{meta.label}” directly
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}