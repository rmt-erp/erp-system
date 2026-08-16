"use client";

import React, { useState, useRef } from "react";
import { toast } from "sonner";
import { Loader2, X, ChevronRight, Car, Activity, GripVertical, Pencil, Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import {
  useVehicleTypes,
  useCreateVehicleType,
  useUpdateVehicleType,
  useDeleteVehicleType,
  useReorderVehicleTypes,
  useActivities,
  useCreateActivity,
  useDeleteActivity,
  useUpdateActivity,
  VehicleType,
} from "@/lib/api/inventory";
import { TabPage, EmptyState } from "./UIPrimitives";

// ── Vehicle Types ─────────────────────────────────────────────────────────────
export function VehicleTypesTab() {
  const canManageA = usePermission("inventory.lookups.vehicleTypes.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: serverItems = [], isLoading } = useVehicleTypes();
  const create  = useCreateVehicleType();
  const update  = useUpdateVehicleType();
  const remove  = useDeleteVehicleType();
  const reorder = useReorderVehicleTypes();

  const [newName,   setNewName]   = useState("");
  const [newMarkup, setNewMarkup] = useState("0");
  const [newMinCap, setNewMinCap] = useState("");
  const [newMaxCap, setNewMaxCap] = useState("");
  const [pending,   setPending]   = useState(false);

  // Inline edit state
  const [editId,      setEditId]      = useState<string | null>(null);
  const [editName,    setEditName]    = useState("");
  const [editMarkup,  setEditMarkup]  = useState("0");
  const [editMinCap,  setEditMinCap]  = useState("");
  const [editMaxCap,  setEditMaxCap]  = useState("");
  const [editPending, setEditPending] = useState(false);

  // During a drag we maintain a local ID order in a ref (no re-render needed
  // for the in-flight reorder — we update state only once on drop).
  // Between drags, displayItems comes straight from the server.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const draggedIdx = useRef<number | null>(null);

  const serverSorted = [...serverItems].sort((a, b) => a.sortOrder - b.sortOrder);
  const serverMap    = new Map(serverItems.map((i) => [i.id, i]));

  const displayItems: VehicleType[] = dragOrder
    ? (dragOrder.map((id) => serverMap.get(id)).filter(Boolean) as VehicleType[])
    : serverSorted;

  // ── Drag handlers ──────────────────────────────────────────────────────────
  function onDragStart(e: React.DragEvent, idx: number) {
    draggedIdx.current = idx;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setDragImage(e.currentTarget, 12, 12);
    // Initialise drag order from current display order
    setDragOrder(displayItems.map((i) => i.id));
  }

  function onDragOver(e: React.DragEvent, idx: number) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const from = draggedIdx.current;
    if (from === null || from === idx) return;

    setDragOrder((prev) => {
      const next = [...(prev ?? displayItems.map((i) => i.id))];
      const [id] = next.splice(from, 1);
      next.splice(idx, 0, id);
      draggedIdx.current = idx;
      return next;
    });
  }

  function onDragEnd() {
    draggedIdx.current = null;

    setDragOrder((current) => {
      if (!current) return null;
      const payload = current.map((id, i) => ({ id, sortOrder: i }));
      reorder.mutateAsync(payload).catch(() => {
        toast.error("Failed to save order");
        setDragOrder(null); // revert to server order
      });
      // Keep dragOrder until server responds and invalidates the query,
      // at which point we clear it so server order takes over cleanly.
      // We clear on next successful render after invalidation.
      return current;
    });
  }

  // Once server data has been refetched after a reorder, clear dragOrder
  // so we hand back control to server. We detect this by checking if the
  // server sortOrders now match the drag order (reorder succeeded).
  if (dragOrder !== null && !draggedIdx.current) {
    const serverOrderIds = serverSorted.map((i) => i.id).join(",");
    const dragOrderIds   = dragOrder.join(",");
    if (serverOrderIds === dragOrderIds) {
      // Server caught up — clear local drag state
      setDragOrder(null);
    }
  }

  // ── Add ────────────────────────────────────────────────────────────────────
  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({
        name:             newName.trim(),
        markupPercentage: parseFloat(newMarkup) || 0,
        minCapacity:      newMinCap ? parseInt(newMinCap) : undefined,
        maxCapacity:      newMaxCap ? parseInt(newMaxCap) : undefined,
      });
      setNewName(""); setNewMarkup("0"); setNewMinCap(""); setNewMaxCap("");
      toast.success("Vehicle type added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setPending(false);
    }
  };

  // ── Edit ───────────────────────────────────────────────────────────────────
  const startEdit = (item: VehicleType) => {
    setEditId(item.id);
    setEditName(item.name);
    setEditMarkup(String(item.markupPercentage ?? 0));
    setEditMinCap(item.minCapacity != null ? String(item.minCapacity) : "");
    setEditMaxCap(item.maxCapacity != null ? String(item.maxCapacity) : "");
  };

  const cancelEdit = () => setEditId(null);

  const handleUpdate = async (id: string) => {
    if (!canManage || !editName.trim()) return;
    setEditPending(true);
    try {
      await update.mutateAsync({
        id,
        name:             editName.trim(),
        markupPercentage: parseFloat(editMarkup) || 0,
        minCapacity:      editMinCap ? parseInt(editMinCap) : undefined,
        maxCapacity:      editMaxCap ? parseInt(editMaxCap) : undefined,
      });
      setEditId(null);
      toast.success("Vehicle type updated");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setEditPending(false);
    }
  };

  return (
    <TabPage
      title="Vehicle Types"
      description="Set vehicle options available for ground transport services. Drag to reorder."
    >
      <div className="rounded-xl border border-slate-200 overflow-hidden">

        {/* Column headers */}
        <div className="grid grid-cols-[28px_1fr_100px_72px_72px_68px] gap-2 items-center px-4 py-2.5 bg-slate-50 border-b border-slate-200">
          <span />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Vehicle Name</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Multiplier</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Min cap.</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Max cap.</span>
          <span />
        </div>

        {/* Add row */}
        <div className="grid grid-cols-[28px_1fr_100px_72px_72px_68px] gap-2 items-center px-4 py-3 bg-white border-b border-slate-100">
          <span />
          <Input
            placeholder="e.g. Toyota Hiace"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
          />
          <Input
            type="number" min={0} placeholder="1.0"
            value={newMarkup}
            onChange={(e) => setNewMarkup(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Input
            type="number" min={1} placeholder="—"
            value={newMinCap}
            onChange={(e) => setNewMinCap(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Input
            type="number" min={1} placeholder="—"
            value={newMaxCap}
            onChange={(e) => setNewMaxCap(e.target.value)}
            className="h-9 text-sm border-slate-200 bg-slate-50 rounded-lg"
          />
          <Can permissions={["inventory.lookups.vehicleTypes.manage", "settings.manage"]}>
            <Button
              size="sm" onClick={handleAdd}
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
        ) : displayItems.length === 0 ? (
          <div className="flex flex-col items-center py-10 bg-white gap-2">
            <Car className="w-8 h-8 text-slate-200" strokeWidth={1.5} />
            <p className="text-sm text-slate-400">No vehicle types defined yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayItems.map((item, idx) => {
              const isEditing = editId === item.id;

              if (isEditing) {
                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-[28px_1fr_100px_72px_72px_68px] gap-2 items-center px-4 py-3 bg-slate-50"
                  >
                    <span />
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleUpdate(item.id)}
                      className="h-9 text-sm border-slate-200 bg-white rounded-lg"
                      autoFocus
                    />
                    <Input
                      type="number" min={0}
                      value={editMarkup}
                      onChange={(e) => setEditMarkup(e.target.value)}
                      className="h-9 text-sm border-slate-200 bg-white rounded-lg"
                    />
                    <Input
                      type="number" min={1}
                      value={editMinCap}
                      onChange={(e) => setEditMinCap(e.target.value)}
                      className="h-9 text-sm border-slate-200 bg-white rounded-lg"
                    />
                    <Input
                      type="number" min={1}
                      value={editMaxCap}
                      onChange={(e) => setEditMaxCap(e.target.value)}
                      className="h-9 text-sm border-slate-200 bg-white rounded-lg"
                    />
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleUpdate(item.id)}
                        disabled={editPending || !editName.trim()}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-green-600 hover:bg-green-50 transition-colors disabled:opacity-50"
                      >
                        {editPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={cancelEdit}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-slate-500 hover:bg-slate-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  draggable={canManage}
                  onDragStart={(e) => onDragStart(e, idx)}
                  onDragOver={(e)  => onDragOver(e, idx)}
                  onDragEnd={onDragEnd}
                  className={cn(
                    "grid grid-cols-[28px_1fr_100px_72px_72px_68px] gap-2 items-center px-4 py-3 bg-white group hover:bg-slate-50 transition-colors select-none",
                    canManage && "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <div className="flex items-center justify-center text-slate-200 group-hover:text-slate-400 transition-colors">
                    <GripVertical className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-sm text-slate-700 font-medium">{item.name}</span>
                  <span className="text-sm text-slate-500 tabular-nums">{item.markupPercentage}</span>
                  <span className="text-sm text-slate-500 tabular-nums">{item.minCapacity ?? "—"}</span>
                  <span className="text-sm text-slate-500 tabular-nums">{item.maxCapacity ?? "—"}</span>
                  <div className="flex items-center justify-end gap-1">
                    <Can permissions={["inventory.lookups.vehicleTypes.manage", "settings.manage"]}>
                      <button
                        onClick={() => startEdit(item)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-slate-600 hover:bg-slate-100 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => remove.mutateAsync(item.id).catch(() => toast.error("Failed"))}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </Can>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </TabPage>
  );
}

// ── Activities ────────────────────────────────────────────────────────────────
export function ActivityTab() {
  const canManageA = usePermission("inventory.activities.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: items = [], isLoading } = useActivities();
  const create = useCreateActivity();
  const remove = useDeleteActivity();
  const update = useUpdateActivity();
  const [newName,  setNewName]  = useState("");
  const [newDesc,  setNewDesc]  = useState("");
  const [pending,  setPending]  = useState(false);
  const [editId,   setEditId]   = useState<string | null>(null);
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
      setNewName(""); setNewDesc("");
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
        <Can permissions={["inventory.activities.manage", "settings.manage"]}>
          <Button
            size="sm" onClick={handleAdd}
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
            <div key={item.id} className="bg-white group hover:bg-slate-50 transition-colors">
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
                    size="sm" onClick={() => handleUpdate(item.id)}
                    className="h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs rounded-lg"
                  >
                    Save
                  </Button>
                  <Button
                    size="sm" variant="ghost" onClick={() => setEditId(null)}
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
                    <Can permissions={["inventory.activities.manage", "settings.manage"]}>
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