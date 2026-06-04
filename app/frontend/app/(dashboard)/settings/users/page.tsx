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

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRowData | null>(null);

  const [resetTarget, setResetTarget] = useState<UserRowData | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // ── Data ───────────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/users`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) {
        const body = await res.json();
        // FIX: the backend wraps every response in { success, statusCode, data, timestamp }
        // setUsers(await res.json()) was setting users to the envelope object, not the array.
        // Unwrap: if the response has a `data` array use it, otherwise fall back to the body itself.
        const rows: UserRowData[] = Array.isArray(body)
          ? body
          : Array.isArray(body?.data)
            ? body.data
            : [];
        setUsers(rows);
      }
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
      permissions={["users.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view users" />
        </div>
      }
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-5">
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

            <Can permissions={["users.manage"]}>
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
      </div>
    </Can>
  );
}