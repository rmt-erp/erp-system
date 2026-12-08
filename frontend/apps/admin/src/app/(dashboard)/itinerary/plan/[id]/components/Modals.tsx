"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  X,
  ArrowLeft,
  Search,
  Loader2,
  ChevronRight,
  ChevronDown,
  Check,
} from "lucide-react";
import {
  AddItemType,
  SelectOption,
  InventoryRoomType,
  AirlinePartnerGroup,
  ActivitySupplierRateWithPrice,
  TYPE_META,
  PAGE_SIZE,
  ACTIVITY_VISIBLE_STEP,
} from "./types";
import {
  fetchHotels,
  fetchServicesByCategory,
  fetchGuideServices,
  fetchActivityGroups,
  fetchActivitySupplierVendors,
  fetchPartnerInboundVendors,
  fetchAirlinePartnerGroups,
} from "./planHelpers";

// ─────────────────────────────────────────────────────────────────────────────
// TypePickerModal
// ─────────────────────────────────────────────────────────────────────────────

export function TypePickerModal({
  onSelect,
  onClose,
  onSearch,
}: {
  onSelect: (t: AddItemType) => void;
  onClose: () => void;
  /** When provided, shows a search icon that opens the global item search. */
  onSearch?: () => void;
}) {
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
          width: 420,
          boxShadow: "0 24px 80px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "18px 20px 14px",
            borderBottom: "1px solid #F1F5F9",
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 700, color: "#0F172A", flex: 1 }}>
            Add item to day
          </span>
          {onSearch && (
            <button
              onClick={onSearch}
              title="Search all items"
              aria-label="Search all items"
              style={{
                border: "none",
                background: "none",
                cursor: "pointer",
                color: "#94A3B8",
                display: "flex",
                marginRight: 12,
              }}
            >
              <Search size={18} />
            </button>
          )}
          <button
            onClick={onClose}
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
        <div
          style={{
            padding: "16px 20px 20px",
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 10,
          }}
        >
          {(
            Object.entries(TYPE_META) as [
              AddItemType,
              (typeof TYPE_META)[AddItemType],
            ][]
          ).map(([type, meta]) => (
            <button
              key={type}
              onClick={() => onSelect(type)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
                padding: "16px 12px",
                borderRadius: 14,
                border: "1.5px solid #F1F5F9",
                background: "#FAFAFA",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = meta.bg;
                e.currentTarget.style.borderColor = meta.accent;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#FAFAFA";
                e.currentTarget.style.borderColor = "#F1F5F9";
              }}
            >
              <span
                style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}
              >
                {meta.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ActivitySupplierRateModal
//
// Shown after an Activity Supplier vendor with MORE THAN ONE configured
// activity (vendor.activityVendorRates[]) is picked from ItemSearchModal.
// Lets the user select one or multiple activities; the caller then pulls
// each selected activity's own price (agent price if the itinerary's agent
// matches, else the selling price — resolved by buildActivitySupplierRatePricing).
// ─────────────────────────────────────────────────────────────────────────────

export function ActivitySupplierRateModal({
  vendorName,
  rates,
  onConfirm,
  onClose,
}: {
  vendorName: string;
  rates: ActivitySupplierRateWithPrice[];
  onConfirm: (selected: ActivitySupplierRateWithPrice[]) => void;
  onClose: () => void;
}) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const toggle = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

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
          width: 460,
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 80px rgba(0,0,0,0.18)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "18px 20px 14px",
            borderBottom: "1px solid #F1F5F9",
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
              Select activities
            </div>
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
              {vendorName}
            </div>
          </div>
          <button
            onClick={onClose}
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

        <div
          style={{
            padding: "12px 16px",
            overflowY: "auto",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          {rates.length === 0 && (
            <div style={{ fontSize: 12, color: "#94A3B8", padding: "16px 4px", textAlign: "center" }}>
              No activities configured for this vendor.
            </div>
          )}
          {rates.map((r) => {
            const sel = selectedKeys.has(r.key);
            const price = r.resolvedPrice;
            return (
              <div
                key={r.key}
                onClick={() => toggle(r.key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: sel ? "1.5px solid #06B6D4" : "1px solid #E2E8F0",
                  background: sel ? "#ECFEFF" : "#fff",
                  cursor: "pointer",
                }}
              >
                {/* Checkbox */}
                <div
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: 4,
                    flexShrink: 0,
                    border: sel ? "none" : "2px solid #CBD5E1",
                    background: sel ? "#06B6D4" : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {sel && <Check size={10} color="#fff" />}
                </div>

                {/* Name + validity */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#0F172A",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {r.name}
                  </div>
                  {(r.validFrom || r.validTo) && (
                    <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 1 }}>
                      {(r.validFrom ?? "").slice(0, 10)}
                      {r.validFrom && r.validTo ? " → " : ""}
                      {(r.validTo ?? "").slice(0, 10)}
                    </div>
                  )}
                </div>

                {/* Price — the ACTUAL resolved USD price (agent price if
                    matched, else selling price) so this matches exactly
                    what gets added to the day. */}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: sel ? "#0E7490" : "#0F172A" }}>
                    {price > 0 ? `$${price}` : "—"}
                  </span>
                  {r.isAgentPrice && (
                    <span style={{ fontSize: 9, color: "#16A34A", fontWeight: 600 }}>
                      agent price
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: "12px 16px",
            borderTop: "1px solid #F1F5F9",
            display: "flex",
            gap: 8,
            justifyContent: "flex-end",
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "1.5px solid #E2E8F0",
              background: "#fff",
              color: "#475569",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            disabled={selectedKeys.size === 0}
            onClick={() => onConfirm(rates.filter((r) => selectedKeys.has(r.key)))}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: selectedKeys.size === 0 ? "#CBD5E1" : "#06B6D4",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              cursor: selectedKeys.size === 0 ? "not-allowed" : "pointer",
            }}
          >
            Add{selectedKeys.size > 0 ? ` (${selectedKeys.size})` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ItemSearchModal
// ─────────────────────────────────────────────────────────────────────────────

export function ItemSearchModal({
  type,
  onSelect,
  onBack,
  onClose,
  gitFitType,
  hasAgent,
  groupSize,
  inventoryRoomTypes,
  selectedAgentIds,
}: {
  type: AddItemType;
  onSelect: (opt: SelectOption) => void;
  onBack: () => void;
  onClose: () => void;
  gitFitType: "GIT" | "FIT";
  hasAgent: boolean;
  groupSize: number;
  inventoryRoomTypes: InventoryRoomType[];
  selectedAgentIds?: string[];
}) {
  const meta = TYPE_META[type];
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SelectOption[]>([]);
  const [activityGroups, setActivityGroups] = useState<
    { group: string; services: SelectOption[] }[]
  >([]);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [airlineGroups, setAirlineGroups] = useState<AirlinePartnerGroup[]>([]);
  const [selectedAirlineGroup, setSelectedAirlineGroup] = useState<AirlinePartnerGroup | null>(null);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [visibleGroupCount, setVisibleGroupCount] = useState(ACTIVITY_VISIBLE_STEP);
  const [visibleServiceCount, setVisibleServiceCount] = useState(ACTIVITY_VISIBLE_STEP);
  // Airline, group list + typed text: matching airlines from EVERY group, each tagged with its group.
  const [airlineSearchResults, setAirlineSearchResults] = useState<
    { opt: SelectOption; group: AirlinePartnerGroup }[]
  >([]);
  const [airlineSearchMore, setAirlineSearchMore] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Only the newest request may write results: a slower, older response (e.g. the unfiltered
  // list fetched when a group opens) must never overwrite the filtered one.
  const requestSeqRef = useRef(0);
  // Airline partner groups rarely change — fetched once per modal, not on every keystroke.
  const airlineGroupsCacheRef = useRef<AirlinePartnerGroup[] | null>(null);

  const loadFresh = useCallback(
    async (q: string) => {
      const seq = ++requestSeqRef.current;
      const isStale = () => seq !== requestSeqRef.current;
      setLoading(true);
      setPage(1);
      setItems([]);
      setHasMore(false);
      setVisibleGroupCount(ACTIVITY_VISIBLE_STEP);
      setVisibleServiceCount(ACTIVITY_VISIBLE_STEP);
      try {
        if (type === "activity") {
          const { groups } = await fetchActivityGroups(q);
          if (isStale()) return;
          setActivityGroups(groups);
          // Deliberately NOT resetting selectedGroup here: typing in the search box
          // while inside a group must keep you in that group and just filter its
          // services (previously it bounced you back to the group list).
        } else if (type === "airline" && !selectedAirlineGroup) {
          // Step 1: show airline partner groups (local / foreigner), not services yet.
          // With text typed, ALSO search the airlines inside every group, so an airline can be
          // found by its name without knowing its group first (each result shows its group).
          setLoadingGroups(true);
          const groups = airlineGroupsCacheRef.current ?? (await fetchAirlinePartnerGroups());
          if (isStale()) return;
          airlineGroupsCacheRef.current = groups;
          const needle = q.trim().toLowerCase();
          setAirlineGroups(needle ? groups.filter((g) => g.name.toLowerCase().includes(needle)) : groups);
          if (!needle) {
            setAirlineSearchResults([]);
            setAirlineSearchMore(false);
          } else {
            const settled = await Promise.allSettled(
              groups.map(async (g) => {
                const r =
                  g.airlineType === "international" || g.airlineType === "charter"
                    ? await fetchServicesByCategory("airline", q.trim(), 1, PAGE_SIZE, undefined, g.airlineType)
                    : await fetchServicesByCategory("airline", q.trim(), 1, PAGE_SIZE, g.id);
                return { group: g, ...r };
              }),
            );
            if (isStale()) return;
            const seen = new Set<string>();
            const found: { opt: SelectOption; group: AirlinePartnerGroup }[] = [];
            let more = false;
            for (const res of settled) {
              if (res.status !== "fulfilled") continue;
              if (res.value.total > res.value.items.length) more = true;
              for (const opt of res.value.items) {
                if (seen.has(opt.id)) continue;
                seen.add(opt.id);
                found.push({ opt, group: res.value.group });
              }
            }
            setAirlineSearchResults(found);
            setAirlineSearchMore(more);
          }
          setLoadingGroups(false);
        } else {
          let result: { items: SelectOption[]; total: number } = {
            items: [],
            total: 0,
          };
          if (type === "hotel")
            result = await fetchHotels(
              q,
              gitFitType,
              hasAgent,
              groupSize,
              inventoryRoomTypes,
              selectedAgentIds,
              1,
              PAGE_SIZE,
            );
          else if (type === "transport")
            result = await fetchServicesByCategory("transport", q, 1, PAGE_SIZE);
          else if (type === "airline")
            result = selectedAirlineGroup?.airlineType === "international" || selectedAirlineGroup?.airlineType === "charter"
              ? await fetchServicesByCategory("airline", q, 1, PAGE_SIZE, undefined, selectedAirlineGroup.airlineType)
              : await fetchServicesByCategory("airline", q, 1, PAGE_SIZE, selectedAirlineGroup?.id);
          else if (type === "guide")
            result = await fetchGuideServices(q, 1, PAGE_SIZE);
          else if (type === "permit")
            result = await fetchServicesByCategory("permit", q, 1, PAGE_SIZE);
          else if (type === "activitySupplier")
            result = await fetchActivitySupplierVendors(q, 1, PAGE_SIZE);
          else if (type === "partnerInbound")
            result = await fetchPartnerInboundVendors(q, 1, PAGE_SIZE);
          if (isStale()) return;
          setItems(result.items);
          setTotalCount(result.total);
          setHasMore(result.items.length < result.total);
        }
      } catch {
        if (isStale()) return;
        setItems([]);
        setActivityGroups([]);
        setAirlineGroups([]);
        setAirlineSearchResults([]);
        setAirlineSearchMore(false);
        setHasMore(false);
      } finally {
        if (!isStale()) {
          setLoading(false);
          setLoadingGroups(false);
        }
      }
    },
    [type, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds, selectedAirlineGroup],
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    const nextPage = page + 1;
    const seq = requestSeqRef.current;
    setLoadingMore(true);
    try {
      let result: { items: SelectOption[]; total: number } = {
        items: [],
        total: 0,
      };
      if (type === "hotel")
        result = await fetchHotels(
          query,
          gitFitType,
          hasAgent,
          groupSize,
          inventoryRoomTypes,
          selectedAgentIds,
          nextPage,
          PAGE_SIZE,
        );
      else if (type === "transport")
        result = await fetchServicesByCategory("transport", query, nextPage, PAGE_SIZE);
      else if (type === "airline")
        result = selectedAirlineGroup?.airlineType === "international" || selectedAirlineGroup?.airlineType === "charter"
          ? await fetchServicesByCategory("airline", query, nextPage, PAGE_SIZE, undefined, selectedAirlineGroup.airlineType)
          : await fetchServicesByCategory("airline", query, nextPage, PAGE_SIZE, selectedAirlineGroup?.id);
      else if (type === "guide")
        result = await fetchGuideServices(query, nextPage, PAGE_SIZE);
      else if (type === "permit")
        result = await fetchServicesByCategory("permit", query, nextPage, PAGE_SIZE);
      else if (type === "activitySupplier")
        result = await fetchActivitySupplierVendors(query, nextPage, PAGE_SIZE);
      else if (type === "partnerInbound")
        result = await fetchPartnerInboundVendors(query, nextPage, PAGE_SIZE);
      // A new search started while this page was loading — its results belong to the old search.
      if (seq !== requestSeqRef.current) return;
      setItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        return [...prev, ...result.items.filter((i) => !existingIds.has(i.id))];
      });
      setPage(nextPage);
      setTotalCount(result.total);
      setHasMore(nextPage * PAGE_SIZE < result.total);
    } catch {
      /* keep */
    } finally {
      setLoadingMore(false);
    }
  }, [
    loadingMore,
    hasMore,
    type,
    page,
    query,
    gitFitType,
    hasAgent,
    groupSize,
    inventoryRoomTypes,
    selectedAgentIds,
    selectedAirlineGroup,
  ]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 100;
    if (!nearBottom) return;
    if (type === "activity") {
      if (selectedGroup === null) {
        setVisibleGroupCount((prev) =>
          Math.min(prev + ACTIVITY_VISIBLE_STEP, activityGroups.length),
        );
      } else {
        const groupServices =
          activityGroups.find((g) => g.group === selectedGroup)?.services ?? [];
        setVisibleServiceCount((prev) =>
          Math.min(prev + ACTIVITY_VISIBLE_STEP, groupServices.length),
        );
      }
    } else {
      if (!loadingMore && hasMore) loadMore();
    }
  }, [type, selectedGroup, activityGroups, loadMore, loadingMore, hasMore]);

  useEffect(() => {
    setVisibleServiceCount(ACTIVITY_VISIBLE_STEP);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [selectedGroup]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [selectedAirlineGroup]);

  useEffect(() => {
    loadFresh("");
  }, [loadFresh]);

  useEffect(() => {
    const t = setTimeout(() => loadFresh(query), 300);
    return () => clearTimeout(t);
  }, [query, loadFresh]);

  const groupServices = selectedGroup
    ? (activityGroups.find((g) => g.group === selectedGroup)?.services ?? [])
    : [];
  const isActivityGroupView = type === "activity" && selectedGroup === null;
  const isActivityServiceView = type === "activity" && selectedGroup !== null;
  const isAirlineGroupView = type === "airline" && selectedAirlineGroup === null;
  const isAirlineServiceView = type === "airline" && selectedAirlineGroup !== null;
  const visibleGroups = activityGroups.slice(0, visibleGroupCount);
  const visibleServices = groupServices.slice(0, visibleServiceCount);
  const hasMoreGroups = visibleGroupCount < activityGroups.length;
  const hasMoreServices = visibleServiceCount < groupServices.length;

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
          width: 480,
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
            background: meta.bg,
          }}
        >
          <button
            onClick={
              isActivityServiceView
                ? () => setSelectedGroup(null)
                : isAirlineServiceView
                ? () => setSelectedAirlineGroup(null)
                : onBack
            }
            style={{
              border: "none",
              background: "rgba(0,0,0,0.06)",
              cursor: "pointer",
              color: meta.text,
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
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: meta.text,
              flex: 1,
            }}
          >
            {isActivityServiceView
              ? selectedGroup
              : isAirlineServiceView
              ? selectedAirlineGroup?.name
              : isAirlineGroupView
              ? "Select Airline Group"
              : `Select ${meta.label}`}
          </span>
          {type === "hotel" && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 6,
                background:
                  gitFitType === "GIT" ? "#DCFCE7" : "#FEF3C7",
                color: gitFitType === "GIT" ? "#16A34A" : "#D97706",
              }}
            >
              {gitFitType} · {groupSize} PAX
              {selectedAgentIds && selectedAgentIds.length > 0
                ? ` · ${selectedAgentIds.length} Agent${selectedAgentIds.length > 1 ? "s" : ""}`
                : ""}
            </span>
          )}
          {type === "activity" && isActivityGroupView && !loading && activityGroups.length > 0 && (
            <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, opacity: 0.7 }}>
              {activityGroups.length} group{activityGroups.length !== 1 ? "s" : ""}
            </span>
          )}
          {type === "activity" && isActivityServiceView && groupServices.length > 0 && (
            <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, opacity: 0.7 }}>
              {groupServices.length} service{groupServices.length !== 1 ? "s" : ""}
            </span>
          )}
          {isAirlineGroupView && !loadingGroups && airlineGroups.length > 0 && (
            <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, opacity: 0.7 }}>
              {airlineGroups.length} group{airlineGroups.length !== 1 ? "s" : ""}
            </span>
          )}
          {isAirlineServiceView && selectedAirlineGroup && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 6,
                background:
                  selectedAirlineGroup.airlineType === "charter"       ? "#FFEDD5" :
                  selectedAirlineGroup.airlineType === "international" ? "#E0E7FF" :
                  selectedAirlineGroup.airlineType === "foreigner"     ? "#FEF3C7" : "#DCFCE7",
                color:
                  selectedAirlineGroup.airlineType === "charter"       ? "#C2410C" :
                  selectedAirlineGroup.airlineType === "international" ? "#4338CA" :
                  selectedAirlineGroup.airlineType === "foreigner"     ? "#D97706" : "#16A34A",
              }}
            >
              {selectedAirlineGroup.airlineType === "charter"       ? "Charter" :
               selectedAirlineGroup.airlineType === "international" ? "International" :
               selectedAirlineGroup.airlineType === "foreigner"     ? "Foreigner" : "Domestic"}
            </span>
          )}
          <button
            onClick={onClose}
            style={{
              border: "none",
              background: "none",
              cursor: "pointer",
              color: meta.text,
              display: "flex",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Search */}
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
              placeholder={`Search ${meta.label.toLowerCase()}s…`}
              style={{
                flex: 1,
                border: "none",
                background: "none",
                fontSize: 13,
                color: "#0F172A",
                outline: "none",
              }}
            />
            {(loading || (isAirlineGroupView && loadingGroups)) && (
              <Loader2
                size={14}
                color="#94A3B8"
                style={{ animation: "spin 1s linear infinite" }}
              />
            )}
          </div>
          {!loading && type !== "activity" && !isAirlineGroupView && totalCount > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: "#94A3B8", textAlign: "right" }}>
              Showing {items.length} of {totalCount}
            </div>
          )}
          {!loading && type === "activity" && isActivityServiceView && groupServices.length > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: "#94A3B8", textAlign: "right" }}>
              Showing {Math.min(visibleServiceCount, groupServices.length)} of {groupServices.length}
            </div>
          )}
        </div>

        {/* Body */}
        <div ref={scrollRef} onScroll={handleScroll} style={{ flex: 1, overflowY: "auto" }}>
          {/* Activity: group list */}
          {isActivityGroupView && !loading && activityGroups.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              No activity services found
            </div>
          )}
          {isActivityGroupView &&
            visibleGroups.map(({ group, services }) => (
              <button
                key={group}
                onClick={() => setSelectedGroup(group)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "13px 18px",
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
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{group}</div>
                  <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
                    {services.length} service{services.length !== 1 ? "s" : ""}
                  </div>
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: meta.bg, color: meta.text }}>
                  {services.length}
                </span>
                <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0 }} />
              </button>
            ))}
          {isActivityGroupView && hasMoreGroups && (
            <div style={{ padding: "14px 18px", textAlign: "center" }}>
              <span style={{ fontSize: 12, color: "#94A3B8" }}>
                Scroll for more ({activityGroups.length - visibleGroupCount} remaining)
              </span>
            </div>
          )}

          {/* Activity: service list inside group */}
          {isActivityServiceView && groupServices.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              {query.trim() ? `No services match “${query.trim()}” in this group` : "No services in this group"}
            </div>
          )}
          {isActivityServiceView &&
            visibleServices.map((opt) => (
              <button
                key={opt.id}
                onClick={() => onSelect(opt)}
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
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                  {opt.subtitle && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{opt.subtitle}</div>}
                </div>
                {opt.badge && (
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text, flexShrink: 0 }}>
                    {opt.badge}
                  </span>
                )}
                <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
              </button>
            ))}
          {isActivityServiceView && hasMoreServices && (
            <div style={{ padding: "14px 18px", textAlign: "center" }}>
              <span style={{ fontSize: 12, color: "#94A3B8" }}>
                Scroll for more ({groupServices.length - visibleServiceCount} remaining)
              </span>
            </div>
          )}
          {isActivityServiceView && !hasMoreServices && groupServices.length > ACTIVITY_VISIBLE_STEP && (
            <div style={{ padding: "12px 18px", textAlign: "center", fontSize: 11, color: "#CBD5E1" }}>
              All {groupServices.length} services shown
            </div>
          )}

          {/* Airline: partner group list */}
          {isAirlineGroupView && !loadingGroups && airlineGroups.length === 0 && !(query.trim() && airlineSearchResults.length > 0) && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              {query.trim() ? `No airlines or groups match “${query.trim()}”` : "No airline partner groups found"}
            </div>
          )}
          {isAirlineGroupView &&
            airlineGroups.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedAirlineGroup(g)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "13px 18px",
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
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{g.name}</div>
                  <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
                    {g.airlineType === "charter"
                      ? "Charter flights (helicopter / custom route) — fare confirmed per booking"
                      : g.airlineType === "international"
                      ? "International sectors — fare confirmed per booking"
                      : g.airlineType === "foreigner"
                      ? "Foreigner airlines"
                      : "Domestic airlines"}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 6,
                    background:
                      g.airlineType === "charter"       ? "#FFEDD5" :
                      g.airlineType === "international" ? "#E0E7FF" :
                      g.airlineType === "foreigner"      ? "#FEF3C7" : "#DCFCE7",
                    color:
                      g.airlineType === "charter"       ? "#C2410C" :
                      g.airlineType === "international" ? "#4338CA" :
                      g.airlineType === "foreigner"      ? "#D97706" : "#16A34A",
                  }}
                >
                  {g.airlineType === "charter"       ? "Charter" :
                   g.airlineType === "international" ? "International" :
                   g.airlineType === "foreigner"      ? "Foreigner" : "Domestic"}
                </span>
                <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0 }} />
              </button>
            ))}

          {/* Airline: airlines from every group matching the typed text — each shows the group it belongs to */}
          {isAirlineGroupView && query.trim() && !loadingGroups && airlineSearchResults.length > 0 && (
            <>
              <div
                style={{
                  padding: "8px 18px",
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: 0.6,
                  textTransform: "uppercase",
                  color: "#94A3B8",
                  background: "#F8FAFC",
                  borderBottom: "1px solid #F1F5F9",
                }}
              >
                Airlines matching “{query.trim()}” · {airlineSearchResults.length}
              </div>
              {airlineSearchResults.map(({ opt, group }) => (
                <button
                  key={`${group.id}:${opt.id}`}
                  onClick={() => onSelect({ ...opt, raw: { ...opt.raw, _selectedAirlineType: group.airlineType } })}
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
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 3 }}>
                      <span style={{ fontSize: 11, color: "#64748B" }}>
                        Group: <span style={{ fontWeight: 600, color: "#334155" }}>{group.name}</span>
                      </span>
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 5,
                          background:
                            group.airlineType === "charter"       ? "#FFEDD5" :
                            group.airlineType === "international" ? "#E0E7FF" :
                            group.airlineType === "foreigner"     ? "#FEF3C7" : "#DCFCE7",
                          color:
                            group.airlineType === "charter"       ? "#C2410C" :
                            group.airlineType === "international" ? "#4338CA" :
                            group.airlineType === "foreigner"     ? "#D97706" : "#16A34A",
                        }}
                      >
                        {group.airlineType === "charter"       ? "Charter" :
                         group.airlineType === "international" ? "International" :
                         group.airlineType === "foreigner"     ? "Foreigner" : "Domestic"}
                      </span>
                    </div>
                  </div>
                  {opt.badge && (
                    <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text, flexShrink: 0 }}>
                      {opt.badge}
                    </span>
                  )}
                  <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
                </button>
              ))}
              {airlineSearchMore && (
                <div style={{ padding: "12px 18px", textAlign: "center", fontSize: 11, color: "#94A3B8" }}>
                  More airlines match — type more of the name, or open a group to see all of its airlines.
                </div>
              )}
            </>
          )}

          {/* Non-activity, non-airline-group flat list */}
          {type !== "activity" &&
            !isAirlineGroupView &&
            (items.length === 0 && !loading ? (
              <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
                {type === "hotel"
                  ? `No hotels found for ${gitFitType} · group size ${groupSize}`
                  : "No results found"}
              </div>
            ) : (
              <>
                {items.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() =>
                      onSelect(
                        type === "airline" && selectedAirlineGroup
                          ? { ...opt, raw: { ...opt.raw, _selectedAirlineType: selectedAirlineGroup.airlineType } }
                          : opt,
                      )
                    }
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
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                      {opt.subtitle && (
                        <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2, wordBreak: "break-word" }}>
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                    {opt.badge && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text, flexShrink: 0 }}>
                        {opt.badge}
                      </span>
                    )}
                    <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
                  </button>
                ))}
                {hasMore && (
                  <div style={{ padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    {loadingMore ? (
                      <>
                        <Loader2 size={14} color="#94A3B8" style={{ animation: "spin 1s linear infinite" }} />
                        <span style={{ fontSize: 12, color: "#94A3B8" }}>Loading more…</span>
                      </>
                    ) : (
                      <span style={{ fontSize: 12, color: "#CBD5E1" }}>Scroll for more</span>
                    )}
                  </div>
                )}
                {!hasMore && items.length > 0 && totalCount > PAGE_SIZE && (
                  <div style={{ padding: "12px 18px", textAlign: "center", fontSize: 11, color: "#CBD5E1" }}>
                    All {totalCount} results loaded
                  </div>
                )}
              </>
            ))}
        </div>
      </div>
    </div>
  );
}