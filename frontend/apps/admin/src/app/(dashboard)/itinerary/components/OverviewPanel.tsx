"use client";

import { useState, useEffect } from "react";
import {
  Hotel, Bus, Plane, UserCheck, FileText, Activity,
  ChevronRight, Loader2, Search, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api/client";

// ── Generic preview card ──────────────────────────────────────────────────────

function PreviewCard({
  name,
  subtitle,
  badge,
  icon: Icon,
  iconColor,
}: {
  name: string;
  subtitle?: string;
  badge?: string;
  icon: React.ElementType;
  iconColor: string;
}) {
  return (
    <div className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group">
      <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0", iconColor)}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[12px] font-semibold text-slate-800 truncate group-hover:text-blue-700 transition-colors">
          {name}
        </p>
        {subtitle && <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>}
      </div>
      {badge && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 flex-shrink-0">
          {badge}
        </span>
      )}
    </div>
  );
}

// ── Full list modal ───────────────────────────────────────────────────────────

interface FullListItem {
  id: string;
  name: string;
  subtitle?: string;
  badge?: string;
}

function FullListModal({
  title,
  items,
  icon: Icon,
  iconColor,
  onClose,
}: {
  title: string;
  items: FullListItem[];
  icon: React.ElementType;
  iconColor: string;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = items.filter(
    (i) => !search || i.name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className={cn("flex items-center gap-3 px-5 py-4 border-b border-slate-100", iconColor)}>
          <Icon className="w-5 h-5" />
          <h2 className="text-[15px] font-bold flex-1">{title}</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4">
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-[13px] focus:outline-none focus:border-blue-400"
            />
          </div>
          <div className="max-h-80 overflow-y-auto space-y-0.5">
            {filtered.length === 0 ? (
              <div className="text-center py-8 text-[12px] text-slate-400">No results</div>
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  <div className={cn("w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0", iconColor)}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800 truncate">{item.name}</p>
                    {item.subtitle && (
                      <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                    )}
                  </div>
                  {item.badge && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">
                      {item.badge}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Overview section ──────────────────────────────────────────────────────────

interface OverviewSectionProps<T> {
  title: string;
  icon: React.ElementType;
  iconColor: string;
  items: T[];
  loading: boolean;
  getLabel: (item: T) => string;
  getSubtitle?: (item: T) => string | undefined;
  getBadge?: (item: T) => string | undefined;
  getId: (item: T) => string;
  previewCount?: number;
}

function OverviewSection<T>({
  title,
  icon: Icon,
  iconColor,
  items,
  loading,
  getLabel,
  getSubtitle,
  getBadge,
  getId,
  previewCount = 3,
}: OverviewSectionProps<T>) {
  const [modalOpen, setModalOpen] = useState(false);
  const preview = items.slice(0, previewCount);

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <Icon className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">{title}</span>
        </div>
        {items.length > previewCount && (
          <button
            onClick={() => setModalOpen(true)}
            className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 transition-colors"
          >
            View all ({items.length})
            <ChevronRight className="w-3 h-3" />
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-1.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-10 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-[11px] text-slate-400 py-2 px-2">None available</p>
      ) : (
        <div className="space-y-0.5">
          {preview.map((item) => (
            <PreviewCard
              key={getId(item)}
              name={getLabel(item)}
              subtitle={getSubtitle?.(item)}
              badge={getBadge?.(item)}
              icon={Icon}
              iconColor={iconColor}
            />
          ))}
        </div>
      )}

      {modalOpen && (
        <FullListModal
          title={title}
          items={items.map((item) => ({
            id: getId(item),
            name: getLabel(item),
            subtitle: getSubtitle?.(item),
            badge: getBadge?.(item),
          }))}
          icon={Icon}
          iconColor={iconColor}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export function OverviewPanel() {
  const [hotels, setHotels]       = useState<any[]>([]);
  const [transports, setTransports] = useState<any[]>([]);
  const [airlines, setAirlines]   = useState<any[]>([]);
  const [guides, setGuides]       = useState<any[]>([]);
  const [permits, setPermits]     = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);

  useEffect(() => {
    Promise.all([
      // No `limit` param — VendorQueryDto and ServiceQueryDto reject unknown props.
      // We fetch all and filter client-side.
      apiClient.get("/vendors").then((r) => r.data).catch(() => []),
      apiClient.get("/services").then((r) => r.data).catch(() => []),
      apiClient.get("/inventory/activities").then((r) => r.data).catch(() => []),
    ])
      .then(([vendors, services, acts]) => {
        const allVendors: any[]    = Array.isArray(vendors)  ? vendors  : [];
        const allServices: any[]   = Array.isArray(services) ? services : [];
        const allActivities: any[] = Array.isArray(acts)     ? acts     : [];

        setHotels(
          allVendors.filter((v) =>
            v.category?.name?.toLowerCase().includes("hotel") ||
            v.category?.name?.toLowerCase().includes("lodge") ||
            v.category?.name?.toLowerCase().includes("resort"),
          ),
        );
        setTransports(
          allVendors.filter((v) => v.category?.name?.toLowerCase().includes("transport")),
        );
        setAirlines(
          allVendors.filter((v) => v.category?.name?.toLowerCase().includes("airline")),
        );
        setGuides(
          allServices.filter((s) => s.category?.name?.toLowerCase().includes("guide")),
        );
        setPermits(
          allServices.filter((s) => s.category?.name?.toLowerCase().includes("permit")),
        );
        setActivities(allActivities);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-1 divide-y divide-slate-100">
      <div className="pb-3">
        <OverviewSection
          title="Hotels"
          icon={Hotel}
          iconColor="bg-blue-50 text-blue-600"
          items={hotels}
          loading={loading}
          getId={(v) => v.id}
          getLabel={(v) => v.name}
          getSubtitle={(v) => v.city ?? undefined}
          getBadge={(v) => v.code}
        />
      </div>
      <div className="py-3">
        <OverviewSection
          title="Transport"
          icon={Bus}
          iconColor="bg-amber-50 text-amber-600"
          items={transports}
          loading={loading}
          getId={(v) => v.id}
          getLabel={(v) => v.name}
          getBadge={(v) => v.code}
        />
      </div>
      <div className="py-3">
        <OverviewSection
          title="Airlines"
          icon={Plane}
          iconColor="bg-sky-50 text-sky-600"
          items={airlines}
          loading={loading}
          getId={(v) => v.id}
          getLabel={(v) => v.name}
          getBadge={(v) => v.code}
        />
      </div>
      <div className="py-3">
        <OverviewSection
          title="Guides"
          icon={UserCheck}
          iconColor="bg-green-50 text-green-600"
          items={guides}
          loading={loading}
          getId={(s) => s.id}
          getLabel={(s) => s.name}
          getBadge={(s) => s.code}
        />
      </div>
      <div className="py-3">
        <OverviewSection
          title="Permits"
          icon={FileText}
          iconColor="bg-rose-50 text-rose-600"
          items={permits}
          loading={loading}
          getId={(s) => s.id}
          getLabel={(s) => s.name}
          getBadge={(s) => s.code}
        />
      </div>
      <div className="pt-3">
        <OverviewSection
          title="Activities"
          icon={Activity}
          iconColor="bg-violet-50 text-violet-600"
          items={activities}
          loading={loading}
          getId={(a) => a.id}
          getLabel={(a) => a.productName}
          getSubtitle={(a) => a.description ?? undefined}
        />
      </div>
    </div>
  );
}