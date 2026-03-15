// lib/api/roles.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

export type AccessLevel = 'full' | 'read' | 'own' | 'enter' | 'none';

export interface ModuleAccess {
    module: string;
    level: AccessLevel;
}

export interface RoleMatrix {
    id: string;
    name: string;
    displayName: string;
    description: string;
    isSystem: boolean;
    modules: Record<string, AccessLevel>;
}

export interface MatrixResponse {
    roles: RoleMatrix[];
    modules: string[];
}

export interface CreateRolePayload {
    name: string;
    displayName: string;
    description?: string;
}

// ── Queries ───────────────────────────────────────────────────────────────────

export const useMatrix = () =>
    useQuery<MatrixResponse>({
        queryKey: ['roles', 'matrix'],
        queryFn: async () => {
            const { data } = await apiClient.get('/roles/matrix');
            return data;
        },
    });

export const useRoles = () =>
    useQuery({
        queryKey: ['roles'],
        queryFn: async () => {
            const { data } = await apiClient.get('/roles');
            return data;
        },
    });

// ── Mutations ─────────────────────────────────────────────────────────────────

export interface RoleMatrixEntry {
    roleId: string;
    moduleAccess: ModuleAccess[];
}

export const useSaveBulkMatrix = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (roles: RoleMatrixEntry[]) => {
            const { data } = await apiClient.post('/roles/matrix/bulk', { roles });
            return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
    });
};

export const useUpdateRoleMatrix = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async ({ roleId, moduleAccess }: { roleId: string; moduleAccess: ModuleAccess[] }) => {
            const { data } = await apiClient.patch(`/roles/${roleId}/matrix`, { moduleAccess });
            return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
    });
};

export const useCreateRole = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateRolePayload) => {
            const { data } = await apiClient.post('/roles', payload);
            return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
    });
};

export const useDeleteRole = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (roleId: string) => {
            const { data } = await apiClient.delete(`/roles/${roleId}`);
            return data;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
    });
};

export const useLogin = () =>
    useMutation({
        mutationFn: async (credentials: { email: string; password: string }) => {
            const { data } = await apiClient.post('/auth/login', credentials);
            return data;
        },
    });