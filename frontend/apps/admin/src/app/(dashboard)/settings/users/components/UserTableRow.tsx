"use client";

import { Can } from "@/components/can";
import { UserAvatar } from "./UserAvatar";
import { UserRoleBadge } from "./UserRoleBadge";
import { UserStatusBadge } from "./UserStatusBadge";
import { Button } from "@/components/ui/button";

export interface UserRole {
  role: { id: string; name: string; displayName: string };
}

export interface UserDepartment {
  id: string;
  name: string;
  code: string;
  color: string | null;
}

export interface UserRowData {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  userRoles: UserRole[];
  departmentId?: string | null;
  department?: UserDepartment | null;
}

interface UserTableRowProps {
  user: UserRowData;
  onEdit: (user: UserRowData) => void;
  onResetPassword: (user: UserRowData) => void;
  onDelete: (user: UserRowData) => void;
}

function formatLastLogin(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";

  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  const time = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (diffDays === 0) return `Today ${time}`;
  if (diffDays === 1) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function UserTableRow({
  user,
  onEdit,
  onResetPassword,
  onDelete,
}: UserTableRowProps) {
  return (
    <tr className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40">
      {/* User */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <UserAvatar
            firstName={user.firstName}
            lastName={user.lastName}
            avatarUrl={user.avatarUrl}
            isActive={user.isActive}
          />
          <span className="text-sm font-medium text-foreground">
            {user.firstName} {user.lastName}
          </span>
        </div>
      </td>

      {/* Email */}
      <td className="px-4 py-3">
        <span className="text-sm text-muted-foreground">{user.email}</span>
      </td>

      {/* Role */}
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          {user.userRoles?.length > 0 ? (
            user.userRoles.map((ur) => (
              <UserRoleBadge
                key={ur.role.id}
                displayName={ur.role.displayName}
              />
            ))
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          )}
        </div>
      </td>

      {/* Department */}
      <td className="px-4 py-3">
        {user.department ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium"
            style={{
              backgroundColor: `${user.department.color || "#64748b"}14`,
              borderColor: `${user.department.color || "#64748b"}40`,
              color: user.department.color || "#64748b",
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: user.department.color || "#64748b" }}
            />
            {user.department.name}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )}
      </td>

      {/* Last Login */}
      <td className="px-4 py-3">
        <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
          {formatLastLogin(user.lastLoginAt)}
        </span>
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <UserStatusBadge isActive={user.isActive} />
      </td>

      {/* Actions */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Can permissions={["settings.manage", "users.manage"]}>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => onEdit(user)}
            >
              Edit
            </Button>
          </Can>
          <Can permissions={["settings.manage", "users.manage"]}>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => onResetPassword(user)}
            >
              Reset PW
            </Button>
          </Can>
          <Can permissions={["settings.manage", "users.manage"]}>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onDelete(user)}
            >
              Delete
            </Button>
          </Can>
        </div>
      </td>
    </tr>
  );
}