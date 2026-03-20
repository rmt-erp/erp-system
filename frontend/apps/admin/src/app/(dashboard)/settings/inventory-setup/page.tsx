"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, X, HelpCircle, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useVendorCategories,
  useCreateVendorCategory,
  useDeleteVendorCategory,
  useRoomTypes,
  useCreateRoomType,
  useDeleteRoomType,
  useVehicleTypes,
  useCreateVehicleType,
  useDeleteVehicleType,
  usePermitTypes,
  useCreatePermitType,
  useDeletePermitType,
  useProductTypes,
  useCreateProductType,
  useDeleteProductType,
  useMealPlans,
  useCreateMealPlan,
  useDeleteMealPlan,
  useDestinationCodes,
  useCreateDestinationCode,
  useDeleteDestinationCode,
  useWorldAreaCodes,
  useCreateWorldAreaCode,
  useDeleteWorldAreaCode,
  useSeasons,
  useCreateSeason,
  useDeleteSeason,
  usePassengerThresholds,
  useUpsertPassengerThreshold,
  NamedItem,
  MealPlanCode,
  DestinationCode,
  WorldAreaCode,
  SeasonDefinition,
} from "@/lib/api/inventory";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";

// ── Tab config ────────────────────────────────────────────────────────────────

const TABS = [
  { id: "vendor-categories", label: "Vendor Categories" },
  { id: "room-types", label: "Room Types" },
  { id: "vehicle-types", label: "Vehicle Types" },
  { id: "meal-plan-codes", label: "Meal Plan Codes" },
  { id: "destination-codes", label: "Destination Codes" },
  { id: "world-area-codes", label: "World Area Codes" },
  { id: "permit-types", label: "Permit Types" },
  { id: "season-definitions", label: "Season Definitions" },
  { id: "passenger-types", label: "Passenger Types" },
  { id: "product-types", label: "Product Types" },
] as const;

type TabId = (typeof TABS)[number]["id"];

// ── Vendor Categories — icon map ──────────────────────────────────────────────

const CATEGORY_ICON_MAP: Record<string, string> = {
  hotel:      "🏨",
  lodge:      "🏨",
  resort:     "🏨",
  transport:  "🚌",
  transfer:   "🚌",
  bus:        "🚌",
  airline:    "✈️",
  air:        "✈️",
  flight:     "✈️",
  guide:      "🧭",
  staff:      "🧭",
  trekking:   "🧭",
  dmc:        "🌐",
  receptive:  "🌐",
  activity:   "🎯",
  adventure:  "🎯",
  permit:     "📋",
  cruise:     "🚢",
  boat:       "🚢",
  train:      "🚂",
  rail:       "🚂",
  food:       "🍽️",
  catering:   "🍽️",
  restaurant: "🍽️",
  car:        "🚗",
  vehicle:    "🚗",
};

const DEFAULT_ICON = "📦";

function getCategoryIcon(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(CATEGORY_ICON_MAP)) {
    if (lower.includes(key)) return icon;
  }
  return DEFAULT_ICON;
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
      toast.error(e?.response?.data?.message ?? "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-5">
        Categorise your suppliers — hotels, guides, transport, and more.
      </p>

      {/* Count row */}
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-slate-500">Vendor categories</span>
        <span className="text-sm font-medium text-slate-800">
          {items.length} {items.length === 1 ? "category" : "categories"}{" "}
          configured
        </span>
      </div>

      {/* Cards grid */}
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center py-10 gap-2">
          <span className="text-2xl">🏷️</span>
          <p className="text-sm text-slate-400">
            No vendor categories yet. Add one below.
          </p>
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
                <p className="text-sm font-medium text-slate-800 truncate">
                  {item.name}
                </p>
              </div>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() =>
                    remove
                      .mutateAsync(item.id)
                      .catch(() => toast.error("Failed to delete"))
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

      {/* Add section */}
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
              {pending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                "+ Add"
              )}
            </Button>
          </Can>
        </div>
      </div>
    </div>
  );
}

// ── Simple List Tab ───────────────────────────────────────────────────────────

