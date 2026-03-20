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
import { type UserRowData } from "./components/UserTableRow";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";

function getToken() {
  return document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRowData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Add / Edit dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRowData | null>(null);

  // Reset password confirm
  const [resetTarget, setResetTarget] = useState<UserRowData | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // ── Data ───────────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/users`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) setUsers(await res.json());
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
      await fetch(`${API_URL}/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` },
      });
    } catch (e) {
      console.error("Reset failed:", e);
    } finally {
      setIsResetting(false);
      setResetTarget(null);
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
      .map((row) => row.map((v) => `"${v}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute("download", "users.csv");
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Can
      permissions={["settings.view", "users.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view user management" />
        </div>
      }
    >
      <div className="flex max-w-5xl flex-col gap-6">
        {/* ── Page header ───────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Users
            </h1>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Section 2.4a</span>
              <span className="h-1 w-1 rounded-full bg-muted-foreground/40" />
              <span>Active system users</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Can permissions={["settings.manage", "users.create"]}>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={handleExport}
              >
                <Download className="h-3.5 w-3.5" />
                Export Users
              </Button>
            </Can>

            <Can permissions={["settings.manage", "users.create"]}>
              <Button
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={openCreate}
              >
                <Plus className="h-3.5 w-3.5" /> Add User
              </Button>
            </Can>
          </div>
        </div>

        {/* ── User table ────────────────────────────────────────────────────── */}
        <UserTable
          users={users}
          loading={loading}
          search={search}
          onSearchChange={setSearch}
          onEdit={openEdit}
          onResetPassword={setResetTarget}
        />
      </div>

      {/* ── Add / Edit dialog ──────────────────────────────────────────────── */}
      <Can permissions={["settings.manage", "users.create"]}>
        <Dialog
          open={dialogOpen}
          onOpenChange={(open) => !open && closeDialog()}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                {editingUser ? "Edit User" : "Invite User"}
              </DialogTitle>
            </DialogHeader>
            <UserForm
              user={editingUser}
              onClose={closeDialog}
              onSave={handleSaved}
            />
          </DialogContent>
        </Dialog>
      </Can>

      {/* ── Reset password confirm ─────────────────────────────────────────── */}
      <ConfirmDialog
        open={Boolean(resetTarget)}
        variant="warning"
        title="Reset password?"
        description={
          resetTarget
            ? `A reset link will be sent to ${resetTarget.email}. They will need to set a new password.`
            : undefined
        }
        confirmLabel="Send Reset Link"
        cancelLabel="Cancel"
        isLoading={isResetting}
        onConfirm={handleResetConfirmed}
        onCancel={() => setResetTarget(null)}
      />
    </Can>
  );
}
