"use client";

import { useState, useEffect } from "react";
import { Loader2, Pencil, Trash2, Plus, Building2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  useDepartments,
  useCreateDepartment,
  useUpdateDepartment,
  useDeleteDepartment,
} from "@/hooks/use-departments";
import { Department, CreateDepartmentDto } from "@/lib/api/departments";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

// ── Constants ─────────────────────────────────────────────────────────────────

const COLOR_SWATCHES = [
  "#2563eb", // blue
  "#7c3aed", // violet
  "#059669", // emerald
  "#d97706", // amber
  "#dc2626", // red
  "#0891b2", // cyan
  "#db2777", // pink
  "#64748b", // slate
];

const BLANK: CreateDepartmentDto = {
  name: "",
  code: "",
  description: null,
  color: COLOR_SWATCHES[0],
  isActive: true,
};

// ── Form dialog ───────────────────────────────────────────────────────────────

function DepartmentDialog({
  open,
  onClose,
  initial,
  isEdit,
  onSubmit,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  initial: CreateDepartmentDto;
  isEdit: boolean;
  onSubmit: (dto: CreateDepartmentDto) => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState<CreateDepartmentDto>(initial);
  const set = <K extends keyof CreateDepartmentDto>(
    k: K,
    v: CreateDepartmentDto[K],
  ) => setForm((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    if (open) setForm(initial);
  }, [open, initial]);

  const handleOpenChange = (o: boolean) => {
    if (!o) onClose();
  };

  const valid = form.name.trim().length > 0;

  return (
    <Can permissions={["settings.manage", "departments.manage"]}>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
              {isEdit ? "Edit Department" : "New Department"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Name */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Department Name
              </p>
              <Input
                placeholder="e.g. Accounts, Marketing"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                className="h-9 text-sm bg-slate-50 border-slate-200"
              />
            </div>

            {/* Code */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Code{" "}
                <span className="normal-case font-normal text-slate-400">
                  (optional — auto-generated from name if left blank)
                </span>
              </p>
              <Input
                placeholder="e.g. ACCOUNTS"
                value={form.code ?? ""}
                onChange={(e) => set("code", e.target.value.toUpperCase())}
                className="h-9 text-sm bg-slate-50 border-slate-200 font-mono"
              />
            </div>

            {/* Description */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Description{" "}
                <span className="normal-case font-normal text-slate-400">
                  (optional)
                </span>
              </p>
              <Input
                placeholder="What does this department handle?"
                value={form.description ?? ""}
                onChange={(e) => set("description", e.target.value || null)}
                className="h-9 text-sm bg-slate-50 border-slate-200"
              />
            </div>

            {/* Color */}
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Badge Color
              </p>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => set("color", c)}
                    className={cn(
                      "h-7 w-7 rounded-full border-2 transition-transform",
                      form.color === c
                        ? "border-slate-800 scale-110"
                        : "border-transparent hover:scale-105",
                    )}
                    style={{ backgroundColor: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            {/* Active toggle */}
            <div className="flex items-center gap-3 pt-1">
              <Switch
                checked={!!form.isActive}
                onCheckedChange={(v) => set("isActive", v)}
                className="data-[state=checked]:bg-[#1e3a5f]"
              />
              <p className="text-sm text-slate-700 font-medium">Active</p>
            </div>
          </div>

          <DialogFooter>
            <Can permissions={["settings.manage", "departments.manage"]}>
              <Button
                variant="outline"
                onClick={onClose}
                className="border-slate-200"
              >
                Cancel
              </Button>

              <Button
                onClick={() =>
                  onSubmit({
                    ...form,
                    code: form.code?.trim() ? form.code.trim() : undefined,
                  })
                }
                disabled={!valid || isPending}
                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white"
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                {isEdit ? "Save Changes" : "Create"}
              </Button>
            </Can>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}

// ── Delete confirm ────────────────────────────────────────────────────────────

function DeleteDialog({
  item,
  onClose,
  onConfirm,
  isPending,
}: {
  item: Department | null;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  return (
    <Can permissions={["settings.manage", "departments.manage"]}>
      <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
              Delete Department
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-500">
            Permanently delete{" "}
            <span className="font-semibold text-slate-700">"{item?.name}"</span>
            ? Users currently assigned to it will need to be reassigned
            first. This cannot be undone.
          </p>
          <DialogFooter>
            <Can permissions={["settings.manage", "departments.manage"]}>
              <Button
                variant="outline"
                onClick={onClose}
                className="border-slate-200"
              >
                Cancel
              </Button>

              <Button
                variant="destructive"
                onClick={onConfirm}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                Delete
              </Button>
            </Can>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}

// ── Department badge ──────────────────────────────────────────────────────────

function DepartmentBadge({ dept }: { dept: Department }) {
  const color = dept.color || "#64748b";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium"
      style={{
        backgroundColor: `${color}14`,
        borderColor: `${color}40`,
        color,
      }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {dept.code}
    </span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DepartmentsPage() {
  const { data: items = [], isLoading } = useDepartments();
  const create = useCreateDepartment();
  const update = useUpdateDepartment();
  const destroy = useDeleteDepartment();

  const [createOpen, setCreateOpen] = useState(false);
  const [editItem, setEditItem] = useState<Department | null>(null);
  const [deleteItem, setDeleteItem] = useState<Department | null>(null);

  return (
    <Can
      permissions={["settings.view", "departments.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view departments" />
        </div>
      }
    >
      <div className="min-h-screen bg-[#eef0f3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          {/* Header */}
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Departments
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Manage the departments users can belong to
              </p>
            </div>
            <Can permissions={["settings.manage", "departments.manage"]}>
              <Button
                onClick={() => setCreateOpen(true)}
                className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold h-10 px-5 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Department
              </Button>
            </Can>
          </div>

          {/* Info banner */}
          <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
            <Building2 className="w-4 h-4 mt-0.5 text-[#5a87d0] shrink-0" />
            <p className="text-sm text-[#2d5fa0]">
              Transport, Ticketing, Hotel and Permit are pre-generated for
              every account and can&apos;t be deleted (only renamed or
              deactivated). Add any additional departments your office
              needs — they&apos;ll immediately show up in the department
              dropdown on Settings → Users.
            </p>
          </div>

          {/* Table card */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="grid grid-cols-[1fr_140px_1fr_90px_80px] gap-4 px-6 py-3 bg-slate-50 border-b border-slate-200">
              {["Department", "Code", "Description", "Status", ""].map((h) => (
                <span
                  key={h}
                  className="text-xs font-semibold text-slate-500 uppercase tracking-wider"
                >
                  {h}
                </span>
              ))}
            </div>

            {isLoading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center py-16 gap-2">
                <p className="text-sm text-slate-400">
                  No departments yet — add one to get started.
                </p>
              </div>
            ) : (
              items.map((item, i) => (
                <div
                  key={item.id}
                  className={cn(
                    "grid grid-cols-[1fr_140px_1fr_90px_80px] gap-4 items-center px-6 py-3.5 hover:bg-slate-50/60 transition-colors group",
                    i < items.length - 1 && "border-b border-slate-100",
                    !item.isActive && "opacity-50",
                  )}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-sm text-slate-800 font-medium truncate">
                      {item.name}
                    </span>
                    {item.isDefault && (
                      <Lock
                        className="w-3 h-3 text-slate-400 shrink-0"
                        aria-label="Default department"
                      />
                    )}
                  </div>

                  <DepartmentBadge dept={item} />

                  <span className="text-sm text-slate-500 truncate">
                    {item.description || "—"}
                  </span>

                  <span
                    className={cn(
                      "text-xs font-semibold uppercase tracking-wider",
                      item.isActive ? "text-emerald-600" : "text-slate-400",
                    )}
                  >
                    {item.isActive ? "Active" : "Inactive"}
                  </span>

                  {/* Actions */}
                  <Can permissions={["settings.manage", "departments.manage"]}>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                      <button
                        onClick={() => setEditItem(item)}
                        className="p-1.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => !item.isDefault && setDeleteItem(item)}
                        disabled={item.isDefault}
                        title={
                          item.isDefault
                            ? "Default departments can't be deleted"
                            : "Delete"
                        }
                        className={cn(
                          "p-1.5 rounded transition-colors",
                          item.isDefault
                            ? "text-slate-200 cursor-not-allowed"
                            : "text-slate-300 hover:text-red-400 hover:bg-red-50",
                        )}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </Can>
                </div>
              ))
            )}

            {!isLoading && items.length > 0 && (
              <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/60">
                <span className="text-xs text-slate-400">
                  {items.length} department{items.length !== 1 ? "s" : ""}{" "}
                  total
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Create dialog */}
        <DepartmentDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          initial={BLANK}
          isEdit={false}
          onSubmit={async (dto) => {
            await create.mutateAsync(dto);
            setCreateOpen(false);
          }}
          isPending={create.isPending}
        />

        {/* Edit dialog */}
        <DepartmentDialog
          open={!!editItem}
          onClose={() => setEditItem(null)}
          initial={
            editItem
              ? {
                  name: editItem.name,
                  code: editItem.code,
                  description: editItem.description,
                  color: editItem.color,
                  isActive: editItem.isActive,
                }
              : BLANK
          }
          isEdit
          onSubmit={async (dto) => {
            if (!editItem) return;
            await update.mutateAsync({ id: editItem.id, dto });
            setEditItem(null);
          }}
          isPending={update.isPending}
        />

        {/* Delete dialog */}
        <DeleteDialog
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onConfirm={async () => {
            if (!deleteItem) return;
            await destroy.mutateAsync(deleteItem.id);
            setDeleteItem(null);
          }}
          isPending={destroy.isPending}
        />
      </div>
    </Can>
  );
}