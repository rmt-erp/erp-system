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
  roomTypeName: string;
  nettPayable:  Record<string, number>;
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
  label:    string;
  ageFrom:  number;
  ageTo:    number;
  fitPct:   number;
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
  validFrom:    string;
  validTo:      string;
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
  name:      string;
  unit:      string;
  currency:  string;
  fitRate:   number;
  gitRate:   number;
  /** Package-only: pricing validity window */
  validFrom?:  string | null;
  validUntil?: string | null;
  /** Package-only: room bundled for every night (all days but the last). Rates are per night. */
  assignedRoom?: { roomName: string; roomType: string; nett: number; fit: number; git: number } | null;
}

export interface HotelValidity {
  id:               string;
  validFrom:        string;
  validTo:          string;
  checkInTime?:     string | null;
  checkOutTime?:    string | null;
  isTrekkingLodge?: boolean;
  roomTypeRates?:     any[];
  mealExtraServices?: any[];
  /** Packages (+ their day-by-day itineraries) for this validity */
  additionalProducts?: any[];
  /** Activity Supplier: activity pricing. Partner Inbound: a single margin-only entry. */
  activityVendorRates?: any[];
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

export interface ActivityVendorRate {
  _key?:       string;   // client-side stable key (ignored on read)
  name:        string;   // activity name entered by user
  description?: string;  // optional notes/details about the activity
  validFrom:   string;   // ISO date, e.g. "2025-01-01"
  validTo:     string;   // ISO date, e.g. "2025-12-31"
  baseRate:    number;   // price entered in vendor currency (NPR)
  sellingRate: number;   // baseRate + markup%
  totalUsd:    number;   // sellingRate converted to USD (ceiled)
  markup:      number;   // markup % snapshot from partner group
}
 

// ── Airline group service type ────────────────────────────────────────────────
export type AirlineGroupServiceType = 'commission' | 'non-commission';

export type AirlineType = 'local' | 'foreigner';

@Entity({ schema: 'auth_schema', name: 'vendors' })
export class Vendor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
  fiscalYearId: string | null;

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

  @Column({ name: 'tds_rate_override', type: 'decimal', precision: 5, scale: 2, nullable: true })
  tdsRateOverride: number | null;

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
  @Column({ name: 'room_type_rates', type: 'jsonb', nullable: true })
  roomTypeRates: RoomTypeRate[] | null;

  @Column({ name: 'meal_extra_services', type: 'jsonb', nullable: true })
  mealExtraServices: MealExtraService[] | null;

  @Column({ name: 'child_pricing', type: 'jsonb', nullable: true })
  childPricing: ChildPricingBracket[] | null;

  @Column({ name: 'agent_pricing', type: 'jsonb', nullable: true })
  agentPricing: AgentPricing[] | null;

  @Column({ name: 'custom_room_types', type: 'jsonb', nullable: true })
  customRoomTypes: CustomRoomType[] | null;

  @Column({ name: 'rate_seasons', type: 'jsonb', nullable: true })
  rateSeasons: RateSeason[] | null;

  @Column({ name: 'check_in_time', type: 'varchar', length: 10, nullable: true })
  checkInTime: string | null;

  @Column({ name: 'check_out_time', type: 'varchar', length: 10, nullable: true })
  checkOutTime: string | null;

  // Hotel/accommodation vendors only. When true, this accommodation is a
  // trekking lodge/teahouse and is excluded from single-supplement costing
  // on the itinerary costing sheet (single supplement doesn't apply to
  // trekking lodges — they don't price single vs. double occupancy the way
  // hotels do). Defaults to false; toggled from the vendor detail page.
  @Column({ name: 'is_trekking_lodge', type: 'boolean', default: false })
  isTrekkingLodge: boolean;

  @Column({ name: 'payment_conditions', type: 'jsonb', nullable: true })
  paymentConditions: { event: string; daysAfterInvoice: number; daysBeforeCheckIn: number; daysBeforeCheckOut: number; note?: string }[] | null;

  @Column({ name: 'cancellation_policy', type: 'jsonb', nullable: true })
  cancellationPolicy: CancellationPolicy[] | null;

  @Column({ name: 'inclusion_tags', type: 'jsonb', nullable: true })
  inclusionTags: InclusionTag[] | null;

  @Column({ name: 'single_supplement_pct', type: 'decimal', precision: 5, scale: 2, nullable: true })
  singleSupplementPct: number | null;

  @Column({ name: 'extra_bed_rate', type: 'decimal', precision: 10, scale: 2, nullable: true })
  extraBedRate: number | null;

  @Column({ name: 'foc_every_n_rooms', type: 'int', nullable: true })
  focEveryNRooms: number | null;

  @Column({ name: 'additional_products', type: 'jsonb', nullable: true })
  additionalProducts: AdditionalProduct[] | null;

