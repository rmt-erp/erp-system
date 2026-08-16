"use client";

import React, { useState, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, X, GripVertical, Package, Save } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useMealPlans, useCreateMealPlan, useDeleteMealPlan, useUpdateMealPlan,
  usePassengerThresholds, useUpsertPassengerThreshold,
  usePackageBases, useCreatePackageBasis, useDeletePackageBasis, useUpdatePackageBasis,
  type MealPlanCode,
  type PackageBasis,
} from "@/lib/api/inventory";
import { TabPage, EmptyState, useDragOrder } from "./UIPrimitives";

// ── Meal Plan Codes ──────────────────────────────────────────────────────────
export function MealPlanTab() {
  const canManageA = usePermission("inventory.lookups.mealPlans.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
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
      toast.success("Meal plan added");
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
    <TabPage
      title="Meal Plan Codes"
      description="Define meal plan codes used in accommodation packages and itinerary pricing."
    >
      {/* Add row */}
      <div className="flex gap-2">
        <Input
          placeholder="Code (e.g. BB)"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={10}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 w-28 text-sm font-mono border-slate-200 bg-slate-50 focus:bg-white rounded-lg shrink-0"
        />
        <Input
          placeholder="Label (e.g. Bed & Breakfast)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 flex-1 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
        />
        <Can permissions={["inventory.lookups.mealPlans.manage", "settings.manage"]}>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={!code || !name}
            className="h-9 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
          >
            Add
          </Button>
        </Can>
      </div>

      {/* List */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-[16px_80px_1fr_32px] gap-3 items-center px-4 py-2 bg-slate-50 border-b border-slate-200">
          <span />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Code</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Label</span>
          <span />
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <p className="text-sm text-slate-400">No meal plans defined yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayItems.map((item) => (
              <div
                key={item.id}
                draggable={canManage}
                onDragStart={() => onDragStart(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(item.id)}
                className={cn(
                  "grid grid-cols-[16px_80px_1fr_32px] gap-3 items-center px-4 py-3 bg-white group transition-colors",
                  canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50",
                )}
              >
                {canManage ? (
                  <GripVertical className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
                ) : (
                  <span />
                )}
                <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md w-fit">
                  {item.code}
                </span>
                <span className="text-sm text-slate-700">{item.name}</span>
                <Can permissions={["inventory.lookups.mealPlans.manage", "settings.manage"]}>
                  <button
                    onClick={() => remove.mutate(item.id)}
                    className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            ))}
          </div>
        )}
      </div>
    </TabPage>
  );
}

