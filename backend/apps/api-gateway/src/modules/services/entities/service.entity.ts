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
  description?:    string | null;
  perPersonBaseRate?:        number | null;
  perPersonVehicleDetail?:   string | null;
  perPersonTotalUsd?:        number | null;
  reservationBaseRate?:      number | null;
  reservationVehicleDetail?: string | null;
  reservationTotalUsd?:      number | null;
  validFrom?:         string | null;   // ISO date string  ← NEW
  validUntil?:        string | null; 
}

export interface AdditionalProduct {
  name:     string;
  unit:     string;
  currency: string;
  fitRate:  number;
  gitRate:  number;
}

export interface GuideStaffRate {
  paymentPerDay:    number;
  markupPercentage: number;
  baseRateWithMarkup: number;
  totalNpr:         number;
  totalUsd:         number;
  roleId?:          string | null;
  roleName?:        string | null;
  validFrom?:         string | null;   // ISO date string  ← NEW
  validUntil?:        string | null; 
}

export interface PermitRate {
  id?:              string;
  name:             string;
  shortDescription: string | null;
  basePrice:        number;
  markupPercentage: number;
  totalNpr:         number;
  totalUsd:         number;
  validFrom?:         string | null;   // ISO date string  ← NEW
  validUntil?:        string | null; 
}

// ── Airline V2 — new dedicated structure ──────────────────────────────────────

export type AirlineServiceType = 'commission' | 'non-commission';
export type AirlineRouteType   = 'national' | 'international';
export type AirlineType        = 'local' | 'foreigner';
export interface AirlineSectorV2 {
  id:                string;
  inventorySectorId: string;
  sectorName:        string;

  // ── Editable rate fields (no longer pulled from inventory) ───────────────
  baseFareRate:      number;
  fuelSurchargeRate: number;  // absolute amount
  airportTaxRate:    number;  // absolute amount
  validFrom?:        string | null;   // ISO date string
  validUntil?:       string | null;   // ISO date string

  vatRateSnapshot:   number;
  routeType:         AirlineRouteType;

  // Local airline (NPR)
  economySellingNPR:    number;
  economySellingUSD:    number;
  businessSellingNPR:   number;
  businessSellingUSD:   number;

  // Commission
  commissionSellingNPR: number;
  commissionSellingUSD: number;

  currency: string;

  // legacy
  fuelSurchargeId?:     string;
  airportTaxId?:        string;
  fuelSurchargeMarkup?: number;
  airportTaxMarkup?:    number;
  economyNett?:         number;
  businessNett?:        number;
  economyVat?:          number;
  economySelling?:      number;
  businessVat?:         number;
  businessSelling?:     number;
}
export interface AirlineV2 {
  airlineType:  AirlineType;
  serviceType:  AirlineServiceType;
  sectors:      AirlineSectorV2[];
  vatRate:      number;
  markupPct?:   number;
}

export type ServiceStatus = 'active' | 'inactive' | 'pending';

export const SERVICE_CODE_PREFIXES: Record<string, string> = {
  'Transport':     'STRN',
  'Airline':       'SAIR',
  'Guide / Staff': 'SGDE',
  'Permit':        'SPMT',
};


@Entity({ schema: 'auth_schema', name: 'services' })
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => VendorCategory, { eager: true })
  @JoinColumn({ name: 'category_id' })
  category: VendorCategory;

  @Column({ name: 'partner_group_id', type: 'uuid', nullable: true })
  partnerGroupId: string | null;

  @Column({ name: 'partner_group_name', type: 'varchar', length: 255, nullable: true })
  partnerGroupName: string | null;

  @Column({ type: 'varchar', length: 20, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  // ── Existing rate columns (unchanged) ────────────────────────────────────────

  @Column({ name: 'transport_vendor_rates', type: 'jsonb', nullable: true })
  transportVendorRates: TransportVendorRate[] | null;

  @Column({ name: 'airline_services', type: 'jsonb', nullable: true })
  AirlineServices: AirlineService[] | null;

  @Column({ name: 'additional_products', type: 'jsonb', nullable: true })
  additionalProducts: AdditionalProduct[] | null;

  @Column({ name: 'guide_staff_rates', type: 'jsonb', nullable: true })
  guideStaffRates: GuideStaffRate[] | null;

  @Column({ name: 'permit_rates', type: 'jsonb', nullable: true })
  permitRates: PermitRate[] | null;

  @Column({ name: 'airline_v2', type: 'jsonb', nullable: true })
  airlineV2: AirlineV2 | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: ServiceStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}