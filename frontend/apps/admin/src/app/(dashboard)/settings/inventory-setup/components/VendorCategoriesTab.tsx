"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { Tag, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useVendorCategories,
  useCreateVendorCategory,
  useDeleteVendorCategory,
} from "@/lib/api/inventory";
import { TabPage, EmptyState } from "./UIPrimitives";

const CATEGORY_ICON_MAP: Record<string, string> = {
  hotel: "H", lodge: "H", resort: "H",
  transport: "T", transfer: "T", bus: "T",
  airline: "A", air: "A", flight: "A",
  guide: "G", staff: "G", trekking: "G",
  dmc: "D", receptive: "D",
  activity: "X", adventure: "X",
  permit: "P",
  cruise: "C", boat: "C",
  train: "R", rail: "R",
  food: "F", catering: "F", restaurant: "F",
  car: "V", vehicle: "V",
};

function getCategoryInitial(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, val] of Object.entries(CATEGORY_ICON_MAP)) {
    if (lower.includes(key)) return val;
  }
  return name.charAt(0).toUpperCase();
}

const CATEGORY_COLORS = [
  "bg-blue-50 text-blue-600 border-blue-100",
  "bg-violet-50 text-violet-600 border-violet-100",
  "bg-emerald-50 text-emerald-600 border-emerald-100",
  "bg-amber-50 text-amber-600 border-amber-100",
  "bg-rose-50 text-rose-600 border-rose-100",
  "bg-cyan-50 text-cyan-600 border-cyan-100",
  "bg-indigo-50 text-indigo-600 border-indigo-100",
  "bg-orange-50 text-orange-600 border-orange-100",
];

export function VendorCategoriesTab() {
  const canManageA = usePermission("inventory.lookups.vendorCategories.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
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
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  return (
    <TabPage
      title="Vendor Categories"
      description="Categorise your suppliers — hotels, guides, transport, and more."
    >
      {/* Add input */}
      <div className="flex gap-2">
        <Input
          placeholder="Category label (e.g. Rafting Operator)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
        />
        <Can permissions={["inventory.lookups.vendorCategories.manage", "settings.manage"]}>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={pending || !newName.trim()}
            className="h-9 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
          >
            {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Add"}
          </Button>
        </Can>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Tag} message="No vendor categories yet" hint="Add your first category above." />
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {items.map((item, idx) => {
            const colorCls = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
            return (
              <div
                key={item.id}
                className="relative group bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex items-center gap-3 hover:border-slate-300 transition-colors"
              >
                <div
                  className={cn(
                    "w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0",
                    colorCls,
                  )}
                >
                  {getCategoryInitial(item.name)}
                </div>
                <p className="text-sm font-medium text-slate-700 truncate flex-1">
                  {item.name}
                </p>
                <Can permissions={["inventory.lookups.vendorCategories.manage", "settings.manage"]}>
                  <button
                    onClick={() =>
                      remove.mutateAsync(item.id).catch(() =>
                        toast.error("Failed to delete"),
                      )
                    }
                    className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded-md text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </Can>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <span className="text-xs text-slate-400">
          {items.length} {items.length === 1 ? "category" : "categories"} configured
        </span>
      </div>
    </TabPage>
  );
}