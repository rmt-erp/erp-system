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
  validFrom?:         string | null;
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
  validFrom?:       string | null;
  validUntil?:      string | null;
  /** Number of people (pax) this rate applies to */
  pax?:             number | null;
  /** VAT % applied at save time (from Settings → Financial Policy). Absent on rows saved before VAT support existed — consumers should fall back to the current policy rate. */
  vatRateSnapshot?: number | null;
  /** NPR VAT amount applied at save time. Absent on rows saved before VAT support existed. */
  vatAmount?:       number | null;
  /** True when this guide service is a "guide transport" — its price is editable per pax column on the itinerary Pricing Sheet. */
  isGuideTransport?: boolean;
}

export interface PermitRate {
  id?:              string;
  name:             string;
  shortDescription: string | null;
  basePrice:        number;
  markupPercentage: number;
  totalNpr:         number;
  totalUsd:         number;
  validFrom?:         string | null;
  validUntil?:        string | null;
}

// ── Activity linked to a service ─────────────────────────────────────────────

export interface ServiceActivity {
  /** UUID of the inventory activity record */
  activityId:   string;
  /** Display name of the activity (copied from inventory for quick read) */
  activityName: string;
  /** Free-form name for this service activity entry */
  name:         string;
  /** Optional description */
  description:  string | null;
  /** The group / category label (e.g. "Trekking", "Cultural") */
  group:        string;
  /** Optional rate for this validity period (see validFrom / validUntil). */
  rate?:        number | null;
  /** Currency of `rate`. Treated as USD when missing. */
  currency?:    'USD' | 'NPR' | null;
  /** Validity period the rate applies to (YYYY-MM-DD). */
  validFrom?:   string | null;
  validUntil?:  string | null;
}

// ── Agent Pricing entry ───────────────────────────────────────────────────────

export interface ServiceAgentPricing {
  /** Unique row id (client-generated) */
  id:       string;
  /** Agent name (from inventory or manually entered) */
  agent:    string;
  /** Currency of this agent */
  currency: string;
  /** Markup percentage (e.g. 50 means 50%) */
  markup:   number;
}

// ── Airline V2 — new dedicated structure ──────────────────────────────────────

export type AirlineServiceType = 'commission' | 'non-commission';
export type AirlineRouteType   = 'national' | 'international';
export type AirlineType        = 'local' | 'foreigner' | 'international' | 'charter';
export type CharterAircraftType = 'helicopter' | 'fixed-wing' | 'other';
export interface AirlineSectorV2 {
  id:                string;
  inventorySectorId: string;
  sectorName:        string;

  baseFareRate:      number;
  fuelSurchargeRate: number;
  airportTaxRate:    number;
  validFrom?:        string | null;
  validUntil?:       string | null;

  // Per-sector markup % — international + charter (default 10)
  markupPct?:        number | null;
  // Per-sector terms & conditions
  termAndCondition?: string | null;
  // Charter only — free-text route lives in sectorName; this is the aircraft kind
  aircraftType?:     CharterAircraftType | null;

  vatRateSnapshot:   number;
  routeType:         AirlineRouteType;

  economySellingNPR:    number;
  economySellingUSD:    number;
  businessSellingNPR:   number;
  businessSellingUSD:   number;

  commissionSellingNPR: number;
  commissionSellingUSD: number;

  currency: string;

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
  airlineType:        AirlineType;
  serviceType:        AirlineServiceType;
  sectors:            AirlineSectorV2[];
  vatRate:            number;
  markupPct?:         number;           // default 10 for international / charter, from group for local/foreigner
  termAndCondition?:  string | null;    // international only: ticket terms & conditions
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

  @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
  fiscalYearId: string | null;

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

  // ── Rate columns ─────────────────────────────────────────────────────────────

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

  /** Transport only: pick-up time in 24-hour "HH:mm". */
  @Column({ name: 'pickup_time', type: 'varchar', length: 5, nullable: true })
  pickupTime: string | null;

  // ── Activities ───────────────────────────────────────────────────────────────

  @Column({ name: 'service_activities', type: 'jsonb', nullable: true })
  serviceActivities: ServiceActivity[] | null;

  // ── Agent Pricing ─────────────────────────────────────────────────────────────
  // Stored as JSONB; each entry has { id, agent, currency, markup }
  // Selling price = nett × (1 + markup / 100)

  @Column({ name: 'agent_pricing', type: 'jsonb', nullable: true })
  agentPricing: ServiceAgentPricing[] | null;

  // ── Meta ─────────────────────────────────────────────────────────────────────

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: ServiceStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
  @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}