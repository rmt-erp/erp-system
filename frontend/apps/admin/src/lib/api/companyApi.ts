import { apiClient } from "./client";

// ── DTOs ──────────────────────────────────────────────────────────────────────

export type CompanyBankDto = {
  id: string;
  companyId: string;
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

export type CompanyDto = {
  id: string;
  legalName: string;
  vatPan: string;
  registrationNumber?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  banks?: CompanyBankDto[];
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

// ── Payload types ─────────────────────────────────────────────────────────────

export type CreateCompanyPayload = {
  legalName: string;
  vatPan: string;
  registrationNumber?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
};

export type UpdateCompanyPayload = Partial<CreateCompanyPayload>;

export type CreateCompanyBankPayload = {
  companyId: string;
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

export type UpdateCompanyBankPayload = Partial<CreateCompanyBankPayload>;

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

// ── Static URL resolver ───────────────────────────────────────────────────────

/**
 * Converts a stored logo path to a full URL.
 *
 * The backend now stores relative paths like /static/company-logos/abc.png.
 * Older records may still have absolute URLs (http://...). This helper handles
 * both cases so every <img src={resolveStaticUrl(logoUrl)}> just works.
 */
export function resolveStaticUrl(path: string | undefined | null): string {
  if (!path) return "";
  // Already an absolute URL — return as-is
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  // Relative path — prepend the API origin, stripping any /api/v1 suffix
  const base =
    (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(
      /\/api\/v\d+\/?$/,
      "",
    );
  return `${base}${path}`;
}

// ── Company API ───────────────────────────────────────────────────────────────

export const companyApi = {
  /** Returns all companies (with their banks embedded) */
  getCompanies: () =>
    apiClient.get<CompanyDto[]>("/companies").then((r) => r.data),

  getCompanyById: (id: string) =>
    apiClient.get<CompanyDto>(`/companies/${id}`).then((r) => r.data),

  createCompany: (payload: CreateCompanyPayload) =>
    apiClient.post<CompanyDto>("/companies", payload).then((r) => r.data),

  updateCompany: (id: string, payload: UpdateCompanyPayload) =>
    apiClient
      .patch<CompanyDto>(`/companies/${id}`, payload)
      .then((r) => r.data),

  deleteCompany: (id: string) =>
    apiClient.delete<void>(`/companies/${id}`).then(() => undefined),
};

// ── Company Bank Account API ──────────────────────────────────────────────────

export const companyBankApi = {
  getBanks: (companyId: string) =>
    apiClient
      .get<CompanyBankDto[]>(`/companies/${companyId}/banks`)
      .then((r) => r.data),

  createBank: (companyId: string, payload: CreateCompanyBankPayload) =>
    apiClient
      .post<CompanyBankDto>(`/companies/${companyId}/banks`, payload)
      .then((r) => r.data),

  updateBank: (
    companyId: string,
    bankId: string,
    payload: UpdateCompanyBankPayload,
  ) =>
    apiClient
      .patch<CompanyBankDto>(`/companies/${companyId}/banks/${bankId}`, payload)
      .then((r) => r.data),

  deleteBank: (companyId: string, bankId: string) =>
    apiClient
      .delete<void>(`/companies/${companyId}/banks/${bankId}`)
      .then(() => undefined),

  setDefaultBank: (companyId: string, bankId: string) =>
    apiClient
      .patch<CompanyBankDto>(
        `/companies/${companyId}/banks/${bankId}/default`,
        {},
      )
      .then((r) => r.data),
};

// ── Company Logo Upload ───────────────────────────────────────────────────────

export const uploadCompanyLogo = async (
  file: File,
): Promise<{ url: string }> => {
  const form = new FormData();
  form.append("file", file);
  const res = await apiClient.post<{ url: string }>(
    "/company/upload/logo",
    form,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  // Resolve the returned path to a full URL so it's display-ready immediately
  const raw = (res.data as { url: string }).url;
  return { url: resolveStaticUrl(raw) };
};

// ── Brand API ─────────────────────────────────────────────────────────────────

export const brandApi = {
  getBrands: () => apiClient.get<BrandDto[]>("/brands").then((r) => r.data),

  createBrand: (payload: CreateBrandPayload) =>
    apiClient.post<BrandDto>("/brands", payload).then((r) => r.data),

  updateBrand: (id: string, payload: UpdateBrandPayload) =>
    apiClient.patch<BrandDto>(`/brands/${id}`, payload).then((r) => r.data),

  deleteBrand: (id: string) =>
    apiClient.delete<void>(`/brands/${id}`).then(() => undefined),

  setBrandStatus: (id: string, isActive: boolean) =>
    apiClient
      .patch<BrandDto>(`/brands/${id}/status`, { isActive })
      .then((r) => r.data),
};

// ── Brand Bank Account API ────────────────────────────────────────────────────

export const brandBankApi = {
  getBanks: (brandId: string) =>
    apiClient
      .get<BrandBankDto[]>(`/brands/${brandId}/banks`)
      .then((r) => r.data),

  createBank: (brandId: string, payload: CreateBrandBankPayload) =>
    apiClient
      .post<BrandBankDto>(`/brands/${brandId}/banks`, payload)
      .then((r) => r.data),

  updateBank: (
    brandId: string,
    bankId: string,
    payload: UpdateBrandBankPayload,
  ) =>
    apiClient
      .patch<BrandBankDto>(`/brands/${brandId}/banks/${bankId}`, payload)
      .then((r) => r.data),

  deleteBank: (brandId: string, bankId: string) =>
    apiClient
      .delete<void>(`/brands/${brandId}/banks/${bankId}`)
      .then(() => undefined),

  setDefaultBank: (brandId: string, bankId: string) =>
    apiClient
      .patch<BrandBankDto>(`/brands/${brandId}/banks/${bankId}/default`, {})
      .then((r) => r.data),
};