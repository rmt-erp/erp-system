"use client";

import { useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import { Loader2, X, GripVertical, HelpCircle, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useVendorCategories,
  useCreateVendorCategory,
  useDeleteVendorCategory,
  useUpdateVendorCategory,
  useRoomTypes,
  useCreateRoomType,
  useDeleteRoomType,
  useUpdateRoomType,
  useVehicleTypes,
  useCreateVehicleType,
  useDeleteVehicleType,
  useUpdateVehicleType,
  usePermitTypes,
  useCreatePermitType,
  useDeletePermitType,
  useUpdatePermitType,
  useProductTypes,
  useCreateProductType,
  useDeleteProductType,
  useUpdateProductType,
  useMealPlans,
  useCreateMealPlan,
  useDeleteMealPlan,
  useUpdateMealPlan,
  useUnits,
  useCreateUnit,
  useDeleteUnit,
  useUpdateUnit,
  usePassengerThresholds,
  useUpsertPassengerThreshold,
  NamedItem,
  MealPlanCode,
} from "@/lib/api/inventory";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

// ── Tab config — Destination Codes, World Area Codes, Season Definitions
// have been moved to their own pages (/settings/destinations and /settings/seasons).
// They no longer appear as tabs here.
const TABS = [
  { id: "vendor-categories", label: "Vendor Categories" },
  { id: "room-types",        label: "Room Types" },
  { id: "vehicle-types",     label: "Vehicle Types" },
  { id: "meal-plan-codes",   label: "Meal Plan Codes" },
  { id: "units",             label: "Unit" },
  { id: "permit-types",      label: "Permit Types" },
  { id: "product-types",     label: "Product Types" },
  { id: "passenger-types",   label: "Passenger Types" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const CATEGORY_ICON_MAP: Record<string, string> = {
  hotel: "🏨", lodge: "🏨", resort: "🏨",
  transport: "🚌", transfer: "🚌", bus: "🚌",
  airline: "✈️", air: "✈️", flight: "✈️",
  guide: "🧭", staff: "🧭", trekking: "🧭",
  dmc: "🌐", receptive: "🌐",
  activity: "🎯", adventure: "🎯",
  permit: "📋",
  cruise: "🚢", boat: "🚢",
  train: "🚂", rail: "🚂",
  food: "🍽️", catering: "🍽️", restaurant: "🍽️",
  car: "🚗", vehicle: "🚗",
};
const DEFAULT_ICON = "📦";

function getCategoryIcon(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(CATEGORY_ICON_MAP)) {
    if (lower.includes(key)) return icon;
  }
  return DEFAULT_ICON;
}

// ── Native HTML5 drag-and-drop reorder helper ─────────────────────────────────
// No external library needed — uses dragover/drop events with data transfer.
function useDragOrder<T extends { id: string }>(
  items: T[],
  onReorder: (reordered: T[]) => void,
) {
  const dragId = useRef<string | null>(null);

  const onDragStart = useCallback((id: string) => {
    dragId.current = id;
  }, []);

  const onDrop = useCallback(
    (targetId: string) => {
      if (!dragId.current || dragId.current === targetId) return;
      const from = items.findIndex((i) => i.id === dragId.current);
      const to   = items.findIndex((i) => i.id === targetId);
      if (from === -1 || to === -1) return;
      const next = [...items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      onReorder(next);
      dragId.current = null;
    },
    [items, onReorder],
  );

  return { onDragStart, onDrop };
}

// ── Vendor Categories Tab ─────────────────────────────────────────────────────
function VendorCategoriesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useVendorCategories();
  const create = useCreateVendorCategory();
  const remove = useDeleteVendorCategory();
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync(newName.trim());
      setNewName("");
      toast.success("Category added");
    } catch (e: any) {
      // FIX: use e.message — apiClient converts errors to plain Error objects
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Categorise your suppliers — hotels, guides, transport, and more.
      </p>

      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-slate-500">Vendor categories</span>
        <span className="text-sm font-medium text-slate-800">
          {items.length} {items.length === 1 ? "category" : "categories"} configured
        </span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center py-10 gap-2">
          <span className="text-2xl">🏷️</span>
          <p className="text-sm text-slate-400">No vendor categories yet. Add one below.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 mb-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center gap-3 relative group"
            >
              <div className="w-11 h-11 rounded-[10px] bg-slate-50 border border-slate-100 flex items-center justify-center text-xl shrink-0">
                {getCategoryIcon(item.name)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{item.name}</p>
              </div>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() =>
                    remove.mutateAsync(item.id).catch(() => toast.error("Failed to delete"))
                  }
                  className="absolute top-2.5 right-2.5 w-6 h-6 flex items-center justify-center rounded-md bg-red-50 text-red-400 hover:bg-red-100 hover:text-red-600 transition-colors opacity-0 group-hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))}
        </div>
      )}

      <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50">
        <p className="text-sm font-medium text-slate-600 mb-3">+ Add Category</p>
        <div className="flex gap-2">
          <Input
            placeholder="Category label (e.g. Rafting Operator)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-white"
          />
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newName.trim()}
              className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>
      </div>
    </div>
  );
}

