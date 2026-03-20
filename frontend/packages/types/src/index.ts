// API Response types
export interface ApiResponse<T> {
  data: T;
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// Auth types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

// Lead types
export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "proposal_sent"
  | "negotiation"
  | "won"
  | "lost"
  | "dormant";
export type LeadSource =
  | "website"
  | "phone"
  | "email"
  | "referral"
  | "social_media"
  | "walk_in"
  | "agent"
  | "other";
export type LeadTemperature = "hot" | "warm" | "cold";

export interface Lead {
  id: string;
  leadNumber: string;
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  source: LeadSource;
  status: LeadStatus;
  temperature: LeadTemperature;
  destination?: string;
  packageInterest?: string;
  travelDateFrom?: string;
  travelDateTo?: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  budgetMin?: number;
  budgetMax?: number;
  currency: string;
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
}

// Customer types
export type CustomerSegment =
  | "vip"
  | "premium"
  | "regular"
  | "first_time"
  | "inactive"
  | "corporate";
export type LoyaltyTier = "bronze" | "silver" | "gold" | "platinum";

export interface Customer {
  id: string;
  customerNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  segment: CustomerSegment;
  loyaltyTier: LoyaltyTier;
  loyaltyPoints: number;
  totalBookings: number;
  lifetimeValue: number;
  createdAt: string;
}

// Booking types
export type BookingStatus =
  | "tentative"
  | "confirmed"
  | "partially_paid"
  | "fully_paid"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface Booking {
  id: string;
  bookingNumber: string;
  customerId: string;
  packageId: string;
  departureDate: string;
  returnDate: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: BookingStatus;
  createdAt: string;
}

// Package types
export type PackageStatus =
  | "draft"
  | "pending_approval"
  | "active"
  | "inactive"
  | "archived";
export type PackageCategory =
  | "domestic"
  | "international"
  | "cruise"
  | "pilgrimage"
  | "adventure"
  | "honeymoon"
  | "family"
  | "corporate";

export interface Package {
  id: string;
  packageCode: string;
  name: string;
  slug: string;
  category: PackageCategory;
  destinationCountry: string;
  nights: number;
  days: number;
  status: PackageStatus;
  isFeatured: boolean;
  createdAt: string;
}

// Fiscal Year types
export interface FiscalYear {
  id: string;
  name: string;
  startDateAd: string;
  endDateAd: string;
  isActive: boolean;
  isClosed: boolean;
  createdAt: string;
  updatedAt: string;
  accountingPeriods?: AccountingPeriod[];
  holidays?: Holiday[];
}

export interface FiscalSetting {
  id: string;
  autoCreateNextFiscalYear: boolean;
  autoActivateFiscalYear: boolean;
  lockPreviousPeriods: boolean;
  rolloverBalances: boolean;
  allowBackdatedTransactions: boolean;
  defaultFiscalYearId: string | null;
  workingDays: number[];
}

export interface AccountingPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "OPEN" | "CLOSED";
  fiscalYearId: string;
  closedAt: string | null;
  closedBy: string | null;
}

export interface CreateFiscalYearDto {
  name: string;
  startDateAd: string;
  endDateAd: string;
  isActive?: boolean;
}

export interface UpdateFiscalSettingDto {
  autoCreateNextFiscalYear?: boolean;
  autoActivateFiscalYear?: boolean;
  lockPreviousPeriods?: boolean;
  rolloverBalances?: boolean;
  allowBackdatedTransactions?: boolean;
  defaultFiscalYearId?: string;
  workingDays?: number[];
}

// Holiday types
export interface Holiday {
  id: string;
  fiscalYearId: string;
  name: string;
  dateAd: string;
  description: string | null;
  isRecurring: boolean;
  createdAt: string;
}

export interface CreateHolidayDto {
  name: string;
  date: string;
  description?: string;
  fiscalYearId?: string;
}

// Year-End Rollover types
export interface YearEndRollover {
  id: string;
  fiscalYearId: string;
  nextFiscalYearId: string;
  status: string;
  notes: string | null;
  executedAt: string;
}

export interface CreateYearEndRolloverDto {
  fiscalYearId: string;
  nextFiscalYearId: string;
  notes?: string;
}

// Plan Fiscal Year Wizard types
export interface FiscalYearData {
  fiscalYear: string;
  startDate: string;
  endDate: string;
  dateDisplayFormat: string;
}

export interface ExchangeRate {
  currencyId?: string;
  currency: string;
  code: string;
  flag: string;
  previousRate: number;
  rate: number;
  isActive: boolean;
}

export interface FinancePolicyData {
  tdsRate: string;
  vatRate: string;
  paymentTermsDays: string;
  defaultCommissionPct: string;
  invoicePrefix: string;
  receiptPrefix: string;
  budgetPrefix: string;
  extraSalesPrefix: string;
}

export interface PlanWizardStoreState {
  step: number;
  yearData: FiscalYearData;
  rates: ExchangeRate[];
  policy: FinancePolicyData;
  hydrated: boolean;
}

// Payload for POST /settings/fiscal-years/plan
export interface PlanFiscalYearPayload {
  fiscalYearId?: string;
  name: string;
  startDateAd: string;
  endDateAd: string;
  currencies: {
    currencyId: string;
    isActive: boolean;
    rateToNpr: number;
  }[];
  policy: {
    tdsRate: number;
    vatRate: number;
    paymentTermsDays: number;
    defaultCommissionPct: number;
  };
}
