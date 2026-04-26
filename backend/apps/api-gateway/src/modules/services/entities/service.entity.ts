import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';
import { VendorCategory } from '../../inventory/entities/inventory.entity';

export interface AirlineService {
  name:             string;
  unit:             string;
  nettRate:         number;
  fitRate:          number;
  gitRate:          number;
  mandatory:        boolean;
  sectorType?:      string;
  sectorFrom?:      string;
  sectorTo?:        string;
  currency?:        string;
  baggageAllowance?: number;
  commissionPct?:   number;
}

export interface TransportVendorRate {
  vehicleTypeId:   string;
  vehicleTypeName: string;
  serviceId:       string;
  serviceName:     string;
  partnerType:     'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE' | '4WD_VEHICLE';
  baseRate:        number;
  partnerMargin:   number;
  vehicleMarkup:   number;
  km?:             number | null;
  totalUsd:        number;
  pricingType?:    string | null;

  // ── LOCAL_VEHICLE only ──────────────────────────────────────────────────────
  perPersonBaseRate?:        number | null;
  perPersonVehicleDetail?:   string | null;
  perPersonTotalUsd?:        number | null;

  reservationBaseRate?:      number | null;
  reservationVehicleDetail?: string | null;
  reservationTotalUsd?:      number | null;
}

export interface AdditionalProduct {
  name:     string;
  unit:     string;
  currency: string;
  fitRate:  number;
  gitRate:  number;
}

// ── Guide / Staff rate row ─────────────────────────────────────────────────────
export interface GuideStaffRate {
  guideName:        string;
  /** Payment per day in NPR */
  paymentPerDay:    number;
  /** Number of days */
  numberOfDays:     number;
  /** Markup % from partner group (stored for reference) */
  markupPercentage: number;
  /** Base rate + markup, per day */
  baseRateWithMarkup: number;
  /** Total = baseRateWithMarkup × numberOfDays */
  totalNpr:         number;
  /** Total in USD (Math.ceil) */
  totalUsd:         number;
  /** License document URL (uploaded) */
  guideLicenseUrl?: string | null;
  contactNumber?:     string | null;
  email?:             string | null;
  panNo?:             string | null;
  bankingDetails?:    string | null;
  statusId?:          string | null;
  statusName?:        string | null;
  roleId?:            string | null;
  roleName?:          string | null;
}

export type ServiceStatus = 'active' | 'inactive' | 'pending';

// ── Prefixes per category ─────────────────────────────────────────────────────
export const SERVICE_CODE_PREFIXES: Record<string, string> = {
  'Transport':    'STRN',
  'Airline':      'SAIR',
  'Guide / Staff': 'SGDE',
};

@Entity({ schema: 'auth_schema', name: 'services' })
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // ── Classification ──────────────────────────────────────────────────────────
  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => VendorCategory, { eager: true })
  @JoinColumn({ name: 'category_id' })
  category: VendorCategory;

  @Column({ name: 'partner_group_id', type: 'uuid', nullable: true })
  partnerGroupId: string | null;

  @Column({ name: 'partner_group_name', type: 'varchar', length: 255, nullable: true })
  partnerGroupName: string | null;

  // ── Identity ────────────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 20, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  // ── Rates / Products (JSONB) ─────────────────────────────────────────────────

  @Column({ name: 'transport_vendor_rates', type: 'jsonb', nullable: true })
  transportVendorRates: TransportVendorRate[] | null;

  @Column({ name: 'airline_services', type: 'jsonb', nullable: true })
  AirlineServices: AirlineService[] | null;

  @Column({ name: 'additional_products', type: 'jsonb', nullable: true })
  additionalProducts: AdditionalProduct[] | null;

  /** Guide / Staff: rate rows (one per guide) */
  @Column({ name: 'guide_staff_rates', type: 'jsonb', nullable: true })
  guideStaffRates: GuideStaffRate[] | null;

  // ── Meta ────────────────────────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: ServiceStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}