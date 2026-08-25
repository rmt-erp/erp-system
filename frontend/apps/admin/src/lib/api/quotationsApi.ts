// lib/api/quotationsApi.ts
import { apiClient } from './client';
import type {
  Quotation,
  QuotationQuery,
  PaginatedQuotations,
  CreateQuotationPayload,
  UpdateQuotationPayload,
  QuotationStatus,
} from '../../app/types/quotation';

export const quotationsApi = {
  list: (query?: QuotationQuery) =>
    apiClient.get<PaginatedQuotations>('/crm/quotations', { params: query }).then((r) => r.data),

  get: (id: string) => apiClient.get<Quotation>(`/crm/quotations/${id}`).then((r) => r.data),

  create: (payload: CreateQuotationPayload) =>
    apiClient.post<Quotation>('/crm/quotations', payload).then((r) => r.data),

  update: (id: string, payload: UpdateQuotationPayload) =>
    apiClient.patch<Quotation>(`/crm/quotations/${id}`, payload).then((r) => r.data),

  updateStatus: (id: string, status: QuotationStatus) =>
    apiClient.patch<Quotation>(`/crm/quotations/${id}/status`, { status }).then((r) => r.data),

  createNewVersion: (id: string) =>
    apiClient.post<Quotation>(`/crm/quotations/${id}/new-version`).then((r) => r.data),

  convertToBooking: (id: string, bookingId: string) =>
    apiClient.post<Quotation>(`/crm/quotations/${id}/convert`, { bookingId }).then((r) => r.data),
};