// ── DraggableSimpleList ───────────────────────────────────────────────────────
// Generic draggable list for NamedItem arrays (room types, vehicle types, etc.)
// Drag handle on the left, delete button on the right, name in the middle.
// On drop, calls the update mutation with the new sortOrder for each moved item.

interface DraggableSimpleListProps {
  title: string;
  description?: string;
  items: NamedItem[];
  isLoading: boolean;
  onCreate: (name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
}

function DraggableSimpleList({
  title,
  description,
  items,
  isLoading,
  onCreate,
  onDelete,
  onReorder,
}: DraggableSimpleListProps) {
  const canManage = usePermission("settings.manage");
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);
  const [localItems, setLocalItems] = useState<NamedItem[] | null>(null);
  const displayItems = localItems ?? items;

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await onCreate(newName.trim());
      setNewName("");
      setLocalItems(null); // reset local order after add so new item shows up
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  const handleReorder = useCallback(
    async (reordered: NamedItem[]) => {
      setLocalItems(reordered);
      try {
        await onReorder(reordered.map((i) => i.id));
      } catch {
        setLocalItems(null); // revert on error
        toast.error("Failed to save order");
      }
    },
    [onReorder],
  );

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <div className="flex flex-col">
      {description && (
        <p className="text-sm text-slate-500 mb-6">{description}</p>
      )}

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">
            🏷️ {title}
          </span>
          <span className="text-[10px] text-slate-400 font-medium">Drag to reorder</span>
        </div>

