"use client";

import React, { useCallback, useRef } from "react";
import { GripVertical, X, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import { usePermission } from "@/hooks/use-permission";
import { toast } from "sonner";
import type { NamedItem } from "@/lib/api/inventory";

// ── Field wrapper ─────────────────────────────────────────────────────────────
export function Field({
  label,
  children,
  required,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

// ── Section heading ────────────────────────────────────────────────────────────
export function SectionHeading({
  icon: Icon,
  label,
}: {
  icon: React.ElementType;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <Icon className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
        {label}
      </span>
    </div>
  );
}

// ── Drawer backdrop + shell ────────────────────────────────────────────────────
export function DrawerShell({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-40"
        onClick={onClose}
      />
      <div className="fixed inset-y-0 right-0 w-full max-w-[480px] bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200">
        {children}
      </div>
    </>
  );
}

// ── Drawer header ─────────────────────────────────────────────────────────────
export function DrawerHeader({
  icon: Icon,
  title,
  subtitle,
  onClose,
}: {
  icon: React.ElementType;
  title: string;
  subtitle?: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center gap-3.5 px-6 py-5 border-b border-slate-100 shrink-0">
      <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
        <Icon className="w-4.5 h-4.5 text-slate-600" strokeWidth={1.75} />
      </div>
      <div className="flex-1 min-w-0">
        <h2 className="text-[15px] font-semibold text-slate-900 leading-tight tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>
        )}
      </div>
      <button
        onClick={onClose}
        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

// ── Drawer footer ─────────────────────────────────────────────────────────────
export function DrawerFooter({
  onClose,
  onSubmit,
  pending,
  disabled,
  submitLabel,
  managePermission = "settings.manage",
}: {
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  disabled?: boolean;
  submitLabel: string;
  /** Permission required to submit — defaults to the legacy blanket "settings.manage". */
  managePermission?: string;
}) {
  return (
    <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0 bg-slate-50/60">
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        className="h-9 px-4 text-slate-500 hover:text-slate-700 font-medium"
      >
        Cancel
      </Button>
      <Can permissions={[managePermission]}>
        <Button
          size="sm"
          onClick={onSubmit}
          disabled={pending || disabled}
          className="h-9 px-6 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg"
        >
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" />}
          {submitLabel}
        </Button>
      </Can>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────
export function EmptyState({
  icon: Icon,
  message,
  hint,
}: {
  icon: React.ElementType;
  message: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center py-14 gap-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
      <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
        <Icon className="w-5 h-5 text-slate-400" strokeWidth={1.5} />
      </div>
      <p className="text-sm font-medium text-slate-500">{message}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

// ── Drag-and-drop reorder hook ────────────────────────────────────────────────
export function useDragOrder<T extends { id: string }>(
  items: T[],
  onReorder: (reordered: T[]) => void,
) {
  const dragId = useRef<string | null>(null);
  const onDragStart = useCallback((id: string) => { dragId.current = id; }, []);
  const onDrop = useCallback((targetId: string) => {
    if (!dragId.current || dragId.current === targetId) return;
    const from = items.findIndex((i) => i.id === dragId.current);
    const to   = items.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
    dragId.current = null;
  }, [items, onReorder]);
  return { onDragStart, onDrop };
}

// ── DraggableSimpleList ────────────────────────────────────────────────────────
interface DraggableSimpleListProps {
  title: string;
  description?: string;
  items: NamedItem[];
  isLoading: boolean;
  emptyIcon: React.ElementType;
  onCreate: (name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
  addPlaceholder?: string;
  /** Permission required to add/reorder/delete — defaults to the legacy blanket "settings.manage". */
  managePermission?: string;
}

export function DraggableSimpleList({
  title,
  description,
  items,
  isLoading,
  emptyIcon: EmptyIcon,
  onCreate,
  onDelete,
  onReorder,
  addPlaceholder,
  managePermission = "settings.manage",
}: DraggableSimpleListProps) {
  // Blanket "settings.manage" always works (super_admin etc.) in addition to
  // whatever granular tab permission was passed in — checking the granular
  // permission alone would lock out anyone who only has "settings.manage".
  const canManageA = usePermission(managePermission);
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageA || canManageFromSettings;
  const [newName, setNewName] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [localItems, setLocalItems] = React.useState<NamedItem[] | null>(null);
  const displayItems = localItems ?? items;

  const handleAdd = async () => {
    if (!canManage || !newName.trim()) return;
    setPending(true);
    try {
      await onCreate(newName.trim());
      setNewName("");
      setLocalItems(null);
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : "Failed to add");
    } finally {
      setPending(false);
    }
  };

  const handleReorder = useCallback(async (reordered: NamedItem[]) => {
    setLocalItems(reordered);
    try {
      await onReorder(reordered.map((i) => i.id));
    } catch {
      setLocalItems(null);
      toast.error("Failed to save order");
    }
  }, [onReorder]);

  const { onDragStart, onDrop } = useDragOrder(displayItems, handleReorder);

  return (
    <div className="flex flex-col gap-4">
      {description && (
        <p className="text-sm text-slate-500 leading-relaxed">{description}</p>
      )}

      {/* Add input */}
      <div className="flex gap-2">
        <Input
          placeholder={addPlaceholder ?? `Add ${title.toLowerCase()}…`}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          className="h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
        />
        <Can permissions={[managePermission]}>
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
        {isLoading ? (
          <div className="flex justify-center py-10 bg-white">
            <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          </div>
        ) : displayItems.length === 0 ? (
          <EmptyState icon={EmptyIcon} message={`No ${title.toLowerCase()} defined yet`} />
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
                  "flex items-center gap-3 px-4 py-3 bg-white group transition-colors",
                  canManage && "cursor-grab active:cursor-grabbing hover:bg-slate-50",
                )}
              >
                {canManage && (
                  <GripVertical className="w-4 h-4 text-slate-300 shrink-0 group-hover:text-slate-400 transition-colors" />
                )}
                <span className="flex-1 text-sm text-slate-700 font-medium">{item.name}</span>
                <Can permissions={[managePermission]}>
                  <button
                    onClick={() => onDelete(item.id).catch(() => toast.error("Failed to delete"))}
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
    </div>
  );
}

// ── Tab page wrapper ──────────────────────────────────────────────────────────
export function TabPage({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">{title}</h2>
          <p className="text-sm text-slate-400 mt-0.5 leading-relaxed">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

// ── Input class constants ─────────────────────────────────────────────────────
export const inputCls =
  "h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white disabled:opacity-50 rounded-lg";
export const textareaCls =
  "text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white px-3 py-2 resize-none disabled:opacity-50 focus:outline-none focus:ring-1 focus:ring-slate-300 w-full";
export const selectCls =
  "h-9 text-sm border border-slate-200 rounded-lg bg-slate-50 px-3 focus:outline-none focus:ring-1 focus:ring-slate-300 disabled:opacity-50 w-full";