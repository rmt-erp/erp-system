import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { FinancialPolicy } from '@app/settings';

export type VendorStatus = 'active' | 'inactive' | 'pending';
export type VendorTier   = 'Primary' | 'Secondary' | 'Tertiary';

// ── Sub-shapes stored as JSONB ────────────────────────────────────────────────

export interface RoomTypeRate {
  roomTypeName: string;   // links to inventory RoomType name
  nettPayable:  Record<string, number>; // { Single: 0, Double: 0, ExtraBed: 0 }
  fit:          Record<string, number>;
  git:          Record<string, number>;
}

export interface MealExtraService {
  name:      string;
  unit:      string;
  nettRate:  number;
  fitRate:   number;
  gitRate:   number;
  mandatory: boolean;
}

export interface ChildPricingBracket {
  label:    string;   // e.g. "Infant (0-2)"
  ageFrom:  number;
  ageTo:    number;
  fitPct:   number;   // % of adult rate
  gitPct:   number;
}

export interface AgentPricing {
  agent:    string;
  currency: string;
  markup:   number;
}

/** @deprecated use AgentPricing */
export type MarketPricing = AgentPricing;

export interface CustomRoomType {
  roomName:     string;
  validFrom:    string;   // YYYY-MM-DD
  validTo:      string;   // YYYY-MM-DD
  includedRate: number;
  netPayable:   number;
  description:  string;
}

export interface RateSeason {
  name:       string;
  dateFrom:   string;
  dateTo:     string;
  multiplier: number;
}

export interface CancellationPolicy {
  daysBeforeArrival: number;
  chargePct:         number;
  note?:             string;
}

export interface InclusionTag {
  label:    string;
  included: boolean;
}

export interface HotelRoomInventory {
  name:     string;
  quantity: number;
}

export interface AdditionalProduct {
  name:     string;
  unit:     string;
  currency: string;
  fitRate:  number;
  gitRate:  number;
}

export interface TransportVendorRate {
  vehicleTypeId:   string;
  vehicleTypeName: string;
  serviceId:       string;
  serviceName:     string;
  partnerType:     'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';
  baseRate:        number;
  partnerMargin:   number;
  vehicleMarkup:   number;
  km?:             number | null;
  totalUsd:        number;
  pricingType?:    string | null;
}

export interface PartnerGroup {
  id:            string;
  name:          string;
  color:         string;
  description:   string;
  baseCommPct:   number;
  payTermsDays:  number;
  creditLimitNpr: number;
  code:          string;
}

