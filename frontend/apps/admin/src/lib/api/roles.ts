import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./client";

export interface CreateRolePayload {
  name: string;
  displayName: string;
  description?: string;
  permissionIds?: string[];
}

export interface Permission {
  id: string;
  name: string;
  displayName: string;
  module: string;
  action: string;
  description?: string;
}

export interface RolePermissionDelta {
  roleId: string;
  delta: {
    permissionIdsToAdd: string[];
    permissionIdsToRemove: string[];
  };
}

export const useRoles = () =>
  useQuery<any[]>({
    queryKey: ["roles"],
    queryFn: async () => {
      const { data } = await apiClient.get("/roles");
      return data;
    },
  });

export const usePermissionsByModule = () =>
  useQuery<Record<string, Permission[]>>({
    queryKey: ["permissions", "by-module"],
    queryFn: async () => {
      const { data } = await apiClient.get("/roles/permissions");
      return data;
    },
  });

export const useSaveBulkPermissionDelta = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roles: RolePermissionDelta[]) => {
      const { data } = await apiClient.post("/roles/matrix/permissions/bulk", {
        roles,
      });
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      qc.invalidateQueries({ queryKey: ["roles", "matrix"] });
    },
  });
};

export const useCreateRole = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateRolePayload) => {
      const { data } = await apiClient.post("/roles", payload);
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["roles"] }),
  });
};

export const useDeleteRole = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roleId: string) => {
      const { data } = await apiClient.delete(`/roles/${roleId}`);
      return data as { message: string; usersAffected: number };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["roles"] }),
  });
};

export const useLogin = () =>
  useMutation({
    mutationFn: async (credentials: { email: string; password: string }) => {
      const { data } = await apiClient.post("/auth/login", credentials);
      return data;
    },
  });