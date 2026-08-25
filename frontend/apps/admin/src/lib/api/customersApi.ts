// lib/api/customersApi.ts
import { apiClient } from './client';
import type {
  Customer,
  CustomerQuery,
  PaginatedCustomers,
  CustomerStats,
  CreateCustomerPayload,
  UpdateCustomerPayload,
  CreateFamilyMemberPayload,
  CustomerFamilyMember,
  CustomerSegment,
} from '../../app/types/customer';

export const customersApi = {
  list: (query?: CustomerQuery) =>
    apiClient.get<PaginatedCustomers>('/crm/customers', { params: query }).then((r) => r.data),

  get: (id: string) => apiClient.get<Customer>(`/crm/customers/${id}`).then((r) => r.data),

  stats: () => apiClient.get<CustomerStats>('/crm/customers/stats').then((r) => r.data),

  create: (payload: CreateCustomerPayload) =>
    apiClient.post<Customer>('/crm/customers', payload).then((r) => r.data),

  update: (id: string, payload: UpdateCustomerPayload) =>
    apiClient.patch<Customer>(`/crm/customers/${id}`, payload).then((r) => r.data),

  remove: (id: string) => apiClient.delete(`/crm/customers/${id}`).then(() => undefined),

  addFamilyMember: (id: string, payload: CreateFamilyMemberPayload) =>
    apiClient.post<CustomerFamilyMember>(`/crm/customers/${id}/family-members`, payload).then((r) => r.data),

  /**
   * Adjust loyalty points by a delta (positive to earn, negative to redeem).
   * The backend auto-recalculates loyaltyTier based on the new total.
   */
  adjustLoyalty: (id: string, points: number) =>
    apiClient.patch<Customer>(`/crm/customers/${id}/loyalty`, { points }).then((r) => r.data),

  updateSegment: (id: string, segment: CustomerSegment) =>
    apiClient.patch<Customer>(`/crm/customers/${id}/segment`, { segment }).then((r) => r.data),
};