  // ── Hotel rate validities ───────────────────────────────────────────────────
  // The rates on the columns above belong to the "base" validity, whose date
  // range is stored here. Any further validity periods (each a full copy of
  // check-in/out, accommodation type, room rates, meals/services and packages)
  // live in rate_validities.
  @Column({ name: 'rate_validity_from', type: 'date', nullable: true })
  rateValidityFrom: string | null;

  @Column({ name: 'rate_validity_to', type: 'date', nullable: true })
  rateValidityTo: string | null;

  @Column({ name: 'rate_validities', type: 'jsonb', nullable: true })
  rateValidities: HotelValidity[] | null;

  @Column({ name: 'hotel_rooms', type: 'jsonb', nullable: true })
  hotelRooms: HotelRoomInventory[] | null;

  @Column({ name: 'transport_vendor_rates', type: 'jsonb', nullable: true })
  transportVendorRates: TransportVendorRate[] | null;

  // ── Inventory Service Link ───────────────────────────────────────────────────
  @Column({ type: 'text', nullable: true })
  selectedInventoryVendorId: string | null;

  // ── Vehicle Details (Transport vendors only) ─────────────────────────────────
  @Column({ name: 'vehicle_number', type: 'varchar', length: 50, nullable: true })
  vehicleNumber: string | null;

  @Column({ name: 'vehicle_type_id', type: 'varchar', length: 100, nullable: true })
  vehicleTypeId: string | null;

  @Column({ name: 'vehicle_type_name', type: 'varchar', length: 255, nullable: true })
  vehicleTypeName: string | null;

  @Column({ name: 'vehicles', type: 'jsonb', nullable: true })
  vehicles: { vehicleNumber?: string; vehicleTypeId?: string; vehicleTypeName?: string; roadCaptainId?: string; roadCaptainName?: string }[] | null;

  // Road Captain
  @Column({ name: 'road_captain_id', type: 'varchar', length: 100, nullable: true })
  roadCaptainId: string | null;

  @Column({ name: 'road_captain_name', type: 'varchar', length: 255, nullable: true })
  roadCaptainName: string | null;

  @Column({ name: 'road_captain_ids', type: 'jsonb', nullable: true })
  roadCaptainIds: string[] | null;

  @Column({ name: 'road_captain_names', type: 'jsonb', nullable: true })
  roadCaptainNames: string[] | null;

  // Vehicle Consultant
  @Column({ name: 'vehicle_consultant_id', type: 'varchar', length: 100, nullable: true })
  vehicleConsultantId: string | null;

  @Column({ name: 'vehicle_consultant_name', type: 'varchar', length: 255, nullable: true })
  vehicleConsultantName: string | null;

  @Column({ name: 'activity_vendor_rates', type: 'jsonb', nullable: true })
  activityVendorRates: ActivityVendorRate[] | null;

  // ── Compliance ──────────────────────────────────────────────────────────────
  @Column({ name: 'doc_pan_vat',          type: 'varchar', length: 500, nullable: true }) docPanVat: string | null;
  @Column({ name: 'doc_company_reg',      type: 'varchar', length: 500, nullable: true }) docCompanyReg: string | null;
  @Column({ name: 'doc_tax_clearance',    type: 'varchar', length: 500, nullable: true }) docTaxClearance: string | null;
  @Column({ name: 'doc_master_agreement', type: 'varchar', length: 500, nullable: true }) docMasterAgreement: string | null;
  @Column({ name: 'doc_business_license', type: 'varchar', length: 500, nullable: true }) docBusinessLicense: string | null;
  @Column({ name: 'doc_insurance',        type: 'varchar', length: 500, nullable: true }) docInsurance: string | null;

  // ── Meta ────────────────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 20, default: 'pending' }) status: VendorStatus;
  @Column({ type: 'varchar', length: 20, default: 'Primary' }) tier: VendorTier;
  @Column({ type: 'text', nullable: true }) notes: string | null;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Partner Group entity ──────────────────────────────────────────────────────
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
  color: string | null;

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
  partnerType: string | null;

  @Column({ name: 'markup_percentage', type: 'decimal', precision: 6, scale: 2, default: 0 })
  markupPercentage: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  code: string | null;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  // ── Airline-specific fields ──────────────────────────────────────────────────
  /** 'international' | 'national' — only relevant when this group covers airline partners */
  @Column({ name: 'service_type', type: 'varchar', length: 20, nullable: true })
  serviceType: AirlineGroupServiceType | null;

  @Column({ name: 'airline_type', type: 'varchar', length: 20, nullable: true })
  airlineType: AirlineType | null;

  /** Fuel surcharge amount (NPR for national, USD for international) */
  @Column({ name: 'fuel_surcharge', type: 'decimal', precision: 10, scale: 2, default: 0 })
  fuelSurcharge: number;

  /** Airport tax amount */
  @Column({ name: 'airport_tax', type: 'decimal', precision: 10, scale: 2, default: 0 })
  airportTax: number;

  @Column({ name: 'is_usd', type: 'boolean', default: false })
  isUsd: boolean;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}