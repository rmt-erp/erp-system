"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle } from "lucide-react";
import type { UserRowData } from "./UserTableRow";
import { Can } from "@/components/can";
import { apiClient } from "@/lib/api/client";
import { useDepartments } from "@/hooks/use-departments";

interface UserFormProps {
  user: UserRowData | null;
  onClose: () => void;
  onSave: () => void;
}

export function UserForm({ user, onClose, onSave }: UserFormProps) {
  const [form, setForm] = useState({
    email: user?.email ?? "",
    firstName: user?.firstName ?? "",
    lastName: user?.lastName ?? "",
    phone: user?.phone ?? "",
    password: "",
    roleIds: user?.userRoles?.map((ur) => ur.role.id) ?? [],
    departmentId: user?.departmentId ?? user?.department?.id ?? "",
  });
  const [roles, setRoles] = useState<
    { id: string; name: string; displayName: string }[]
  >([]);
  const { data: departments = [], isLoading: departmentsLoading } =
    useDepartments();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((p) => ({ ...p, [key]: value }));

  const toggleRole = (id: string, checked: boolean) =>
    set(
      "roleIds",
      checked ? [...form.roleIds, id] : form.roleIds.filter((r) => r !== id),
    );

  useEffect(() => {
    // NOTE: apiClient's response interceptor already unwraps the backend's
    // { success, statusCode, data, timestamp } envelope, so `data` here is
    // the plain roles array. (A raw `fetch()` call would need to unwrap
    // `.data` manually — that mismatch was why this dropdown never
    // populated and role assignment silently failed.)
    apiClient
      .get("/roles")
      .then(({ data }) => {
        const list: { id: string; name: string; displayName: string }[] =
          Array.isArray(data) ? data : [];
        // Surface Super Admin first — it's a perfectly valid role to assign
        // (e.g. a second full-access admin account); it should never be
        // hidden or buried in the picker.
        const sorted = [...list].sort((a, b) => {
          if (a.name === "super_admin") return -1;
          if (b.name === "super_admin") return 1;
          return a.displayName.localeCompare(b.displayName);
        });
        setRoles(sorted);
      })
      .catch(console.error);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = user
        ? {
            firstName: form.firstName,
            lastName: form.lastName,
            phone: form.phone,
            roleIds: form.roleIds,
            departmentId: form.departmentId || null,
          }
        : {
            email: form.email,
            firstName: form.firstName,
            lastName: form.lastName,
            phone: form.phone,
            password: form.password,
            roleIds: form.roleIds,
            departmentId: form.departmentId || null,
          };

      if (user) {
        await apiClient.patch(`/users/${user.id}`, payload);
      } else {
        await apiClient.post(`/users`, payload);
      }

      onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Can permissions={["settings.manage", "users.manage"]}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {!user && (
          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Email *
            </Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              required
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              First Name *
            </Label>
            <Input
              value={form.firstName}
              onChange={(e) => set("firstName", e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Last Name *
            </Label>
            <Input
              value={form.lastName}
              onChange={(e) => set("lastName", e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Phone
          </Label>
          <Input
            value={form.phone}
            onChange={(e) => set("phone", e.target.value)}
            placeholder="+977-"
          />
        </div>

        <div className="grid gap-1.5">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Department
          </Label>
          <Select
            value={form.departmentId || undefined}
            onValueChange={(v) => set("departmentId", v)}
            disabled={departmentsLoading}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={
                  departmentsLoading ? "Loading…" : "Select a department"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {departments.map((dept) => (
                <SelectItem key={dept.id} value={dept.id}>
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!user && (
          <div className="grid gap-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Password *
            </Label>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              required
            />
          </div>
        )}

        <div className="grid gap-1.5">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Roles
          </Label>
          <ScrollArea className="h-36 rounded-lg border border-border bg-muted/30 p-3">
            <div className="space-y-2">
              {roles.length === 0 ? (
                <p className="text-xs text-muted-foreground">Loading roles…</p>
              ) : (
                roles.map((role) => (
                  <div key={role.id} className="flex items-center gap-2.5">
                    <Checkbox
                      id={`role-${role.id}`}
                      checked={form.roleIds.includes(role.id)}
                      onCheckedChange={(checked) =>
                        toggleRole(role.id, Boolean(checked))
                      }
                    />
                    <label
                      htmlFor={`role-${role.id}`}
                      className="cursor-pointer text-sm text-foreground flex items-center gap-1.5"
                    >
                      {role.displayName}
                      {role.name === "super_admin" && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300">
                          Full access
                        </span>
                      )}
                    </label>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Saving…" : user ? "Update User" : "Create User"}
          </Button>
        </div>
      </form>
    </Can>
  );
}