        {/* Add row */}
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
          <div className="w-5" /> {/* spacer for drag handle column */}
          <Input
            placeholder={`${title} name`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="flex-1 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
          />
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newName.trim()}
              className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "+ Add"}
            </Button>
          </Can>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 bg-white gap-2">
            <span className="text-2xl">🏷️</span>
            <p className="text-sm text-slate-400">
              No {title.toLowerCase()} defined yet.
            </p>
          </div>
        ) : (
          displayItems.map((item, i) => (
            <div
              key={item.id}
              draggable={canManage}
              onDragStart={() => onDragStart(item.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(item.id)}
              className={cn(
                "flex items-center gap-3 px-4 py-3 bg-white transition-colors",
                i < displayItems.length - 1 && "border-b border-slate-100",
                canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50/60",
              )}
            >
              {/* Drag handle */}
              {canManage && (
                <GripVertical className="w-4 h-4 text-slate-300 shrink-0 cursor-grab" />
              )}
              <span className="flex-1 text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() =>
                    onDelete(item.id).catch(() => toast.error("Failed to delete"))
                  }
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Meal Plan Codes tab (draggable) ───────────────────────────────────────────
function MealPlanTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useMealPlans();
  const create = useCreateMealPlan();
  const remove = useDeleteMealPlan();
  const update = useUpdateMealPlan();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [localItems, setLocalItems] = useState<MealPlanCode[] | null>(null);
  const displayItems = localItems ?? (items as MealPlanCode[]);

  const handleAdd = async () => {
    if (!canManage || !code.trim() || !name.trim()) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name });
      setCode("");
      setName("");
      setLocalItems(null);
      toast.success("Added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const handleReorder = useCallback(
    async (reordered: MealPlanCode[]) => {
      setLocalItems(reordered);
      try {
        await Promise.all(
          reordered.map((item, idx) =>
            update.mutateAsync({ id: item.id, sortOrder: idx }),
          ),
        );
      } catch {
        setLocalItems(null);
        toast.error("Failed to save order");
      }
    },
    [update],
  );

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Define meal plan codes used in accommodation packages and itinerary pricing.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex-1">
            Meal Plans
          </span>
          <span className="text-[10px] text-slate-400 font-medium">Drag to reorder</span>
        </div>

        {/* Add row */}
        <div className="grid grid-cols-[28px_100px_1fr_44px] gap-3 items-center px-4 py-3 bg-white border-b border-slate-200">
          <div />
          <Input
            placeholder="CODE"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={10}
            className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Input
            placeholder="e.g. Bed & Breakfast"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!code || !name}
              className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0"
            >
              + Add
            </Button>
          </Can>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🍽️</span>
            <p className="text-sm text-slate-400">No meal plans defined yet.</p>
          </div>
        ) : (
          displayItems.map((item, i) => (
            <div
              key={item.id}
              draggable={canManage}
              onDragStart={() => onDragStart(item.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(item.id)}
              className={cn(
                "grid grid-cols-[28px_100px_1fr_44px] gap-3 items-center px-4 py-3 bg-white",
                i < displayItems.length - 1 && "border-b border-slate-100",
                canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50/60",
              )}
            >
              {canManage
                ? <GripVertical className="w-4 h-4 text-slate-300 cursor-grab" />
                : <div />
              }
              <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() =>
                    remove.mutate(item.id)
                  }
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Passenger Types Tab ───────────────────────────────────────────────────────
function PassengerTypesTab() {
  const canManage = usePermission("settings.manage");
  const { data: thresholds = [] } = usePassengerThresholds();
  const upsert = useUpsertPassengerThreshold();

  const [fitMin, setFitMin] = useState(1);
  const [fitMax, setFitMax] = useState(5);
  const [fitDesc, setFitDesc] = useState("");
  const [gitMin, setGitMin] = useState(6);
  const [gitDesc, setGitDesc] = useState("");
  const [synced, setSynced] = useState(false);

  // Sync from server once
  if (!synced && thresholds.length > 0) {
    const fit = thresholds.find((t) => t.category === "FIT");
    const git = thresholds.find((t) => t.category === "GIT");
    if (fit) { setFitMin(fit.minPax); setFitMax(fit.maxPax ?? 5); setFitDesc(fit.description ?? ""); }
    if (git) { setGitMin(git.minPax); setGitDesc(git.description ?? ""); }
    setSynced(true);
  }

  const handleSave = async () => {
    if (!canManage) return;
    try {
      await upsert.mutateAsync({ category: "FIT", minPax: fitMin, maxPax: fitMax, description: fitDesc });
      await upsert.mutateAsync({ category: "GIT", minPax: gitMin, maxPax: undefined, description: gitDesc || undefined });
      toast.success("Saved");
    } catch { toast.error("Failed to save"); }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Set the passenger count thresholds that distinguish FIT (individual) from GIT (group) bookings.
      </p>
      <div className="space-y-3 mb-6">
        {[
          { emoji: "👤", label: "FIT", sublabel: "Foreign Independent Traveller", min: fitMin, setMin: setFitMin, max: fitMax, setMax: setFitMax, desc: fitDesc, setDesc: setFitDesc, hasMax: true },
          { emoji: "👥", label: "GIT", sublabel: "Group Inclusive Tour", min: gitMin, setMin: setGitMin, max: null as number | null, setMax: null as any, desc: gitDesc, setDesc: setGitDesc, hasMax: false },
        ].map(({ emoji, label, sublabel, min, setMin, max, setMax, desc, setDesc, hasMax }) => (
          <div key={label} className="bg-white rounded-lg border border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-base">{emoji}</span>
              <p className="text-sm font-semibold text-slate-800">{label}</p>
              <span className="text-sm text-slate-400">— {sublabel}</span>
            </div>
            <div className="flex items-end gap-4 flex-wrap">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Min Pax</label>
                <Input type="number" min={1} value={min} onChange={(e) => canManage && setMin(+e.target.value || 1)} className="w-20 h-8 text-sm" disabled={!canManage} />
              </div>
              {hasMax && setMax && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Max Pax</label>
                  <Input type="number" min={1} value={max ?? ""} onChange={(e) => canManage && setMax(+e.target.value || 1)} className="w-20 h-8 text-sm" disabled={!canManage} />
                </div>
              )}
              {!hasMax && <div className="text-xs text-slate-400 self-end pb-1">No upper limit</div>}
              <div className="flex-1 min-w-[140px]">
                <label className="block text-xs text-slate-500 mb-1">Description</label>
                <Input value={desc} onChange={(e) => canManage && setDesc(e.target.value)} placeholder="Optional note" className="h-8 text-sm" disabled={!canManage} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <Can permissions={["settings.manage"]}>
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={upsert.isPending} className="h-9 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            {upsert.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            Save
          </Button>
        </div>
      </Can>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function InventorySetupPage() {
  const canManage = usePermission("settings.manage");
  const [activeTab, setActiveTab] = useState<TabId>("vendor-categories");

  // Room Types
  const roomTypes    = useRoomTypes();
  const createRT     = useCreateRoomType();
  const deleteRT     = useDeleteRoomType();
  const updateRT     = useUpdateRoomType();

  // Vehicle Types
  const vehicleTypes = useVehicleTypes();
  const createVT     = useCreateVehicleType();
  const deleteVT     = useDeleteVehicleType();
  const updateVT     = useUpdateVehicleType();

  // Permit Types
  const permitTypes  = usePermitTypes();
  const createPT     = useCreatePermitType();
  const deletePT     = useDeletePermitType();
  const updatePT     = useUpdatePermitType();

  // Product Types
  const productTypes = useProductTypes();
  const createProd   = useCreateProductType();
  const deleteProd   = useDeleteProductType();
  const updateProd   = useUpdateProductType();

  // Units
  const units      = useUnits();
  const createUnit = useCreateUnit();
  const deleteUnit = useDeleteUnit();
  const updateUnit = useUpdateUnit();

  const makeReorderFn = (
    items: NamedItem[],
    updateFn: ReturnType<typeof useUpdateRoomType>,
  ) =>
    async (ids: string[]) => {
      await Promise.all(
        ids.map((id, idx) => updateFn.mutateAsync({ id, sortOrder: idx })),
      );
    };

  const renderTab = () => {
    switch (activeTab) {
      case "vendor-categories":
        return <VendorCategoriesTab />;

      case "room-types":
        return (
          <DraggableSimpleList
            title="Room Types"
            description="Define room configurations used across accommodation services."
            items={roomTypes.data ?? []}
            isLoading={roomTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createRT.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteRT.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(roomTypes.data ?? [], updateRT)}
          />
        );

      case "vehicle-types":
        return (
          <DraggableSimpleList
            title="Vehicle Types"
            description="Set vehicle options available for ground transport services."
            items={vehicleTypes.data ?? []}
            isLoading={vehicleTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createVT.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteVT.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(vehicleTypes.data ?? [], updateVT)}
          />
        );

      case "permit-types":
        return (
          <DraggableSimpleList
            title="Permit Types"
            description="Manage permit categories required for trek and expedition products."
            items={permitTypes.data ?? []}
            isLoading={permitTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createPT.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deletePT.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(permitTypes.data ?? [], updatePT)}
          />
        );

      case "product-types":
        return (
          <DraggableSimpleList
            title="Product Types"
            description="Define the high-level product categories used in itinerary building."
            items={productTypes.data ?? []}
            isLoading={productTypes.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createProd.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteProd.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(productTypes.data ?? [], updateProd)}
          />
        );

      case "meal-plan-codes":
        return <MealPlanTab />;

      case "units":
        return (
          <DraggableSimpleList
            title="Units"
            description="Define pricing units used in meals and extra services (e.g. Per Person, Per Room, Per Night, Per Pax)."
            items={units.data ?? []}
            isLoading={units.isLoading}
            onCreate={async (n) => { if (!canManage) return; await createUnit.mutateAsync(n); toast.success("Added"); }}
            onDelete={async (id) => { if (!canManage) return; await deleteUnit.mutateAsync(id); toast.success("Deleted"); }}
            onReorder={makeReorderFn(units.data ?? [], updateUnit)}
          />
        );

      case "passenger-types":
        return <PassengerTypesTab />;
    }
  };

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? "";

  return (
    <Can
      permissions={["settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view inventory setup" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

          <div className="flex items-start justify-between mb-5">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Inventory & Vendor Setup
              </h1>
              <p className="text-sm text-slate-400 mt-0.5">
                Section 2.6 · Master lists for all modules
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
              <span className="text-[#5a87d0] text-xs font-bold">i</span>
            </div>
            <p className="text-sm text-[#2d5fa0]">
              Changes in these master lists are referenced in M1, M3, M4 and will reflect system-wide.
              Destination codes and seasons have been moved to their own pages in the sidebar.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">

            <div
              className="flex overflow-x-auto border-b border-slate-200"
              style={{ scrollbarWidth: "none" }}
            >
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors relative shrink-0",
                    activeTab === tab.id
                      ? "text-[#1e3a5f] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#1e3a5f]"
                      : "text-slate-500 hover:text-slate-700",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-base">
                  {activeTab === "meal-plan-codes" ? "🍽️"
                    : activeTab === "passenger-types" ? "👥"
                    : activeTab === "vendor-categories" ? "🏷️"
                    : activeTab === "units" ? "📐"
                    : "🏷️"}
                </span>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeTabLabel}
                </h2>
              </div>
              {renderTab()}
            </div>
          </div>

        </div>
      </div>
    </Can>
  );
}