function SimpleList({
  title,
  description,
  items,
  isLoading,
  onCreate,
  onDelete,
}: {
  title: string;
  description?: string;
  items: NamedItem[];
  isLoading: boolean;
  onCreate: (name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const canManage = usePermission("settings.manage");
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await onCreate(newName.trim());
      setNewName("");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed to add");
    } finally {
      setPending(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canManage) return;
    onDelete(id).catch(() => toast.error("Failed"));
  };

  return (
    <div className="flex flex-col">
      {description && (
        <p className="text-sm text-slate-500 mb-6">{description}</p>
      )}

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[1fr_44px] gap-3 px-4 py-2.5 border-b border-slate-200">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            🏷️ {title}
          </span>
          <span />
        </div>

        {/* Add row */}
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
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
              {pending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                "+ Add"
              )}
            </Button>
          </Can>
        </div>

        {/* Items */}
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 bg-white gap-2">
            <span className="text-2xl">🏷️</span>
            <p className="text-sm text-slate-400">
              No {title.toLowerCase()} defined yet. Use the form above to add
              one.
            </p>
          </div>
        ) : (
          items.map((item, i) => (
            <div
              key={item.id}
              className={cn(
                "flex items-center justify-between px-4 py-3 bg-white",
                i < items.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Can permissions={["settings.manage"]}>
          <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── Meal Plan Codes ───────────────────────────────────────────────────────────

function MealPlanTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useMealPlans();
  const create = useCreateMealPlan();
  const remove = useDeleteMealPlan();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const handleAdd = async () => {
    if (!canManage || !code.trim() || !name.trim()) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name });
      setCode("");
      setName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    remove.mutate(id);
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Define meal plan codes used in accommodation packages and itinerary
        pricing.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[100px_1fr_120px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          {["Code", "Name", "Status", ""].map((h) => (
            <span
              key={h}
              className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
            >
              {h}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-[100px_1fr_120px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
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
          <div />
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
        ) : (items as MealPlanCode[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🍽️</span>
            <p className="text-sm text-slate-400">No meal plans defined yet.</p>
          </div>
        ) : (
          (items as MealPlanCode[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[100px_1fr_120px_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Active
              </span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Can permissions={["settings.manage"]}>
          <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── Destination Codes ─────────────────────────────────────────────────────────

function DestinationCodesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useDestinationCodes();
  const create = useCreateDestinationCode();
  const remove = useDeleteDestinationCode();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<"airport" | "city">("airport");

  const handleAdd = async () => {
    if (!canManage || !code.trim() || !name.trim()) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name, type });
      setCode("");
      setName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    remove.mutate(id);
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Manage airport and city codes for destination tagging across
        itineraries.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[80px_1fr_90px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          {["Code", "Name", "Type", ""].map((h) => (
            <span
              key={h}
              className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
            >
              {h}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-[80px_1fr_90px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="KTM"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={10}
            className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="City or Airport name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as any)}
            className="h-9 px-2 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-600 w-full"
          >
            <option value="airport">Airport</option>
            <option value="city">City</option>
          </select>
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
        ) : (items as DestinationCode[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌍</span>
            <p className="text-sm text-slate-400">
              No destination codes defined yet.
            </p>
          </div>
        ) : (
          (items as DestinationCode[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[80px_1fr_90px_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <span className="text-xs text-slate-400 capitalize">
                {item.type ?? "—"}
              </span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Can permissions={["settings.manage"]}>
          <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── World Area Codes ──────────────────────────────────────────────────────────

function WorldAreaCodesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useWorldAreaCodes();
  const create = useCreateWorldAreaCode();
  const remove = useDeleteWorldAreaCode();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const handleAdd = async () => {
    if (!canManage || !code || !name) return;
    try {
      await create.mutateAsync({ code: code.toUpperCase(), name });
      setCode("");
      setName("");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    remove.mutate(id);
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Define world area groupings for regional pricing and reporting.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[80px_1fr_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          {["Code", "Name", ""].map((h) => (
            <span
              key={h}
              className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
            >
              {h}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-[80px_1fr_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="EU"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={10}
            className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="Area name"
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
        ) : (items as WorldAreaCode[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌐</span>
            <p className="text-sm text-slate-400">
              No world area codes defined yet.
            </p>
          </div>
        ) : (
          (items as WorldAreaCode[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[80px_1fr_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                {item.code}
              </span>
              <span className="text-sm text-slate-700">{item.name}</span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Can permissions={["settings.manage"]}>
          <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── Season Definitions ────────────────────────────────────────────────────────

function SeasonTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useSeasons();
  const create = useCreateSeason();
  const remove = useDeleteSeason();
  const [sName, setSName] = useState("");
  const [months, setMonths] = useState("");
  const [mult, setMult] = useState("1.00");

  const handleAdd = async () => {
    if (!canManage || !sName.trim()) return;
    try {
      await create.mutateAsync({
        name: sName,
        months: months || null,
        rateMultiplier: Number(mult),
      });
      setSName("");
      setMonths("");
      setMult("1.00");
      toast.success("Added");
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed");
    }
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    remove.mutate(id);
  };

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Manage seasonal rate multipliers used throughout all bookings. Define
        months for specific seasons and adjust your rate multipliers
        accordingly.
      </p>

      <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
        <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
          <div className="flex items-center gap-1.5">
            <span className="text-base leading-none">🌿</span>
            <span className="text-xs font-semibold text-slate-700 tracking-wide">
              Season name
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-700 tracking-wide">
            Months
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-700 tracking-wide">
              Rate Multiplier
            </span>
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <span />
        </div>

        <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
          <Input
            placeholder="Season name"
            value={sName}
            onChange={(e) => setSName(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
          />
          <Input
            placeholder="e.g. Ashwin-Mangsir"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50"
          />
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              step="0.05"
              value={mult}
              onChange={(e) => setMult(e.target.value)}
              className="h-9 text-sm border-slate-200 bg-slate-50 flex-1"
            />
            <button className="w-7 h-9 flex items-center justify-center border border-slate-200 rounded-md bg-white text-slate-500 hover:bg-slate-50 text-lg leading-none">
              +
            </button>
          </div>
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!sName}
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
        ) : (items as SeasonDefinition[]).length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <span className="text-2xl">🌿</span>
            <p className="text-sm text-slate-400">
              No seasons defined yet. Use the form above to add a new season.
            </p>
          </div>
        ) : (
          (items as SeasonDefinition[]).map((item, i, arr) => (
            <div
              key={item.id}
              className={cn(
                "grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white",
                i < arr.length - 1 && "border-b border-slate-100",
              )}
            >
              <span className="text-sm font-semibold text-slate-800">
                {item.name}
              </span>
              <span className="text-sm text-slate-500">
                {item.months ?? "All other"}
              </span>
              <span
                className={cn(
                  "text-sm font-semibold tabular-nums",
                  Number(item.rateMultiplier) > 1.1
                    ? "text-amber-600"
                    : Number(item.rateMultiplier) < 1.0
                      ? "text-blue-600"
                      : "text-slate-700",
                )}
              >
                {Number(item.rateMultiplier).toFixed(2)}
              </span>
              <Can permissions={["settings.manage"]}>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </Can>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end pt-2">
        <Can permissions={["settings.manage"]}>
          <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
            Save Changes
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── Passenger Types ───────────────────────────────────────────────────────────

function PassengerTypesTab() {
  const canManage = usePermission("settings.manage");
  const { data: thresholds = [] } = usePassengerThresholds();
  const upsert = useUpsertPassengerThreshold();

  const [fitMin, setFitMin] = useState(1);
  const [fitMax, setFitMax] = useState(5);
  const [gitMin, setGitMin] = useState(6);
  const [fitDesc, setFitDesc] = useState("");
  const [gitDesc, setGitDesc] = useState("");
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!thresholds.length || synced) return;
    const fit = thresholds.find((t) => t.category === "FIT");
    const git = thresholds.find((t) => t.category === "GIT");
    if (fit) {
      setFitMin(fit.minPax);
      setFitMax(fit.maxPax ?? 5);
      setFitDesc(fit.description ?? "");
    }
    if (git) {
      setGitMin(git.minPax);
      setGitDesc(git.description ?? "");
    }
    setSynced(true);
  }, [thresholds, synced]);

  const handleSave = async () => {
    if (!canManage) return;
    try {
      await upsert.mutateAsync({
        category: "FIT",
        minPax: fitMin,
        maxPax: fitMax,
        description: fitDesc,
      });
      await upsert.mutateAsync({
        category: "GIT",
        minPax: gitMin,
        maxPax: undefined,
        description: gitDesc || undefined,
      });
      toast.success("Saved");
    } catch {
      toast.error("Failed to save");
    }
  };

  const safeSet = useCallback(
    <T,>(setter: React.Dispatch<React.SetStateAction<T>>) =>
      (value: T) => {
        if (!canManage) return;
        setter(value);
      },
    [canManage],
  );

  return (
    <div className="flex flex-col">
      <p className="text-sm text-slate-500 mb-6">
        Set the passenger count thresholds that distinguish FIT (individual)
        from GIT (group) bookings.
      </p>

      <div className="space-y-3 mb-6">
        {[
          {
            emoji: "👤",
            label: "FIT",
            sublabel: "Foreign Independent Traveller",
            min: fitMin,
            setMin: safeSet(setFitMin),
            max: fitMax,
            setMax: safeSet(setFitMax),
            desc: fitDesc,
            setDesc: safeSet(setFitDesc),
            hasMax: true,
          },
          {
            emoji: "👥",
            label: "GIT",
            sublabel: "Group Inclusive Tour",
            min: gitMin,
            setMin: safeSet(setGitMin),
            max: null as number | null,
            setMax: null as any,
            desc: gitDesc,
            setDesc: safeSet(setGitDesc),
            hasMax: false,
          },
        ].map(
          ({
            emoji,
            label,
            sublabel,
            min,
            setMin,
            max,
            setMax,
            desc,
            setDesc,
            hasMax,
          }) => (
            <div
              key={label}
              className="bg-white rounded-lg border border-slate-200 px-5 py-4"
            >
              <div className="flex items-center gap-2 mb-4">
                <span className="text-base">{emoji}</span>
                <p className="text-sm font-semibold text-slate-800">{label}</p>
                <span className="text-sm text-slate-400">— {sublabel}</span>
              </div>
              <div className="flex items-end gap-4 flex-wrap">
                <div>
                  <p className="text-xs text-slate-500 font-medium mb-1.5">
                    Min Pax
                  </p>
                  <Input
                    type="number"
                    value={min}
                    onChange={(e) => setMin(Number(e.target.value))}
                    className="w-24 h-9 text-sm border-slate-200"
                  />
                </div>
                {hasMax && (
                  <>
                    <span className="text-slate-300 pb-2 text-lg">–</span>
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1.5">
                        Max Pax
                      </p>
                      <Input
                        type="number"
                        value={max ?? ""}
                        onChange={(e) => setMax(Number(e.target.value))}
                        className="w-24 h-9 text-sm border-slate-200"
                      />
                    </div>
                  </>
                )}
                {!hasMax && (
                  <span className="text-slate-400 text-sm pb-2">and above</span>
                )}
                <div className="flex-1 min-w-[200px]">
                  <p className="text-xs text-slate-500 font-medium mb-1.5">
                    Description
                  </p>
                  <Input
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    placeholder="e.g. 1–5 passengers"
                    className="h-9 text-sm border-slate-200"
                  />
                </div>
              </div>
            </div>
          ),
        )}
      </div>

      <div className="flex justify-end">
        <Can permissions={["settings.manage"]}>
          <Button
            onClick={handleSave}
            disabled={upsert.isPending}
            className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
          >
            {upsert.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              "Save Changes"
            )}
          </Button>
        </Can>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function InventorySetupPage() {
  const canManage = usePermission("settings.manage");
  const [activeTab, setActiveTab] = useState<TabId>("vendor-categories");

  const vendorCats = useVendorCategories();
  const createVC = useCreateVendorCategory();
  const deleteVC = useDeleteVendorCategory();

  const roomTypes = useRoomTypes();
  const createRT = useCreateRoomType();
  const deleteRT = useDeleteRoomType();

  const vehicleTypes = useVehicleTypes();
  const createVT = useCreateVehicleType();
  const deleteVT = useDeleteVehicleType();

  const permitTypes = usePermitTypes();
  const createPT = useCreatePermitType();
  const deletePT = useDeletePermitType();

  const productTypes = useProductTypes();
  const createProd = useCreateProductType();
  const deleteProd = useDeleteProductType();

  const renderTab = () => {
    switch (activeTab) {
      case "vendor-categories":
        return <VendorCategoriesTab />;
      case "room-types":
        return (
          <SimpleList
            title="Room Types"
            description="Define room configurations used across accommodation services."
            items={roomTypes.data ?? []}
            isLoading={roomTypes.isLoading}
            onCreate={async (n) => {
              if (!canManage) return;
              await createRT.mutateAsync(n);
              toast.success("Added");
            }}
            onDelete={async (id) => {
              if (!canManage) return;
              await deleteRT.mutateAsync(id);
              toast.success("Deleted");
            }}
          />
        );
      case "vehicle-types":
        return (
          <SimpleList
            title="Vehicle Types"
            description="Set vehicle options available for ground transport services."
            items={vehicleTypes.data ?? []}
            isLoading={vehicleTypes.isLoading}
            onCreate={async (n) => {
              if (!canManage) return;
              await createVT.mutateAsync(n);
              toast.success("Added");
            }}
            onDelete={async (id) => {
              if (!canManage) return;
              await deleteVT.mutateAsync(id);
              toast.success("Deleted");
            }}
          />
        );
      case "permit-types":
        return (
          <SimpleList
            title="Permit Types"
            description="Manage permit categories required for trek and expedition products."
            items={permitTypes.data ?? []}
            isLoading={permitTypes.isLoading}
            onCreate={async (n) => {
              if (!canManage) return;
              await createPT.mutateAsync(n);
              toast.success("Added");
            }}
            onDelete={async (id) => {
              if (!canManage) return;
              await deletePT.mutateAsync(id);
              toast.success("Deleted");
            }}
          />
        );
      case "product-types":
        return (
          <SimpleList
            title="Product Types"
            description="Define the high-level product categories used in itinerary building."
            items={productTypes.data ?? []}
            isLoading={productTypes.isLoading}
            onCreate={async (n) => {
              if (!canManage) return;
              await createProd.mutateAsync(n);
              toast.success("Added");
            }}
            onDelete={async (id) => {
              if (!canManage) return;
              await deleteProd.mutateAsync(id);
              toast.success("Deleted");
            }}
          />
        );
      case "meal-plan-codes":
        return <MealPlanTab />;
      case "destination-codes":
        return <DestinationCodesTab />;
      case "world-area-codes":
        return <WorldAreaCodesTab />;
      case "season-definitions":
        return <SeasonTab />;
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

          {/* Page header */}
          <div className="flex items-start justify-between mb-5">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Inventory & Vendor Setup
              </h1>
              <p className="text-sm text-slate-400 mt-0.5">
                Section 2.6 · Master lists for all modules
              </p>
            </div>
            <Can permissions={["settings.manage"]}>
              <Button className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold px-5 h-10 flex items-center gap-2">
                Save All <ChevronDown className="w-4 h-4" />
              </Button>
            </Can>
          </div>

          {/* Alert banner */}
          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
              <X className="w-3 h-3 text-[#5a87d0]" />
            </div>
            <p className="text-sm text-[#2d5fa0]">
              Changes in these master lists are referenced in M1, M3, M4, and
              will reflect system-wide.
            </p>
          </div>

          {/* Main card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">

            {/* Underline tabs */}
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

            {/* Tab body */}
            <div className="p-6">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-base">
                  {activeTab === "season-definitions"
                    ? "🌿"
                    : activeTab === "meal-plan-codes"
                      ? "🍽️"
                      : activeTab === "destination-codes"
                        ? "🌍"
                        : activeTab === "world-area-codes"
                          ? "🌐"
                          : activeTab === "passenger-types"
                            ? "👥"
                            : activeTab === "vendor-categories"
                              ? "🏷️"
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