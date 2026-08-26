// components/roles-matrix.tsx
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  useRoles,
  usePermissionsByModule,
  useSaveBulkPermissionDelta,
  useCreateRole,
  useDeleteRole,
  Permission,
} from "@/lib/api/roles";
import { usePermission } from "@/hooks/use-permission";
import { apiClient } from "@/lib/api/client";
import { toast } from "sonner";
import {
  Search,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Plus,
  Trash2,
  Lock,
  Loader2,
  Check,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Role {
  id: string;
  name: string;
  displayName: string;
  description: string;
  isSystem: boolean;
  permissions: Permission[];
  usersCount?: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const slugify = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "_")
    .replace(/^-+|-+$/g, "");

const initials = (name: string) =>
  (name || "")
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

// The ONLY role that can never be edited or deleted in the UI. Every other
// role — including roles seeded on startup (role.isSystem === true) such as
// "admin" — is now a normal, manageable role: its permissions can be toggled
// in the matrix and it can be deleted by a super admin.
const isRoleLocked = (role: Role) => role.name === "super_admin";

const ROLE_COLORS: Record<
  string,
  { bg: string; text: string; border: string }
> = {
  super_admin: {
    bg: "bg-violet-100 dark:bg-violet-900/40",
    text: "text-violet-700 dark:text-violet-300",
    border: "border-violet-300 dark:border-violet-700",
  },
  admin: {
    bg: "bg-blue-100 dark:bg-blue-900/40",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-300 dark:border-blue-700",
  },
  operations_manager: {
    bg: "bg-sky-100 dark:bg-sky-900/40",
    text: "text-sky-700 dark:text-sky-300",
    border: "border-sky-300 dark:border-sky-700",
  },
  finance_manager: {
    bg: "bg-emerald-100 dark:bg-emerald-900/40",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-300 dark:border-emerald-700",
  },
  sales_manager: {
    bg: "bg-amber-100 dark:bg-amber-900/40",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-300 dark:border-amber-700",
  },
  guide_coordinator: {
    bg: "bg-teal-100 dark:bg-teal-900/40",
    text: "text-teal-700 dark:text-teal-300",
    border: "border-teal-300 dark:border-teal-700",
  },
  sales_agent: {
    bg: "bg-orange-100 dark:bg-orange-900/40",
    text: "text-orange-700 dark:text-orange-300",
    border: "border-orange-300 dark:border-orange-700",
  },
  accountant: {
    bg: "bg-rose-100 dark:bg-rose-900/40",
    text: "text-rose-700 dark:text-rose-300",
    border: "border-rose-300 dark:border-rose-700",
  },
  read_only: {
    bg: "bg-slate-100 dark:bg-slate-800/60",
    text: "text-slate-600 dark:text-slate-300",
    border: "border-slate-300 dark:border-slate-600",
  },
  agent: {
    bg: "bg-indigo-100 dark:bg-indigo-900/40",
    text: "text-indigo-700 dark:text-indigo-300",
    border: "border-indigo-300 dark:border-indigo-700",
  },
};

const getRoleColor = (name: string) =>
  ROLE_COLORS[name] ?? {
    bg: "bg-muted",
    text: "text-muted-foreground",
    border: "border-border",
  };

// ── Component ─────────────────────────────────────────────────────────────────

export default function RolesMatrixPremium() {
  const {
    data: rolesData,
    isLoading: loadingRoles,
    refetch: refetchRoles,
  } = useRoles();
  const roles: Role[] = (rolesData as unknown as Role[]) || [];
  const { data: permissionsByModule = {}, isLoading: loadingPerms } =
    usePermissionsByModule();
  const saveBulkPermissionDelta = useSaveBulkPermissionDelta();
  const createRole = useCreateRole();
  const deleteRole = useDeleteRole();
  const canManageFromRole = usePermission("roles.manage");
  const canManageFromSettings = usePermission("settings.manage");
  const canManage = canManageFromRole || canManageFromSettings;

  const [localMatrix, setLocalMatrix] = useState<Record<string, Set<string>>>(
    {},
  );
  const [isDirty, setIsDirty] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    new Set(),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newRole, setNewRole] = useState({ displayName: "", description: "" });
  const [isSaving, setIsSaving] = useState(false);

  const buildMatrix = useCallback((roleList: Role[]) => {
    const m: Record<string, Set<string>> = {};
    roleList.forEach((r) => {
      m[r.id] = new Set((r.permissions ?? []).map((p) => p.id));
    });
    return m;
  }, []);

  useEffect(() => {
    if (roles.length > 0) {
      setLocalMatrix(buildMatrix(roles));
      setExpandedModules(new Set(Object.keys(permissionsByModule).slice(0, 3)));
    }
  }, [roles, permissionsByModule, buildMatrix]);

  const allModules = Object.keys(permissionsByModule);

  // ── Toggle handlers ───────────────────────────────────────────────────────

  const togglePermission = (role: Role, permId: string) => {
    if (!canManage || isRoleLocked(role)) return;
    setLocalMatrix((prev) => {
      const set = new Set(prev[role.id] ?? []);
      set.has(permId) ? set.delete(permId) : set.add(permId);
      return { ...prev, [role.id]: set };
    });
    setIsDirty(true);
  };

  const toggleModule = (role: Role, perms: Permission[]) => {
    if (!canManage || isRoleLocked(role)) return;
    setLocalMatrix((prev) => {
      const set = new Set(prev[role.id] ?? []);
      const ids = perms.map((p) => p.id);
      const allOn = ids.every((id) => set.has(id));
      allOn
        ? ids.forEach((id) => set.delete(id))
        : ids.forEach((id) => set.add(id));
      return { ...prev, [role.id]: set };
    });
    setIsDirty(true);
  };

  const getModuleState = (
    roleId: string,
    perms: Permission[],
  ): boolean | "indeterminate" => {
    const set = localMatrix[roleId];
    if (!set) return false;
    const count = perms.filter((p) => set.has(p.id)).length;
    if (count === 0) return false;
    if (count === perms.length) return true;
    return "indeterminate";
  };

  const toggleModuleExpand = (module: string) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      next.has(module) ? next.delete(module) : next.add(module);
      return next;
    });
  };

  // ── Save ──────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!isDirty || isSaving) return;
    setIsSaving(true);
    const toastId = toast.loading("Saving permissions…");

    try {
      const changedRoles = roles.filter((role) => {
        if (isRoleLocked(role)) return false;
        const original = new Set((role.permissions ?? []).map((p) => p.id));
        const current = localMatrix[role.id] ?? new Set<string>();
        if (original.size !== current.size) return true;
        for (const id of Array.from(original)) {
          if (!current.has(id)) return true;
        }
        return false;
      });

      if (changedRoles.length === 0) {
        setIsDirty(false);
        toast.dismiss(toastId);
        toast.info("No changes to save");
        return;
      }

      // system roles are saved through the bulk permission-delta endpoint.
      // custom roles still use PATCH /roles/:id with permissionIds.
      const systemRoles = changedRoles.filter((r) => r.isSystem);
      const customRoles = changedRoles.filter((r) => !r.isSystem);
      let systemSaveResult: { message?: string } | null = null;

      if (systemRoles.length > 0) {
        systemSaveResult = await saveBulkPermissionDelta.mutateAsync(
          systemRoles.map((role) => {
            const original = new Set(
              (role.permissions ?? []).map((permission) => permission.id),
            );
            const current = localMatrix[role.id] ?? new Set<string>();

            const permissionIdsToAdd: string[] = [];
            const permissionIdsToRemove: string[] = [];

            for (const permissionId of current) {
              if (!original.has(permissionId)) {
                permissionIdsToAdd.push(permissionId);
              }
            }

            for (const permissionId of original) {
              if (!current.has(permissionId)) {
                permissionIdsToRemove.push(permissionId);
              }
            }

            return {
              roleId: role.id,
              delta: {
                permissionIdsToAdd,
                permissionIdsToRemove,
              },
            };
          }),
        );
      }

      const requests: Promise<any>[] = [];
      if (customRoles.length > 0) {
        requests.push(
          ...customRoles.map((role) =>
            apiClient.patch(`/roles/${role.id}`, {
              permissionIds: Array.from(
                localMatrix[role.id] ?? new Set<string>(),
              ),
            }),
          ),
        );
      }

      await Promise.all(requests);

      setIsDirty(false);
      toast.dismiss(toastId);
      toast.success(
        systemSaveResult?.message ??
          `Saved ${changedRoles.length} role${changedRoles.length > 1 ? "s" : ""}`,
      );
      refetchRoles();
    } catch (err) {
      console.error("[RolesMatrix] save error:", err);
      toast.dismiss(toastId);
      toast.error(
        err instanceof Error ? err.message : "Failed to save permissions",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setLocalMatrix(buildMatrix(roles));
    setIsDirty(false);
    toast.info("Changes discarded");
  };

  // ── Create / Delete ───────────────────────────────────────────────────────

  const handleCreateRole = async () => {
    if (!newRole.displayName.trim()) return;
    try {
      await createRole.mutateAsync({
        displayName: newRole.displayName.trim(),
        name: slugify(newRole.displayName),
        description: newRole.description.trim(),
      });
      setIsCreateOpen(false);
      setNewRole({ displayName: "", description: "" });
      toast.success("Role created");
      refetchRoles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create role");
    }
  };

  const handleDeleteRole = async (role: Role) => {
    const userCount = role.usersCount ?? 0;
    const warning =
      userCount > 0
        ? `Delete "${role.displayName}"? ${userCount} user${userCount === 1 ? "" : "s"} currently ${userCount === 1 ? "has" : "have"} this role — ${userCount === 1 ? "they" : "they"} will be removed from it and notified by email that their access has changed. This cannot be undone.`
        : `Delete "${role.displayName}"? This cannot be undone.`;

    if (!confirm(warning)) return;

    try {
      const result = await deleteRole.mutateAsync(role.id);
      const usersAffected = (result as any)?.usersAffected ?? 0;
      toast.success(
        usersAffected > 0
          ? `"${role.displayName}" deleted — ${usersAffected} user${usersAffected === 1 ? "" : "s"} removed from it and notified`
          : `"${role.displayName}" deleted`,
      );
      refetchRoles();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete role");
    }
  };

  // ── Filtered permissions ──────────────────────────────────────────────────

  const filteredPermissions = useMemo(() => {
    if (!searchQuery.trim()) return permissionsByModule;
    const q = searchQuery.toLowerCase();
    const out: Record<string, Permission[]> = {};
    Object.entries(permissionsByModule).forEach(([mod, perms]) => {
      const matches = (perms as Permission[]).filter(
        (p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q),
      );
      if (matches.length) out[mod] = matches;
    });
    return out;
  }, [permissionsByModule, searchQuery]);

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loadingRoles || loadingPerms) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading matrix…</p>
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex flex-col gap-5 pb-24">
        {/* ── Page Header ──────────────────────────────────────────────────── */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Access Control
            </p>
            <h1 className="text-xl font-bold text-foreground mt-0.5">
              Roles &amp; Permissions
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {canManage && (
              <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-sm font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Role
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[380px]">
                  <DialogHeader>
                    <DialogTitle>Create New Role</DialogTitle>
                  </DialogHeader>
                  <div className="py-2 space-y-4">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="r-name"
                        className="text-xs font-semibold tracking-wider uppercase text-muted-foreground"
                      >
                        Role Name *
                      </Label>
                      <Input
                        id="r-name"
                        placeholder="e.g. Content Manager"
                        value={newRole.displayName}
                        onChange={(e) =>
                          setNewRole({
                            ...newRole,
                            displayName: e.target.value,
                          })
                        }
                        onKeyDown={(e) =>
                          e.key === "Enter" && handleCreateRole()
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="r-desc"
                        className="text-xs font-semibold tracking-wider uppercase text-muted-foreground"
                      >
                        Description
                      </Label>
                      <Input
                        id="r-desc"
                        placeholder="What can this role do?"
                        value={newRole.description}
                        onChange={(e) =>
                          setNewRole({
                            ...newRole,
                            description: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsCreateOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleCreateRole}
                      disabled={
                        !newRole.displayName.trim() || createRole.isPending
                      }
                    >
                      {createRole.isPending && (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                      )}
                      Create Role
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}

            {isDirty && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-8 gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Discard
              </Button>
            )}

            <Button
              size="sm"
              onClick={handleSave}
              disabled={!isDirty || isSaving}
              className="h-8 gap-1.5 text-sm font-medium"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {isSaving ? "Saving…" : "Save Changes"}
            </Button>
          </div>
        </div>

        {/* ── Matrix Card ───────────────────────────────────────────────────── */}
        <div className="overflow-hidden border shadow-sm rounded-xl border-border bg-card">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border bg-muted/20">
            <Search className="w-4 h-4 text-muted-foreground/50 shrink-0" />
            <Input
              placeholder="Search permissions…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 h-8 text-sm bg-transparent border-none shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpandedModules(new Set(allModules))}
                className="h-7 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Expand all
              </Button>
              <span className="text-sm text-muted-foreground/30">|</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpandedModules(new Set())}
                className="h-7 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Collapse all
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
              <TableHeader>
                <TableRow className="border-b-2 border-border hover:bg-transparent">
                  <TableHead
                    className="sticky left-0 z-30 align-middle border-r bg-card border-border"
                    style={{ width: 300, minWidth: 300 }}
                  >
                    <div className="flex items-center gap-2.5 px-4 py-3">
                      <div className="flex items-center justify-center rounded-lg h-7 w-7 shrink-0 bg-primary/10">
                        <ShieldCheck className="w-4 h-4 text-primary" />
                      </div>
                      <span className="text-sm font-semibold text-foreground">
                        Permissions
                      </span>
                    </div>
                  </TableHead>

                  {roles.map((role) => {
                    const color = getRoleColor(role.name);
                    const locked = isRoleLocked(role);
                    return (
                      <TableHead
                        key={role.id}
                        className="align-top border-r border-border/50 last:border-r-0"
                        style={{ width: 140, minWidth: 140 }}
                      >
                        <div className="flex flex-col items-center gap-2 px-2 py-3">
                          <div
                            className={cn(
                              "h-9 w-9 shrink-0 rounded-full border-2 flex items-center justify-center text-[11px] font-bold",
                              color.bg,
                              color.text,
                              color.border,
                            )}
                          >
                            {initials(role.displayName || role.name)}
                          </div>

                          <p className="text-[12px] font-semibold text-foreground text-center leading-snug break-words hyphens-auto w-full px-1">
                            {role.displayName || role.name}
                          </p>

                          {role.isSystem && (
                            <Badge
                              variant="secondary"
                              className={cn(
                                "text-[10px] font-semibold h-4 px-1.5 shrink-0",
                                locked &&
                                  "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
                              )}
                            >
                              {locked ? "Locked" : "System"}
                            </Badge>
                          )}

                          {!locked &&
                            (canManage ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() => handleDeleteRole(role)}
                                    className="flex items-center justify-center w-5 h-5 transition-colors rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom">
                                  {(role.usersCount ?? 0) > 0
                                    ? `Delete role (${role.usersCount} user${role.usersCount === 1 ? "" : "s"} will be removed from it)`
                                    : "Delete role"}
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <div className="w-5 h-5" />
                            ))}
                        </div>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>

              <TableBody>
                {Object.entries(filteredPermissions).map(([module, perms]) => {
                  const isExpanded = expandedModules.has(module);
                  const moduleName = module
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, (c) => c.toUpperCase());

                  return (
                    <React.Fragment key={module}>
                      {/* Module header row */}
                      <TableRow className="transition-colors bg-muted/30 hover:bg-muted/40 border-y border-border/60">
                        <TableCell
                          className="sticky left-0 z-20 p-0 border-r bg-muted/30 border-border/60"
                          style={{ width: 260, minWidth: 260 }}
                        >
                          <button
                            onClick={() => toggleModuleExpand(module)}
                            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left group"
                          >
                            <div
                              className={cn(
                                "flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors",
                                isExpanded
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted-foreground/15 text-muted-foreground group-hover:bg-muted-foreground/25",
                              )}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </div>
                            <span className="text-[11px] font-bold uppercase tracking-widest text-foreground">
                              {moduleName}
                            </span>
                            <span className="ml-auto text-[11px] font-medium text-muted-foreground tabular-nums bg-muted px-1.5 py-0.5 rounded">
                              {perms.length}
                            </span>
                          </button>
                        </TableCell>

                        {roles.map((role) => {
                          const locked = isRoleLocked(role);
                          const state = getModuleState(
                            role.id,
                            perms as Permission[],
                          );
                          return (
                            <TableCell
                              key={role.id}
                              className="border-r border-border/40 last:border-r-0 py-2.5"
                              style={{ width: 140 }}
                            >
                              <div className="flex justify-center">
                                {locked ? (
                                  <div className="flex items-center justify-center w-5 h-5 rounded bg-violet-100 dark:bg-violet-900/30">
                                    <Lock className="w-3 h-3 text-violet-600 dark:text-violet-400" />
                                  </div>
                                ) : (
                                  <Checkbox
                                    checked={
                                      state === "indeterminate"
                                        ? "indeterminate"
                                        : state
                                    }
                                    onCheckedChange={() =>
                                      toggleModule(role, perms as Permission[])
                                    }
                                    disabled={!canManage}
                                    className="w-4 h-4"
                                  />
                                )}
                              </div>
                            </TableCell>
                          );
                        })}
                      </TableRow>

                      {/* Individual permission rows */}
                      {isExpanded &&
                        (perms as Permission[]).map((perm, idx) => (
                          <TableRow
                            key={perm.id}
                            className={cn(
                              "hover:bg-muted/10 transition-colors",
                              idx < perms.length - 1
                                ? "border-b border-border/30"
                                : "border-b border-border/20",
                            )}
                          >
                            <TableCell
                              className="sticky left-0 z-10 py-3 pl-12 pr-4 border-r bg-card/95 backdrop-blur-sm border-border/50"
                              style={{ width: 260, minWidth: 260 }}
                            >
                              <p className="text-sm font-medium leading-snug text-foreground">
                                {perm.displayName}
                              </p>
                              <p className="text-[10px] font-mono text-muted-foreground/60 mt-0.5">
                                {perm.name}
                              </p>
                            </TableCell>

                            {roles.map((role) => {
                              const locked = isRoleLocked(role);
                              const checked =
                                localMatrix[role.id]?.has(perm.id) ?? false;
                              return (
                                <TableCell
                                  key={role.id}
                                  className="py-3 border-r border-border/30 last:border-r-0"
                                  style={{ width: 140 }}
                                >
                                  <div className="flex justify-center">
                                    {locked ? (
                                      <div className="flex items-center justify-center rounded-full shadow-sm h-7 w-7 bg-primary shadow-primary/20">
                                        <Check className="h-3.5 w-3.5 text-primary-foreground stroke-[3]" />
                                      </div>
                                    ) : (
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              togglePermission(role, perm.id)
                                            }
                                            disabled={!canManage}
                                            aria-label={`${checked ? "Revoke" : "Grant"} ${perm.displayName} for ${role.displayName}`}
                                            className={cn(
                                              "h-7 w-7 rounded-full border-2 flex items-center justify-center transition-all duration-100",
                                              checked
                                                ? "bg-primary border-primary shadow-sm shadow-primary/20"
                                                : "border-border/60 bg-background hover:border-primary/40 hover:bg-primary/5",
                                              !canManage &&
                                                "opacity-40 cursor-not-allowed pointer-events-none",
                                            )}
                                          >
                                            <Check
                                              className={cn(
                                                "h-3.5 w-3.5 stroke-[3] transition-opacity duration-100",
                                                checked
                                                  ? "text-primary-foreground opacity-100"
                                                  : "opacity-0",
                                              )}
                                            />
                                          </button>
                                        </TooltipTrigger>
                                        {canManage && (
                                          <TooltipContent
                                            side="top"
                                            className="text-xs"
                                          >
                                            {checked ? "Revoke" : "Grant"} ·{" "}
                                            <span className="font-semibold">
                                              {role.displayName}
                                            </span>
                                          </TooltipContent>
                                        )}
                                      </Tooltip>
                                    )}
                                  </div>
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        ))}
                    </React.Fragment>
                  );
                })}

                {Object.keys(filteredPermissions).length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={roles.length + 1}
                      className="py-16 text-center"
                    >
                      <p className="text-sm text-muted-foreground">
                        No permissions match &ldquo;{searchQuery}&rdquo;
                      </p>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* ── Floating unsaved bar ─────────────────────────────────────────── */}
        {isDirty && (
          <div className="fixed z-50 -translate-x-1/2 bottom-6 left-1/2">
            <div className="flex items-center gap-3 rounded-xl border border-border bg-card/95 backdrop-blur-sm px-4 py-2.5 shadow-lg shadow-black/10">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-sm font-medium text-foreground whitespace-nowrap">
                Unsaved changes
              </span>
              <div className="flex items-center gap-1.5 ml-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleReset}
                  className="px-3 text-xs font-medium h-7"
                >
                  Discard
                </Button>
                <Button
                  size="sm"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="h-7 px-3 text-xs font-medium gap-1.5"
                >
                  {isSaving ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Save className="w-3 h-3" />
                  )}
                  {isSaving ? "Saving…" : "Save"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}