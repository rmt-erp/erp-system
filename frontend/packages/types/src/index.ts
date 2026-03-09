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
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'proposal_sent' | 'negotiation' | 'won' | 'lost' | 'dormant';
export type LeadSource = 'website' | 'phone' | 'email' | 'referral' | 'social_media' | 'walk_in' | 'agent' | 'other';
export type LeadTemperature = 'hot' | 'warm' | 'cold';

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
export type CustomerSegment = 'vip' | 'premium' | 'regular' | 'first_time' | 'inactive' | 'corporate';
export type LoyaltyTier = 'bronze' | 'silver' | 'gold' | 'platinum';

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
export type BookingStatus = 'tentative' | 'confirmed' | 'partially_paid' | 'fully_paid' | 'in_progress' | 'completed' | 'cancelled';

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
export type PackageStatus = 'draft' | 'pending_approval' | 'active' | 'inactive' | 'archived';
export type PackageCategory = 'domestic' | 'international' | 'cruise' | 'pilgrimage' | 'adventure' | 'honeymoon' | 'family' | 'corporate';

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
