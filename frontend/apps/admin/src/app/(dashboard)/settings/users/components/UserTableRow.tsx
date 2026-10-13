"use client";

import { Can } from "@/components/can";
import { UserAvatar } from "./UserAvatar";
import { UserRoleBadge } from "./UserRoleBadge";
import { UserStatusBadge } from "./UserStatusBadge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { KeyRound, MailCheck, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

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
  /** Super admin only: set the user's password directly (no email). */
  onSetPassword: (user: UserRowData) => void;
  /** Enable (true) / disable (false) the account. */
  onToggleStatus: (user: UserRowData, nextActive: boolean) => void;
  /** Id of the user whose status change is in flight (disables its switch). */
  statusUpdatingId?: string | null;
  onDelete: (user: UserRowData) => void;
}

// Same normalisation the backend (role-access.ts) and the auth store use, so
// "Super Admin" / "super_admin" / "SuperAdmin" all match.
const isSuperAdminRoleName = (name?: string | null) =>
  (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === "superadmin";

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

/** Compact icon-only action button with a hover tooltip. */
function ActionIcon({
  label,
  onClick,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
          className={cn("text-muted-foreground transition-colors", className)}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export function UserTableRow({
  user,
  onEdit,
  onResetPassword,
  onSetPassword,
  onToggleStatus,
  statusUpdatingId,
  onDelete,
}: UserTableRowProps) {
  const { user: currentUser, isSuperAdmin } = useAuth();

  const isSelf = currentUser?.id === user.id;
  const targetIsSuperAdmin = (user.userRoles ?? []).some((ur) =>
    isSuperAdminRoleName(ur.role?.name),
  );
  // Mirrors the backend rules: you can't disable yourself, and only a super
  // admin may enable/disable another super admin.
  const statusLocked = isSelf || (targetIsSuperAdmin && !isSuperAdmin);
  const statusHint = isSelf
    ? "You can't disable your own account"
    : targetIsSuperAdmin && !isSuperAdmin
      ? "Only a super admin can change a super admin's status"
      : user.isActive
        ? "Disable this user"
        : "Enable this user";

  return (
    <tr className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40">
      <TooltipProvider delayDuration={150}>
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
          <div className="flex items-center gap-2">
            <UserStatusBadge isActive={user.isActive} />
            <Can permissions={["settings.manage", "users.manage"]}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Switch
                      size="sm"
                      checked={user.isActive}
                      onCheckedChange={(checked) =>
                        onToggleStatus(user, checked)
                      }
                      disabled={statusLocked || statusUpdatingId === user.id}
                      aria-label={`${user.isActive ? "Disable" : "Enable"} ${user.firstName} ${user.lastName}`}
                    />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  {statusHint}
                </TooltipContent>
              </Tooltip>
            </Can>
          </div>
        </td>

        {/* Actions */}
        <td className="px-4 py-3">
          <div className="flex items-center gap-0.5">
            <Can permissions={["settings.manage", "users.manage"]}>
              <ActionIcon
                label="Edit user"
                onClick={() => onEdit(user)}
                className="hover:bg-primary/10 hover:text-primary"
              >
                <Pencil />
              </ActionIcon>
            </Can>
            <Can permissions={["settings.manage", "users.manage"]}>
              <ActionIcon
                label="Send password reset link"
                onClick={() => onResetPassword(user)}
                className="hover:bg-amber-500/10 hover:text-amber-600"
              >
                <MailCheck />
              </ActionIcon>
            </Can>
            {isSuperAdmin && (
              <Can permissions={["settings.manage", "users.manage"]}>
                <ActionIcon
                  label="Set password directly"
                  onClick={() => onSetPassword(user)}
                  className="hover:bg-blue-500/10 hover:text-blue-600"
                >
                  <KeyRound />
                </ActionIcon>
              </Can>
            )}
            <Can permissions={["settings.manage", "users.manage"]}>
              <ActionIcon
                label="Delete user"
                onClick={() => onDelete(user)}
                className="hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 />
              </ActionIcon>
            </Can>
          </div>
        </td>
      </TooltipProvider>
    </tr>
  );
}