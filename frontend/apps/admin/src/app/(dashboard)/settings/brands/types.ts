export interface BankAccount {
  id: string;
  accountName: string;
  bankName: string;
  accountNumber: string;
  swiftCode?: string;
  branch?: string;
  currency: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface Company {
  id: string;
  legalName: string;
  vatPan: string;
  registrationNumber?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  bankAccounts: BankAccount[];
}

export interface Brand {
  id: string;
  companyId: string;
  name: string;
  shortCode: string;
  invoicePrefix: string;
  vatPan: string;
  address: string;
  phone: string;
  email: string;
  website?: string;
  brandColor: string;
  logoUrl?: string;
  letterheadUrl?: string;
  isActive: boolean;
  bankAccounts: BankAccount[];
}

export const BRAND_COLORS = [
  "#18181b",
  "#2563eb",
  "#7c3aed",
  "#15803d",
  "#dc2626",
  "#0891b2",
];