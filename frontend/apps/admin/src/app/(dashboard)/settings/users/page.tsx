"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-model";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { Download, Plus } from "lucide-react";

import { UserTable } from "./components/UserTable";
import { UserForm } from "./components/UserForm";
import { SetPasswordDialog } from "./components/SetUserPasswordDialog";
import { type UserRowData } from "./components/UserTableRow";
import { apiClient } from "@/lib/api/client";
import { useToast } from "@/hooks/use-toast";

export default function UsersPage() {
  const { toast } = useToast();
  const [users, setUsers] = useState<UserRowData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRowData | null>(null);

  const [resetTarget, setResetTarget] = useState<UserRowData | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // Super admin: set a password directly (SetPasswordDialog owns the form + API call).
  const [passwordTarget, setPasswordTarget] = useState<UserRowData | null>(null);

  // Enable / disable. Disabling asks for confirmation first; enabling is instant.
  const [disableTarget, setDisableTarget] = useState<UserRowData | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<UserRowData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // ── Data ───────────────────────────────────────────────────────────────────
  // apiClient's response interceptor already unwraps the backend's
  // { success, statusCode, data, timestamp } envelope, so `data` is the
  // plain users array — no manual unwrapping needed here.
  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await apiClient.get("/users");
      setUsers(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to fetch users:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const openEdit = (user: UserRowData) => {
    setEditingUser(user);
    setDialogOpen(true);
  };
  const openCreate = () => {
    setEditingUser(null);
    setDialogOpen(true);
  };
  const closeDialog = () => {
    setDialogOpen(false);
    setEditingUser(null);
  };
  const handleSaved = () => {
    fetchUsers();
    closeDialog();
  };

  const handleResetConfirmed = async () => {
    if (!resetTarget) return;
    setIsResetting(true);
    try {
      await apiClient.post(`/users/${resetTarget.id}/reset-password`);
      toast({
        title: "Reset link sent",
        description: `A password reset link was emailed to ${resetTarget.email}.`,
      });
    } catch (e) {
      console.error("Reset failed:", e);
      toast({
        title: "Couldn't send reset link",
        description: e instanceof Error ? e.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsResetting(false);
      setResetTarget(null);
    }
  };

  const updateStatus = async (user: UserRowData, isActive: boolean) => {
    setStatusUpdatingId(user.id);
    try {
      await apiClient.patch(`/users/${user.id}/status`, { isActive });
      toast({
        title: isActive ? "User enabled" : "User disabled",
        description: isActive
          ? `${user.firstName} ${user.lastName} can sign in again.`
          : `${user.firstName} ${user.lastName} can no longer sign in.`,
      });
      await fetchUsers();
    } catch (e) {
      console.error("Status change failed:", e);
      toast({
        title: isActive ? "Couldn't enable user" : "Couldn't disable user",
        description: e instanceof Error ? e.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setStatusUpdatingId(null);
      setDisableTarget(null);
    }
  };

  const handleToggleStatus = (user: UserRowData, nextActive: boolean) => {
    if (nextActive) {
      void updateStatus(user, true);
    } else {
      setDisableTarget(user); // confirm before locking someone out
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await apiClient.delete(`/users/${deleteTarget.id}`);
      setDeleteTarget(null);
      fetchUsers();
    } catch (e) {
      // e.g. the backend blocks deleting a super_admin user
      setDeleteError(e instanceof Error ? e.message : "Failed to delete user");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExport = () => {
    const header = ["Name", "Email", "Roles", "Status"];
    const body = users.map((u) => [
      `${u.firstName} ${u.lastName}`,
      u.email,
      u.userRoles.map((ur) => ur.role.displayName).join("; "),
      u.isActive ? "Active" : "Inactive",
    ]);
    const csv = [header, ...body]
      .map((row) => row.map((cell) => `"${cell}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "users.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Can
      permissions={["users.view", "settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view users" />
        </div>
      }
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              System Users
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Manage user accounts, roles and access
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="gap-2 text-xs h-9"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </Button>

            <Can permissions={["users.manage", "settings.manage"]}>
              <Button
                size="sm"
                onClick={openCreate}
                className="gap-2 h-9 bg-[#1e3a5f] hover:bg-[#162d4a] text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add User
              </Button>
            </Can>
          </div>
        </div>

        {/* Table */}
        <UserTable
          users={users}
          loading={loading}
          search={search}
          onSearchChange={setSearch}
          onEdit={openEdit}
          onResetPassword={setResetTarget}
          onSetPassword={setPasswordTarget}
          onToggleStatus={handleToggleStatus}
          statusUpdatingId={statusUpdatingId}
          onDelete={(u) => {
            setDeleteError("");
            setDeleteTarget(u);
          }}
        />

        {/* Add / Edit Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {editingUser ? "Edit User" : "Add New User"}
              </DialogTitle>
            </DialogHeader>
            <UserForm
              user={editingUser}
              onSave={handleSaved}   // ✅ correct
              onClose={closeDialog}
            />
          </DialogContent>
        </Dialog>

        {/* Reset password confirm */}
        {resetTarget && (
          <ConfirmDialog
            open={!!resetTarget}
            title="Reset Password"
            description={`Send a password reset link to ${resetTarget.email}?`}
            confirmLabel={isResetting ? "Sending…" : "Send Reset Link"}
            onConfirm={handleResetConfirmed}
            onCancel={() => setResetTarget(null)}
          />
        )}

        {/* Set password directly (super admin) */}
        <SetPasswordDialog
          user={passwordTarget}
          onClose={() => setPasswordTarget(null)}
        />

        {/* Disable user confirm */}
        {disableTarget && (
          <ConfirmDialog
            open={!!disableTarget}
            title="Disable User"
            description={`Disable ${disableTarget.firstName} ${disableTarget.lastName} (${disableTarget.email})? They will be signed out and won't be able to log in until you enable them again. Their data is kept.`}
            variant="warning"
            confirmLabel={statusUpdatingId ? "Disabling…" : "Disable User"}
            isLoading={!!statusUpdatingId}
            onConfirm={() => updateStatus(disableTarget, false)}
            onCancel={() => setDisableTarget(null)}
          />
        )}

        {/* Delete user confirm */}
        {deleteTarget && (
          <ConfirmDialog
            open={!!deleteTarget}
            title="Delete User"
            description={
              deleteError ||
              `Delete ${deleteTarget.firstName} ${deleteTarget.lastName} (${deleteTarget.email})? The user will be moved to Trash, where they can be restored.`
            }
            variant="danger"
            confirmLabel={isDeleting ? "Deleting…" : "Delete User"}
            isLoading={isDeleting}
            onConfirm={handleDeleteConfirmed}
            onCancel={() => {
              setDeleteTarget(null);
              setDeleteError("");
            }}
          />
        )}
      </div>
    </Can>
  );
}