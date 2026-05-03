"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { Loader2, X, ChevronRight, Car, Activity } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useVehicleTypes,
  useCreateVehicleType,
  useDeleteVehicleType,
  useActivities,
  useCreateActivity,
  useDeleteActivity,
  useUpdateActivity,
} from "@/lib/api/inventory";
import { TabPage, EmptyState } from "./UIPrimitives";

// ── Vehicle Types ─────────────────────────────────────────────────────────────
export function VehicleTypesTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useVehicleTypes();
  const create = useCreateVehicleType();
  const remove = useDeleteVehicleType();
  const [newName, setNewName] = useState("");
  const [newMarkup, setNewMarkup] = useState("0");
  const [newMinCap, setNewMinCap] = useState("");
  const [newMaxCap, setNewMaxCap] = useState("");
  const [pending, setPending] = useState(false);

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({
        name: newName.trim(),
        markupPercentage: parseFloat(newMarkup) || 0,
        minCapacity: newMinCap ? parseInt(newMinCap) : undefined,
        maxCapacity: newMaxCap ? parseInt(newMaxCap) : undefined,
      });
      setNewName("");
      setNewMarkup("0");
      setNewMinCap("");
      setNewMaxCap("");
      toast.success("Vehicle type added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setPending(false);
    }
  };

  return (
    <TabPage
      title="Vehicle Types"
      description="Set vehicle options available for ground transport services."
    >
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        {/* Column headers */}
        <div className="grid grid-cols-[1fr_100px_72px_72px_44px] gap-2 items-center px-4 py-2.5 bg-slate-50 border-b border-slate-200">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Vehicle Name</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Multiplier</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Min cap.</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Max cap.</span>
          <span />
        </div>

        {/* Add row */}
        <div className="grid grid-cols-[1fr_100px_72px_72px_44px] gap-2 items-center px-4 py-3 bg-white border-b border-slate-100">
          <Input
            placeholder="e.g. Toyota Hiace"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
          />
          <Input
            type="number"
            min={0}
            placeholder="1.0"
            value={newMarkup}
            onChange={(e) => setNewMarkup(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Input
            type="number"
            min={1}
            placeholder="—"
            value={newMinCap}
            onChange={(e) => setNewMinCap(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Input
            type="number"
            min={1}
            placeholder="—"
            value={newMaxCap}
            onChange={(e) => setNewMaxCap(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Can permissions={["settings.manage"]}>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={pending || !newName.trim()}
              className="h-9 w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg px-0"
            >
              {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Add"}
            </Button>
          </Can>
        </div>

        {/* Rows */}
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <Car className="w-8 h-8 text-slate-200" strokeWidth={1.5} />
            <p className="text-sm text-slate-400">No vehicle types defined yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[1fr_100px_72px_72px_44px] gap-2 items-center px-4 py-3 bg-white group hover:bg-slate-50 transition-colors"
              >
                <span className="text-sm text-slate-700 font-medium">{item.name}</span>
                <span className="text-sm text-slate-500 tabular-nums">{item.markupPercentage}</span>
                <span className="text-sm text-slate-500 tabular-nums">{item.minCapacity ?? "—"}</span>
                <span className="text-sm text-slate-500 tabular-nums">{item.maxCapacity ?? "—"}</span>
                <div className="flex items-center justify-end">
                  <Can permissions={["settings.manage"]}>
                    <button
                      onClick={() => remove.mutateAsync(item.id).catch(() => toast.error("Failed"))}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </Can>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </TabPage>
  );
}

// ── Activities ────────────────────────────────────────────────────────────────
export function ActivityTab() {
  const canManage = usePermission("settings.manage");
  const { data: items = [], isLoading } = useActivities();
  const create = useCreateActivity();
  const remove = useDeleteActivity();
  const update = useUpdateActivity();
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [pending, setPending] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({
        productName: newName.trim(),
        description: newDesc.trim() || undefined,
      });
      setNewName("");
      setNewDesc("");
      toast.success("Activity added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setPending(false);
    }
  };

  const handleUpdate = async (id: string) => {
    if (!canManage || !editName.trim()) return;
    try {
      await update.mutateAsync({
        id,
        productName: editName.trim(),
        description: editDesc.trim() || undefined,
      });
      setEditId(null);
      toast.success("Activity updated");
    } catch {
      toast.error("Failed to update");
    }
  };

  return (
    <TabPage
      title="Activities"
      description="Define activities available as products — e.g. White Water Rafting, Bungee Jumping, City Tour."
    >
      {/* Add form */}
      <div className="flex gap-2">
        <Input
          placeholder="Activity name (e.g. White Water Rafting)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg flex-1"
        />
        <Input
          placeholder="Description (optional)"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg w-48 shrink-0"
        />
        <Can permissions={["settings.manage"]}>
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

      {/* List */}
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Activity} message="No activities defined yet" />
      ) : (
        <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
          {items.map((item) => (
            <div
              key={item.id}
              className="bg-white group hover:bg-slate-50 transition-colors"
            >
              {editId === item.id ? (
                <div className="flex items-center gap-2 px-4 py-3">
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-8 text-sm border-slate-200 flex-1 rounded-lg"
                    placeholder="Activity name"
                    autoFocus
                  />
                  <Input
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="h-8 text-sm border-slate-200 w-40 rounded-lg"
                    placeholder="Description"
                  />
                  <Button
                    size="sm"
                    onClick={() => handleUpdate(item.id)}
                    className="h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs rounded-lg"
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditId(null)}
                    className="h-8 px-3 text-slate-500 text-xs rounded-lg"
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                    <Activity className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700">{item.productName}</p>
                    {item.description && (
                      <p className="text-xs text-slate-400 truncate">{item.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <Can permissions={["settings.manage"]}>
                      <button
                        onClick={() => {
                          setEditId(item.id);
                          setEditName(item.productName);
                          setEditDesc(item.description ?? "");
                        }}
                        className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                      >
                        <ChevronRight className="w-3 h-3" /> Edit
                      </button>
                      <button
                        onClick={() =>
                          remove
                            .mutateAsync(item.id)
                            .then(() => toast.success("Deleted"))
                            .catch(() => toast.error("Failed"))
                        }
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </Can>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </TabPage>
  );
}