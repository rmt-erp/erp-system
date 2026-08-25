// app/types/customer.ts
// Types mirroring backend/apps/api-gateway/src/modules/crm/entities/customer*.entity.ts
// and dto/customer.dto.ts. Keep these in sync with the backend enums.

export enum CustomerSegment {
  VIP = 'vip',
  PREMIUM = 'premium',
  REGULAR = 'regular',
  FIRST_TIME = 'first_time',
  INACTIVE = 'inactive',
  CORPORATE = 'corporate',
}

export enum LoyaltyTier {
  BRONZE = 'bronze',
  SILVER = 'silver',
  GOLD = 'gold',
  PLATINUM = 'platinum',
}

export interface CustomerFamilyMember {
  id: string;
  customerId: string;
  firstName: string;
  lastName: string;
  relationship: string;
  dateOfBirth: string | null;
  gender: string | null;
  passportNumber: string | null;
  passportExpiry: string | null;
  phone: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDocument {
  id: string;
  customerId: string;
  documentType: string;
  documentName: string;
  filePath: string;
  fileSize: number | null;
  mimeType: string | null;
  expiryDate: string | null;
  uploadedBy: string | null;
  createdAt: string;
}

export interface Customer {
  id: string;
  customerNumber: string;

  title: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  alternatePhone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string | null;

  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;

  passportNumber: string | null;
  passportIssueDate: string | null;
  passportExpiryDate: string | null;
  passportIssueCountry: string | null;

  segment: CustomerSegment;
  loyaltyTier: LoyaltyTier;
  loyaltyPoints: number;

  totalBookings: number;
  lifetimeValue: number;
  lastBookingDate: string | null;

  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;

  preferredDestinations: string[] | null;
  dietaryRequirements: string | null;
  specialNeeds: string | null;
  communicationPreference: string;

  isActive: boolean;
  convertedFromLeadId: string | null;

  notes: string | null;
  tags: string[] | null;

  createdBy: string | null;
  createdAt: string;
  updatedAt: string;

  familyMembers?: CustomerFamilyMember[];
  documents?: CustomerDocument[];
}

export interface PaginatedCustomers {
  data: Customer[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface CustomerStats {
  bySegment: { segment: CustomerSegment; count: string }[];
  byTier: { tier: LoyaltyTier; count: string }[];
}

export interface CustomerQuery {
  segment?: CustomerSegment;
  loyaltyTier?: LoyaltyTier;
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateCustomerPayload {
  title?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  alternatePhone?: string;
  dateOfBirth?: string;
  gender?: string;
  nationality?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  passportNumber?: string;
  passportIssueDate?: string;
  passportExpiryDate?: string;
  passportIssueCountry?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  preferredDestinations?: string[];
  dietaryRequirements?: string;
  specialNeeds?: string;
  notes?: string;
  tags?: string[];
}

export type UpdateCustomerPayload = Partial<CreateCustomerPayload> & {
  segment?: CustomerSegment;
  isActive?: boolean;
};

export interface CreateFamilyMemberPayload {
  firstName: string;
  lastName: string;
  relationship?: string;
  dateOfBirth?: string;
  passportNumber?: string;
  passportExpiryDate?: string;
}

export function customerFullName(customer: Pick<Customer, 'firstName' | 'lastName'>): string {
  return [customer.firstName, customer.lastName].filter(Boolean).join(' ');
}

export const CUSTOMER_SEGMENT_META: Record<
  CustomerSegment,
  { label: string; bg: string; text: string; border: string }
> = {
  [CustomerSegment.VIP]: { label: 'VIP', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  [CustomerSegment.PREMIUM]: { label: 'Premium', bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  [CustomerSegment.REGULAR]: { label: 'Regular', bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200' },
  [CustomerSegment.FIRST_TIME]: { label: 'First-time', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  [CustomerSegment.INACTIVE]: { label: 'Inactive', bg: 'bg-gray-50', text: 'text-gray-600', border: 'border-gray-200' },
  [CustomerSegment.CORPORATE]: { label: 'Corporate', bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200' },
};

export const LOYALTY_TIER_META: Record<
  LoyaltyTier,
  { label: string; bg: string; text: string; border: string; threshold: number }
> = {
  [LoyaltyTier.BRONZE]: { label: 'Bronze', bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200', threshold: 0 },
  [LoyaltyTier.SILVER]: { label: 'Silver', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', threshold: 2000 },
  [LoyaltyTier.GOLD]: { label: 'Gold', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-300', threshold: 5000 },
  [LoyaltyTier.PLATINUM]: { label: 'Platinum', bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200', threshold: 10000 },
};

export function nextLoyaltyTier(tier: LoyaltyTier): LoyaltyTier | null {
  const order = [LoyaltyTier.BRONZE, LoyaltyTier.SILVER, LoyaltyTier.GOLD, LoyaltyTier.PLATINUM];
  const idx = order.indexOf(tier);
  return idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null;
}
