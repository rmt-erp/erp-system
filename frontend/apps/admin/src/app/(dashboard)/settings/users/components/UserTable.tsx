"use client";

import { Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { UserTableRow, type UserRowData } from "./UserTableRow";

const COLUMNS = [
  "User",
  "Email",
  "Role",
  "Department",
  "Last Login",
  "Status",
  "Actions",
];

interface UserTableProps {
  users: UserRowData[];
  loading: boolean;
  search: string;
  onSearchChange: (v: string) => void;
  onEdit: (user: UserRowData) => void;
  onResetPassword: (user: UserRowData) => void;
  onSetPassword: (user: UserRowData) => void;
  onToggleStatus: (user: UserRowData, nextActive: boolean) => void;
  statusUpdatingId?: string | null;
  onDelete: (user: UserRowData) => void;
}

export function UserTable({
  users,
  loading,
  search,
  onSearchChange,
  onEdit,
  onResetPassword,
  onSetPassword,
  onToggleStatus,
  statusUpdatingId,
  onDelete,
}: UserTableProps) {
  const filtered = users.filter(
    (u) =>
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      `${u.firstName} ${u.lastName}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  const activeCount = users.filter((u) => u.isActive).length;

  return (
    <div className="surface-panel overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Users className="h-4 w-4 text-muted-foreground" />
          System Users — <span className="font-bold">{activeCount} Active</span>
        </div>

        {/* Search */}
        <div className="relative max-w-xs w-full">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search users..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-8 pl-8 text-sm bg-background"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/20">
              {COLUMNS.map((col) => (
                <th
                  key={col}
                  className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-sm text-muted-foreground"
                >
                  <div className="flex items-center justify-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-foreground" />
                    Loading users...
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-sm text-muted-foreground"
                >
                  No users found
                </td>
              </tr>
            ) : (
              filtered.map((user) => (
                <UserTableRow
                  key={user.id}
                  user={user}
                  onEdit={onEdit}
                  onResetPassword={onResetPassword}
                  onSetPassword={onSetPassword}
                  onToggleStatus={onToggleStatus}
                  statusUpdatingId={statusUpdatingId}
                  onDelete={onDelete}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}