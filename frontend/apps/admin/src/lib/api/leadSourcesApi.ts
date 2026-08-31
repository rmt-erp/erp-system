// lib/api/leadSourcesApi.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import type { LeadSourceItem } from '../../app/types/lead';

const BASE = '/crm/lead-sources';

const get   = async <T>(url: string)            => { const { data } = await apiClient.get<T>(url);         return data; };
const post  = async <T>(url: string, body: any) => { const { data } = await apiClient.post<T>(url, body);  return data; };
const patch = async <T>(url: string, body: any) => { const { data } = await apiClient.patch<T>(url, body); return data; };
const del   = async     (url: string)           => { await apiClient.delete(url); };

export const leadSourcesApi = {
  list: () => get<LeadSourceItem[]>(BASE),
  create: (dto: { name: string; isAgentSource?: boolean; sortOrder?: number }) => post<LeadSourceItem>(BASE, dto),
  update: (id: string, dto: Partial<Pick<LeadSourceItem, 'name' | 'isAgentSource' | 'sortOrder' | 'isActive'>>) =>
    patch<LeadSourceItem>(`${BASE}/${id}`, dto),
  remove: (id: string) => del(`${BASE}/${id}`),
};

// ── React Query hooks (same shape as the NamedItem hooks in lib/api/inventory.ts) ──
export const useLeadSources = () =>
  useQuery<LeadSourceItem[]>({ queryKey: ['lead-sources'], queryFn: leadSourcesApi.list });

export const useCreateLeadSource = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: leadSourcesApi.create,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lead-sources'] }),
  });
};

export const useUpdateLeadSource = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<Pick<LeadSourceItem, 'name' | 'isAgentSource' | 'sortOrder' | 'isActive'>>) =>
      leadSourcesApi.update(id, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lead-sources'] }),
  });
};

export const useDeleteLeadSource = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: leadSourcesApi.remove,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lead-sources'] }),
  });
};