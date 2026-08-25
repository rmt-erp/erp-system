// app/types/quotation.ts
// Types mirroring backend/apps/api-gateway/src/modules/crm/entities/quotation*.entity.ts
// and dto/quotation.dto.ts. Keep these in sync with the backend enums.

export enum QuotationStatus {
  DRAFT = 'draft',
  SENT = 'sent',
  VIEWED = 'viewed',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  CONVERTED = 'converted',
}

export interface QuotationItem {
  id?: string;
  quotationId?: string;
  itemType: string;
  description: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  sequence?: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  customerId: string | null;
  leadId: string | null;
  packageId: string | null;

  validFrom: string;
  validTill: string;

  adultsCount: number;
  childrenCount: number;
  infantsCount: number;

  baseAmount: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;

  status: QuotationStatus;
  version: number;
  parentQuotationId: string | null;

  termsAndConditions: string | null;
  notes: string | null;

  sentAt: string | null;
  viewedAt: string | null;
  respondedAt: string | null;

  convertedToBookingId: string | null;
  convertedAt: string | null;

  createdBy: string | null;
  createdAt: string;
  updatedAt: string;

  items: QuotationItem[];

  // Populated client-side when the quotation was fetched via a customer/lead
  // detail context; not present on the raw backend row.
  customerName?: string;
  leadName?: string;
}

export interface PaginatedQuotations {
  data: Quotation[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface QuotationQuery {
  status?: QuotationStatus;
  customerId?: string;
  leadId?: string;
  page?: number;
  limit?: number;
}

export interface CreateQuotationPayload {
  customerId?: string;
  leadId?: string;
  packageId?: string;
  validFrom: string;
  validTill: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  baseAmount: number;
  discountAmount?: number;
  taxAmount?: number;
  totalAmount: number;
  currency?: string;
  termsAndConditions?: string;
  notes?: string;
  items?: QuotationItem[];
}

export type UpdateQuotationPayload = Partial<CreateQuotationPayload>;

export const QUOTATION_STATUS_META: Record<
  QuotationStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  [QuotationStatus.DRAFT]: { label: 'Draft', bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200' },
  [QuotationStatus.SENT]: { label: 'Sent', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  [QuotationStatus.VIEWED]: { label: 'Viewed', bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  [QuotationStatus.ACCEPTED]: { label: 'Accepted', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  [QuotationStatus.REJECTED]: { label: 'Rejected', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  [QuotationStatus.EXPIRED]: { label: 'Expired', bg: 'bg-gray-50', text: 'text-gray-500', border: 'border-gray-200' },
  [QuotationStatus.CONVERTED]: { label: 'Converted', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
};

// Ordered pipeline for the visual stepper. Rejected/Expired are terminal
// off-ramps handled separately, not part of the main happy-path line.
export const QUOTATION_PIPELINE: QuotationStatus[] = [
  QuotationStatus.DRAFT,
  QuotationStatus.SENT,
  QuotationStatus.VIEWED,
  QuotationStatus.ACCEPTED,
  QuotationStatus.CONVERTED,
];

export const QUOTATION_ITEM_TYPES = [
  'Package',
  'Accommodation',
  'Flight',
  'Transport',
  'Activity',
  'Meal Plan',
  'Insurance',
  'Visa',
  'Guide',
  'Other',
];

export function computeItemTotals(items: QuotationItem[]) {
  const baseAmount = items.reduce((sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
  return baseAmount;
}