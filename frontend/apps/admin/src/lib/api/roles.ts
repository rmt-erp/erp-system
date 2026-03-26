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
    useQuery<any[]>({
        queryKey: ['roles'],
        queryFn: async () => {
            const { data } = await apiClient.get('/roles');
            return data;
        },
    });

export const usePermissionsByModule = () =>
    useQuery<Record<string, Permission[]>>({
        queryKey: ['permissions', 'by-module'],
        queryFn: async () => {
            const { data } = await apiClient.get('/roles/permissions');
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
            console.log('data', data);
            return data;
        },
        onSuccess: (data) => {
            // Invalidate both query keys so the matrix UI and roles list both
            // reflect the saved state immediately without a manual page refresh.
            qc.invalidateQueries({ queryKey: ['roles'] });
            qc.invalidateQueries({ queryKey: ['roles', 'matrix'] });

            // Optionally hydrate the cache directly with the response data
            // so the matrix re-renders instantly without a network round-trip.
            if (data) {
                qc.setQueryData(['roles', 'matrix'], data);
            }
        },
    });
};

export const useUpdateRoleMatrix = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async ({ roleId, moduleAccess }: { roleId: string; moduleAccess: ModuleAccess[] }) => {
            const { data } = await apiClient.patch(`/roles/${roleId}/matrix`, { moduleAccess });
            return data;
        },
        onSuccess: (data) => {
            qc.invalidateQueries({ queryKey: ['roles'] });
            qc.invalidateQueries({ queryKey: ['roles', 'matrix'] });
            if (data) {
                qc.setQueryData(['roles', 'matrix'], data);
            }
        },
    });
};

export const useUpdateRolePermissions = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async ({ roleId, permissions }: { roleId: string; permissions: string[] }) => {
            const { data } = await apiClient.patch(`/roles/${roleId}`, { permissionIds: permissions });
            return data;
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['roles'] });
            qc.invalidateQueries({ queryKey: ['roles', 'matrix'] });
        },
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
        // FIX: backend @Delete returns 204 No Content — do NOT destructure .data from the response
        mutationFn: async (roleId: string) => {
            await apiClient.delete(`/roles/${roleId}`);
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