import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string | null;
  color: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDepartmentDto {
  name: string;
  code?: string;
  description?: string | null;
  color?: string | null;
  isActive?: boolean;
}

export type UpdateDepartmentDto = Partial<CreateDepartmentDto>;

// ── API calls ─────────────────────────────────────────────────────────────────

export const departmentApi = {
  getAll: async (): Promise<Department[]> => {
    const res = await apiClient.get<Department[]>('/departments');
    return res.data;
  },

  getOne: async (id: string): Promise<Department> => {
    const res = await apiClient.get<Department>(`/departments/${id}`);
    return res.data;
  },

  create: async (dto: CreateDepartmentDto): Promise<Department> => {
    const res = await apiClient.post<Department>('/departments', dto);
    return res.data;
  },

  update: async (id: string, dto: UpdateDepartmentDto): Promise<Department> => {
    const res = await apiClient.patch<Department>(`/departments/${id}`, dto);
    return res.data;
  },

  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/departments/${id}`);
  },
};