// ── Passenger Types ──────────────────────────────────────────────────────────
export function PassengerTypesTab() {
  const canManageA = usePermission("inventory.lookups.passengerTypes.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: thresholds = [] } = usePassengerThresholds();
  const upsert = useUpsertPassengerThreshold();
  const [fitMin, setFitMin] = useState(1);
  const [fitMax, setFitMax] = useState(5);
  const [fitDesc, setFitDesc] = useState("");
  const [gitMin, setGitMin] = useState(6);
  const [gitDesc, setGitDesc] = useState("");
  const [synced, setSynced] = useState(false);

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
      toast.success("Passenger thresholds saved");
    } catch {
      toast.error("Failed to save");
    }
  };

  const rows = [
    {
      key: "FIT",
      label: "FIT",
      sublabel: "Foreign Independent Traveller",
      min: fitMin, setMin: setFitMin,
      max: fitMax, setMax: setFitMax,
      desc: fitDesc, setDesc: setFitDesc,
      hasMax: true,
    },
    {
      key: "GIT",
      label: "GIT",
      sublabel: "Group Inclusive Tour",
      min: gitMin, setMin: setGitMin,
      max: null, setMax: null,
      desc: gitDesc, setDesc: setGitDesc,
      hasMax: false,
    },
  ] as const;

  return (
    <TabPage
      title="Passenger Types"
      description="Set the passenger count thresholds that distinguish FIT (individual) from GIT (group) bookings."
    >
      <div className="space-y-3">
        {rows.map(({ key, label, sublabel, min, setMin, max, setMax, desc, setDesc, hasMax }) => (
          <div key={key} className="bg-white rounded-xl border border-slate-200 px-5 py-4">
            <div className="flex items-baseline gap-2 mb-4">
              <span className="text-sm font-bold text-slate-800 font-mono">{label}</span>
              <span className="text-xs text-slate-400">— {sublabel}</span>
            </div>
            <div className="flex items-end gap-3 flex-wrap">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-1">Min Pax</label>
                <Input
                  type="number"
                  min={1}
                  value={min}
                  onChange={(e) => canManage && setMin(+e.target.value || 1)}
                  className="w-20 h-8 text-sm rounded-lg border-slate-200"
                  disabled={!canManage}
                />
              </div>
              {hasMax && setMax ? (
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-1">Max Pax</label>
                  <Input
                    type="number"
                    min={1}
                    value={max ?? ""}
                    onChange={(e) => canManage && setMax(+e.target.value || 1)}
                    className="w-20 h-8 text-sm rounded-lg border-slate-200"
                    disabled={!canManage}
                  />
                </div>
              ) : (
                <div className="self-end pb-1">
                  <span className="text-xs text-slate-400">No upper limit</span>
                </div>
              )}
              <div className="flex-1 min-w-[160px]">
                <label className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-1">Note</label>
                <Input
                  value={desc}
                  onChange={(e) => canManage && setDesc(e.target.value)}
                  placeholder="Optional note"
                  className="h-8 text-sm rounded-lg border-slate-200"
                  disabled={!canManage}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <Can permissions={["inventory.lookups.passengerTypes.manage", "settings.manage"]}>
        <div className="flex justify-end pt-1">
          <Button
            onClick={handleSave}
            disabled={upsert.isPending}
            className="h-9 px-6 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg gap-2"
          >
            {upsert.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Thresholds
          </Button>
        </div>
      </Can>
    </TabPage>
  );
}

// ── Package Bases ─────────────────────────────────────────────────────────────
export function PackageBasesTab() {
  const canManageA = usePermission("inventory.lookups.packageBases.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: bases = [], isLoading } = usePackageBases();
  const create = useCreatePackageBasis();
  const remove = useDeletePackageBasis();
  const update = useUpdatePackageBasis();

  const [name, setName] = useState("");
  const [paxSize, setPaxSize] = useState("");
  // "Is Group" toggle + its Min Pax Size field, for the add-row.
  const [isGroup, setIsGroup] = useState(false);
  const [minPaxSize, setMinPaxSize] = useState("");
  const [localItems, setLocalItems] = useState<PackageBasis[] | null>(null);
  // Per-row in-progress edits for the (optional) pax size field on existing items.
  const [paxEdits, setPaxEdits] = useState<Record<string, string>>({});
  // Per-row in-progress edits for the (optional) min pax size field on existing items.
  const [minPaxEdits, setMinPaxEdits] = useState<Record<string, string>>({});

  const displayItems = localItems ?? (bases as PackageBasis[]);

  const handleAdd = async () => {
    if (!canManage || !name.trim()) return;
    try {
      const trimmedPax = paxSize.trim();
      const trimmedMinPax = minPaxSize.trim();
      await create.mutateAsync({
        name: name.trim(),
        isGroup,
        ...(trimmedPax ? { paxSize: Number(trimmedPax) } : {}),
        ...(isGroup && trimmedMinPax ? { minPaxSize: Number(trimmedMinPax) } : {}),
      });
      setName("");
      setPaxSize("");
      setIsGroup(false);
      setMinPaxSize("");
      setLocalItems(null);
      toast.success("Added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    }
  };

  const handleReorder = useCallback(
    async (reordered: PackageBasis[]) => {
      setLocalItems(reordered);
      try {
        await Promise.all(
          reordered.map((item, idx) => update.mutateAsync({ id: item.id, sortOrder: idx })),
        );
      } catch {
        setLocalItems(null);
        toast.error("Failed to save order");
      }
    },
    [update],
  );

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  const getPaxValue = (item: PackageBasis) =>
    paxEdits[item.id] ?? (item.paxSize != null ? String(item.paxSize) : "");

  const savePaxSize = async (item: PackageBasis) => {
    if (!canManage || paxEdits[item.id] === undefined) return;
    const raw = paxEdits[item.id].trim();
    const current = item.paxSize != null ? String(item.paxSize) : "";
    if (raw === current) {
      setPaxEdits((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
      return;
    }
    if (raw !== "" && (!/^\d+$/.test(raw) || Number(raw) < 1)) {
      toast.error("Pax size must be a positive number");
      return;
    }
    const nextValue = raw === "" ? null : Number(raw);
    try {
      await update.mutateAsync({ id: item.id, paxSize: nextValue });
      toast.success("Pax size updated");
    } catch {
      toast.error("Failed to update pax size");
    } finally {
      setPaxEdits((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
    }
  };

  const getMinPaxValue = (item: PackageBasis) =>
    minPaxEdits[item.id] ?? (item.minPaxSize != null ? String(item.minPaxSize) : "");

  const saveMinPaxSize = async (item: PackageBasis) => {
    if (!canManage || minPaxEdits[item.id] === undefined) return;
    const raw = minPaxEdits[item.id].trim();
    const current = item.minPaxSize != null ? String(item.minPaxSize) : "";
    if (raw === current) {
      setMinPaxEdits((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
      return;
    }
    if (raw !== "" && (!/^\d+$/.test(raw) || Number(raw) < 1)) {
      toast.error("Min pax size must be a positive number");
      return;
    }
    const nextValue = raw === "" ? null : Number(raw);
    try {
      await update.mutateAsync({ id: item.id, minPaxSize: nextValue });
      toast.success("Min pax size updated");
    } catch {
      toast.error("Failed to update min pax size");
    } finally {
      setMinPaxEdits((prev) => { const next = { ...prev }; delete next[item.id]; return next; });
    }
  };

  // Flip an existing item's "Is Group" toggle. Turning it OFF also clears
  // that item's min pax size, since the field is only meaningful for groups.
  const toggleIsGroup = async (item: PackageBasis) => {
    if (!canManage) return;
    const nextIsGroup = !item.isGroup;
    try {
      await update.mutateAsync({
        id: item.id,
        isGroup: nextIsGroup,
        ...(nextIsGroup ? {} : { minPaxSize: null }),
      });
    } catch {
      toast.error("Failed to update");
    }
  };

  return (
    <TabPage
      title="Package Basis"
      description="Define the basis on which packages are priced — e.g. Per Person Twin Sharing, Per Group."
    >
      {/* Add row */}
      <div className="flex gap-2 items-center flex-wrap">
        <Input
          placeholder="e.g. Per Person Twin Sharing…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 flex-1 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg min-w-[180px]"
        />
        {/* Is Group toggle — when on, reveals the Min Pax Size field to its left. */}
        <div className="flex items-center gap-2 shrink-0">
          {isGroup && (
            <Input
              type="number"
              min={1}
              placeholder="Min pax size"
              value={minPaxSize}
              onChange={(e) => setMinPaxSize(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              className="h-9 w-32 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
            />
          )}
          <div className="flex items-center gap-1.5">
            <Switch checked={isGroup} onCheckedChange={setIsGroup} size="sm" />
            <span className="text-xs text-slate-500 whitespace-nowrap">Is Group</span>
          </div>
        </div>
        <Input
          type="number"
          min={1}
          placeholder="Pax size (optional)"
          value={paxSize}
          onChange={(e) => setPaxSize(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 w-40 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg shrink-0"
        />
        <Can permissions={["inventory.lookups.packageBases.manage", "settings.manage"]}>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={create.isPending || !name.trim()}
            className="h-9 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
          >
            {create.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Add"}
          </Button>
        </Can>
      </div>

      {/* List */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="grid grid-cols-[16px_1fr_120px_190px_32px] gap-3 items-center px-4 py-2 bg-slate-50 border-b border-slate-200">
          <span />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Name</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Group</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pax Size</span>
          <span />
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <EmptyState icon={Package} message="No package bases defined yet" />
        ) : (
          <div className="divide-y divide-slate-100">
            {displayItems.map((item) => (
              <div
                key={item.id}
                draggable={canManage}
                onDragStart={() => onDragStart(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(item.id)}
                className={cn(
                  "grid grid-cols-[16px_1fr_120px_190px_32px] gap-3 items-center px-4 py-3 bg-white group transition-colors",
                  canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50",
                )}
              >
                {canManage ? (
                  <GripVertical className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
                ) : (
                  <span />
                )}
                <span className="text-sm text-slate-700 font-medium">{item.name}</span>
                {/* Is Group toggle — when on, reveals this row's Min Pax Size field to its left. */}
                <div className="flex items-center gap-2">
                  {item.isGroup && (
                    <Input
                      type="number"
                      min={1}
                      placeholder="Min pax"
                      value={getMinPaxValue(item)}
                      onChange={(e) =>
                        setMinPaxEdits((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      onBlur={() => saveMinPaxSize(item)}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      disabled={!canManage}
                      className="h-8 w-24 text-sm rounded-lg border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  )}
                  <Switch
                    checked={!!item.isGroup}
                    onCheckedChange={() => toggleIsGroup(item)}
                    disabled={!canManage}
                    size="sm"
                  />
                </div>
                <Input
                  type="number"
                  min={1}
                  placeholder="Optional"
                  value={getPaxValue(item)}
                  onChange={(e) =>
                    setPaxEdits((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  onBlur={() => savePaxSize(item)}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  disabled={!canManage}
                  className="h-8 text-sm rounded-lg border-slate-200 bg-slate-50 focus:bg-white"
                />
                <Can permissions={["inventory.lookups.packageBases.manage", "settings.manage"]}>
                  <button
                    onClick={() => remove.mutate(item.id)}
                    className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            ))}
          </div>
        )}
      </div>

      {displayItems.length > 0 && (
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <GripVertical className="w-3 h-3" />
          Drag rows to reorder
        </p>
      )}
    </TabPage>
  );
}