import { apiClient } from "./client";

export type CompanyDto = {
  id: string;
  legalName: string;
  vatPan: string;
  registrationNumber?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
};

export type BrandDto = {
  id: string;
  companyId: string;
  name: string;
  invoicePrefix: string;
  brandColor?: string;
  vatPan?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  // FIX: backend DTO field is letterHeadUrl (entity) mapped from letterheadUrl (DTO input)
  // The response from the backend uses letterHeadUrl, but when sending to the backend use letterheadUrl
  letterHeadUrl?: string;
  isActive: boolean;
  banks?: BrandBankDto[];
};

export type BrandBankDto = {
  id: string;
  brandId: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName?: string;
  branchAddress?: string;
  swiftCode?: string;
  currency: string;
  isDefault: boolean;
  isActive: boolean;
};

export type CreateCompanyPayload = Omit<CompanyDto, "id">;
export type UpdateCompanyPayload = Partial<CreateCompanyPayload>;

export type CreateBrandPayload = {
  companyId: string;
  name: string;
  brandColor?: string;
  vatPan?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  // FIX: backend CreateBrandDto uses `letterheadUrl` (lowercase h) — was wrongly `letterHeadUrl`
  letterheadUrl?: string;
  isActive?: boolean;
};

export type UpdateBrandPayload = Partial<CreateBrandPayload>;

export type CreateBrandBankPayload = {
  brandId: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName?: string;
  branchAddress?: string;
  swiftCode?: string;
  currency?: string;
  isDefault?: boolean;
  isActive?: boolean;
};

export type UpdateBrandBankPayload = Partial<CreateBrandBankPayload>;

export const companyApi = {
  getCompany: async () => {
    try {
      const res = await apiClient.get<CompanyDto>("/company");
      return res.data;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.toLowerCase().includes("not configured")) {
        return null;
      }
      throw error;
    }
  },

  createCompany: (payload: CreateCompanyPayload) =>
    apiClient.post<CompanyDto>("/company", payload).then((r) => r.data),

  updateCompany: (payload: UpdateCompanyPayload) =>
    apiClient.patch<CompanyDto>("/company", payload).then((r) => r.data),
};

export const brandApi = {
  getBrands: () => apiClient.get<BrandDto[]>("/brands").then((r) => r.data),

  createBrand: (payload: CreateBrandPayload) =>
    apiClient.post<BrandDto>("/brands", payload).then((r) => r.data),

  updateBrand: (id: string, payload: UpdateBrandPayload) =>
    apiClient.patch<BrandDto>(`/brands/${id}`, payload).then((r) => r.data),

  // FIX: DELETE returns 204 No Content — don't try to read .data
  deleteBrand: (id: string) =>
    apiClient.delete<void>(`/brands/${id}`).then(() => undefined),

  setBrandStatus: (id: string, isActive: boolean) =>
    apiClient.patch<BrandDto>(`/brands/${id}/status`, { isActive }).then((r) => r.data),
};

export const brandBankApi = {
  getBanks: (brandId: string) =>
    apiClient.get<BrandBankDto[]>(`/brands/${brandId}/banks`).then((r) => r.data),

  createBank: (brandId: string, payload: CreateBrandBankPayload) =>
    apiClient.post<BrandBankDto>(`/brands/${brandId}/banks`, payload).then((r) => r.data),

  updateBank: (brandId: string, bankId: string, payload: UpdateBrandBankPayload) =>
    apiClient
      .patch<BrandBankDto>(`/brands/${brandId}/banks/${bankId}`, payload)
      .then((r) => r.data),

  // FIX: DELETE returns 204 No Content
  deleteBank: (brandId: string, bankId: string) =>
    apiClient.delete<void>(`/brands/${brandId}/banks/${bankId}`).then(() => undefined),

  // FIX: pass {} — PATCH with no body fails NestJS ValidationPipe
  setDefaultBank: (brandId: string, bankId: string) =>
    apiClient
      .patch<BrandBankDto>(`/brands/${brandId}/banks/${bankId}/default`, {})
      .then((r) => r.data),
};