'use client';
import { GripVertical, X, Loader2, Users, Bed, Pencil, Check } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useRoomTypes, useCreateRoomType, useDeleteRoomType, useUpdateRoomType,
  type RoomType,
} from "@/lib/api/inventory";
import { useCallback, useState } from "react";
import { usePermission } from "@/hooks/use-permission";
import { EmptyState, TabPage, useDragOrder } from "./UIPrimitives";
import { Input } from "@/components/ui/input";
import { Can } from "@/components/can";
import { Button } from "@/components/ui/button";

export function RoomTypesTab() {
  const canManageA = usePermission("inventory.lookups.roomTypes.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const { data: items = [], isLoading } = useRoomTypes();
  const create = useCreateRoomType();
  const remove = useDeleteRoomType();
  const update = useUpdateRoomType();

  const [newName, setNewName] = useState("");
  const [newCapacity, setNewCapacity] = useState<string>("");
  const [pending, setPending] = useState(false);
  const [localItems, setLocalItems] = useState<RoomType[] | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCapacity, setEditCapacity] = useState<string>("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const displayItems = localItems ?? items;

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await create.mutateAsync({
        name: newName.trim(),
        capacity: newCapacity !== "" ? Number(newCapacity) : null,
      });
      setNewName("");
      setNewCapacity("");
      setLocalItems(null);
      toast.success("Room type added");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  const startEdit = (item: RoomType) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditCapacity(item.capacity != null ? String(item.capacity) : "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
    setEditCapacity("");
  };

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return;
    setSavingId(id);
    try {
      await update.mutateAsync({
        id,
        name: editName.trim(),
        capacity: editCapacity !== "" ? Number(editCapacity) : null,
      });
      setEditingId(null);
      toast.success("Room type updated");
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSavingId(null);
    }
  };

  const handleReorder = useCallback(async (reordered: RoomType[]) => {
    setLocalItems(reordered);
    try {
      await Promise.all(
        reordered.map((item, idx) => update.mutateAsync({ id: item.id, sortOrder: idx }))
      );
    } catch {
      setLocalItems(null);
      toast.error("Failed to save order");
    }
  }, [update]);

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <TabPage
      title="Room Types"
      description="Define room configurations used across accommodation services."
    >
      {/* Add row */}
      <div className="flex gap-2">
        <Input
          placeholder="e.g. Deluxe Double, Twin Sharing…"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 flex-1 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg"
        />
        <Input
          type="number"
          placeholder="Capacity"
          value={newCapacity}
          min={1}
          onChange={(e) => setNewCapacity(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 w-28 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-lg shrink-0"
        />
        <Can permissions={["inventory.lookups.roomTypes.manage", "settings.manage"]}>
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
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="grid grid-cols-[16px_1fr_120px_64px] gap-3 items-center px-4 py-2 bg-slate-50 border-b border-slate-200">
          <span />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Name</span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Capacity</span>
          <span />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <EmptyState icon={Bed} message="No room types defined yet" hint="Add your first room type above" />
        ) : (
          <div className="divide-y divide-slate-100">
            {displayItems.map((item) => {
              const isEditing = editingId === item.id;
              const isSaving  = savingId === item.id;

              return (
                <div
                  key={item.id}
                  draggable={canManage && !isEditing}
                  onDragStart={() => !isEditing && onDragStart(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDrop(item.id)}
                  className={cn(
                    "grid grid-cols-[16px_1fr_120px_64px] gap-3 items-center px-4 py-2.5 bg-white group transition-colors",
                    canManage && !isEditing && "cursor-grab active:cursor-grabbing hover:bg-slate-50",
                    isEditing && "bg-slate-50/80",
                  )}
                >
                  {/* Drag handle */}
                  {canManage && !isEditing ? (
                    <GripVertical className="w-4 h-4 text-slate-300 group-hover:text-slate-400 transition-colors shrink-0" />
                  ) : (
                    <span />
                  )}

                  {/* Name */}
                  {isEditing ? (
                    <Input
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEdit(item.id);
                        if (e.key === "Escape") cancelEdit();
                      }}
                      className="h-8 text-sm border-slate-300 bg-white rounded-lg"
                    />
                  ) : (
                    <span className="text-sm text-slate-700 font-medium truncate">{item.name}</span>
                  )}

                  {/* Capacity */}
                  {isEditing ? (
                    <Input
                      type="number"
                      placeholder="Capacity"
                      value={editCapacity}
                      min={1}
                      onChange={(e) => setEditCapacity(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEdit(item.id);
                        if (e.key === "Escape") cancelEdit();
                      }}
                      className="h-8 text-sm border-slate-300 bg-white rounded-lg"
                    />
                  ) : (
                    <span className="text-sm text-slate-500">
                      {item.capacity != null ? (
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {item.capacity}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </span>
                  )}

                  {/* Actions */}
                  <Can permissions={["inventory.lookups.roomTypes.manage", "settings.manage"]}>
                    <div className="flex items-center justify-end gap-1">
                      {isEditing ? (
                        <>
                          <button
                            onClick={() => saveEdit(item.id)}
                            disabled={isSaving || !editName.trim()}
                            className="w-7 h-7 flex items-center justify-center text-white bg-slate-900 hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-40"
                          >
                            {isSaving
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <Check className="w-3.5 h-3.5" />
                            }
                          </button>
                          <button
                            onClick={cancelEdit}
                            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => startEdit(item)}
                            className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => remove.mutate(item.id)}
                            className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </Can>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {displayItems.length > 0 && (
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <GripVertical className="w-3 h-3" />
          Drag rows to reorder · Click <Pencil className="w-3 h-3 inline" /> to edit
        </p>
      )}
    </TabPage>
  );
}