@Entity({ schema: 'auth_schema', name: 'vendors' })
export class Vendor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // ── Classification ──────────────────────────────────────────────────────────
  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => VendorCategory, { eager: true })
  @JoinColumn({ name: 'category_id' })
  category: VendorCategory;

  @Column({ name: 'partner_group_id', type: 'varchar', length: 100, nullable: true })
  partnerGroupId: string | null;

  @Column({ name: 'partner_group_name', type: 'varchar', length: 255, nullable: true })
  partnerGroupName: string | null;

  // ── Basic Details ───────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ name: 'business_name', type: 'varchar', length: 255, nullable: true })
  businessName: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 20, unique: true })
  code: string;

  @Column({ name: 'contact_person', type: 'varchar', length: 255, nullable: true })
  contactPerson: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  position: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  whatsapp: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ name: 'sales_email', type: 'varchar', length: 255, nullable: true })
  salesEmail: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ name: 'star_rating', type: 'int', nullable: true })
  starRating: number | null;

  // ── Financial & Contract ────────────────────────────────────────────────────
  @Column({ name: 'vat_pan', type: 'varchar', length: 50, nullable: true })
  vatPan: string | null;

  @Column({ name: 'tds_applicable', type: 'boolean', default: false })
  tdsApplicable: boolean;

  // TDS rate — vendor can override; if null, falls back to FinancialPolicy.tdsRate
  @Column({ name: 'tds_rate_override', type: 'decimal', precision: 5, scale: 2, nullable: true })
  tdsRateOverride: number | null;

  // Soft FK to financial_policy (single-row settings table)
  @Column({ name: 'financial_policy_id', type: 'uuid', nullable: true })
  financialPolicyId: string | null;

  @ManyToOne(() => FinancialPolicy, { eager: false, nullable: true })
  @JoinColumn({ name: 'financial_policy_id' })
  financialPolicy: FinancialPolicy | null;

  @Column({ name: 'bank_name', type: 'varchar', length: 255, nullable: true })
  bankName: string | null;

  @Column({ name: 'account_number', type: 'varchar', length: 100, nullable: true })
  accountNumber: string | null;

  @Column({ name: 'contract_start', type: 'date', nullable: true })
  contractStart: string | null;

  @Column({ name: 'contract_end', type: 'date', nullable: true })
  contractEnd: string | null;

  @Column({ name: 'payment_terms', type: 'varchar', length: 50, nullable: true })
  paymentTerms: string | null;

  @Column({ type: 'varchar', length: 10, default: 'NPR' })
  currency: string;

  @Column({ name: 'internal_rating', type: 'int', nullable: true })
  internalRating: number | null;

  // ── Products & Rates ────────────────────────────────────────────────────────

  // Room × Tiered rate matrix (replaces old flat roomRates JSONB)
  // Array of room types, each with NETT/FIT/GIT tiers and Single/Double/ExtraBed columns
  @Column({ name: 'room_type_rates', type: 'jsonb', nullable: true })
  roomTypeRates: RoomTypeRate[] | null;

  // Meals & Extra Services (from template quick-add or custom)
  @Column({ name: 'meal_extra_services', type: 'jsonb', nullable: true })
  mealExtraServices: MealExtraService[] | null;

  // Child Pricing Policy brackets
  @Column({ name: 'child_pricing', type: 'jsonb', nullable: true })
  childPricing: ChildPricingBracket[] | null;

  // Agent-specific pricing (formerly market_pricing)
  @Column({ name: 'agent_pricing', type: 'jsonb', nullable: true })
  agentPricing: AgentPricing[] | null;

  // Custom Room Types with seasonal pricing
  @Column({ name: 'custom_room_types', type: 'jsonb', nullable: true })
  customRoomTypes: CustomRoomType[] | null;

  // Rate seasons
  @Column({ name: 'rate_seasons', type: 'jsonb', nullable: true })
  rateSeasons: RateSeason[] | null;

  @Column({ name: 'check_in_time', type: 'varchar', length: 10, nullable: true })
  checkInTime: string | null;   // e.g. "14:00"

  @Column({ name: 'check_out_time', type: 'varchar', length: 10, nullable: true })
  checkOutTime: string | null;  // e.g. "12:00"

  @Column({ name: 'payment_conditions', type: 'jsonb', nullable: true })
  paymentConditions: { event: string; daysAfterInvoice: number; daysBeforeCheckIn: number; daysBeforeCheckOut: number; note?: string }[] | null;

  // Cancellation policy tiers
  @Column({ name: 'cancellation_policy', type: 'jsonb', nullable: true })
  cancellationPolicy: CancellationPolicy[] | null;

  // Inclusions & Exclusions tags
  @Column({ name: 'inclusion_tags', type: 'jsonb', nullable: true })
  inclusionTags: InclusionTag[] | null;

  // Supplement fields (kept flat for quick access)
  @Column({ name: 'single_supplement_pct', type: 'decimal', precision: 5, scale: 2, nullable: true })
  singleSupplementPct: number | null;

  @Column({ name: 'extra_bed_rate', type: 'decimal', precision: 10, scale: 2, nullable: true })
  extraBedRate: number | null;

  @Column({ name: 'foc_every_n_rooms', type: 'int', nullable: true })
  focEveryNRooms: number | null;

  @Column({ name: 'additional_products', type: 'jsonb', nullable: true })
  additionalProducts: AdditionalProduct[] | null;

  @Column({ name: 'hotel_rooms', type: 'jsonb', nullable: true })
  hotelRooms: HotelRoomInventory[] | null;

  @Column({ name: 'transport_vendor_rates', type: 'jsonb', nullable: true })
  transportVendorRates: TransportVendorRate[] | null;

  // ── Inventory Service Link ───────────────────────────────────────────────────
  // For Transport/Airline vendors: references the "service" vendor (created in service page)
  // whose pricing is displayed on this vendor's detail page.
  @Column({ type: 'text', nullable: true })
  selectedInventoryVendorId: string | null;

  // ── Compliance ──────────────────────────────────────────────────────────────
  @Column({ name: 'doc_pan_vat',          type: 'varchar', length: 500, nullable: true }) docPanVat: string | null;
  @Column({ name: 'doc_company_reg',      type: 'varchar', length: 500, nullable: true }) docCompanyReg: string | null;
  @Column({ name: 'doc_tax_clearance',    type: 'varchar', length: 500, nullable: true }) docTaxClearance: string | null;
  @Column({ name: 'doc_master_agreement', type: 'varchar', length: 500, nullable: true }) docMasterAgreement: string | null;
  @Column({ name: 'doc_business_license', type: 'varchar', length: 500, nullable: true }) docBusinessLicense: string | null;

  // ── Meta ────────────────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 20, default: 'pending' }) status: VendorStatus;
  @Column({ type: 'varchar', length: 20, default: 'Primary' }) tier: VendorTier;
  @Column({ type: 'text', nullable: true }) notes: string | null;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Partner Group entity (stored per-category in settings) ────────────────────
@Entity({ schema: 'auth_schema', name: 'vendor_partner_groups' })
export class VendorPartnerGroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => VendorCategory, { eager: true })
  @JoinColumn({ name: 'category_id' })
  category: VendorCategory;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  color: string | null;   // hex or tailwind color name

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ name: 'base_comm_pct', type: 'decimal', precision: 5, scale: 2, default: 0 })
  baseCommPct: number;

  @Column({ name: 'fit_margin', type: 'decimal', precision: 5, scale: 2, default: 0 })
  fitMargin: number;

  @Column({ name: 'git_margin', type: 'decimal', precision: 5, scale: 2, default: 0 })
  gitMargin: number;

  @Column({ name: 'commission_margin', type: 'decimal', precision: 5, scale: 2, default: 0 })
  commissionMargin: number;

  @Column({ name: 'partner_type', type: 'varchar', length: 50, nullable: true })
  partnerType: string | null;   // FLAT_RATE | RATE_WITH_KM | LOCAL_VEHICLE (for Transport category)

  @Column({ name: 'markup_percentage', type: 'decimal', precision: 6, scale: 2, default: 0 })
  markupPercentage: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  code: string | null;   // e.g. HTL-G1

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}