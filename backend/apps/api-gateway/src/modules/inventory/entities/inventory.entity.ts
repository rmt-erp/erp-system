// entities/inventory.entities.ts
import {
    Entity, PrimaryGeneratedColumn, Column,
    CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';

// ── Simple draggable list items ───────────────────────────────────────────────

@Entity({ schema: 'inventory_schema', name: 'vendor_categories' })
export class VendorCategory {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'room_types' })
export class RoomType {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'int', nullable: true }) capacity: number | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'vehicle_types' })
export class VehicleType {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'markup_percentage', type: 'decimal', precision: 6, scale: 2, default: 0 }) markupPercentage: number;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'min_capacity', type: 'int', nullable: true }) minCapacity: number | null;
    @Column({ name: 'max_capacity', type: 'int', nullable: true }) maxCapacity: number | null;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'product_types' })
export class ProductType {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Meal Plan Codes (code + name) ─────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'meal_plan_codes' })
export class MealPlanCode {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 10, unique: true }) code: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Destination Codes ─────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'destination_codes' })
export class DestinationCode {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 10, unique: true }) code: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 50, nullable: true }) type: string | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── World Area Codes ──────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'world_area_codes' })
export class WorldAreaCode {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 10, unique: true }) code: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Season Definitions ────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'season_definitions' })
export class SeasonDefinition {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 255, nullable: true }) months: string | null;
    @Column({ name: 'rate_multiplier', type: 'decimal', precision: 4, scale: 2, default: 1.00 }) rateMultiplier: number;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Passenger Type Thresholds ─────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'passenger_type_thresholds' })
export class PassengerTypeThreshold {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 50, unique: true }) category: string;
    @Column({ name: 'min_pax', type: 'int' }) minPax: number;
    @Column({ name: 'max_pax', type: 'int', nullable: true }) maxPax: number | null;
    @Column({ type: 'varchar', length: 255, nullable: true }) description: string | null;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'units' })
export class Unit {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'package_bases' })
export class PackageBasis {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'pax_size', type: 'int', nullable: true }) paxSize: number | null;
    @Column({ name: 'is_group', type: 'boolean', default: false }) isGroup: boolean;
    @Column({ name: 'min_pax_size', type: 'int', nullable: true }) minPaxSize: number | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Sales Persons ─────────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'sales_persons' })
export class SalesPerson {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
    @Column({ type: 'varchar', length: 50, nullable: true }) phone: string | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @Column({ name: 'image_url', type: 'varchar', length: 1000, nullable: true }) imageUrl: string | null;
    @Column({ name: 'resource_urls', type: 'text', array: true, default: [] }) resourceUrls: string[];
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Road Captain ──────────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'road_captains' })
export class RoadCaptain {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
    @Column({ type: 'varchar', length: 50, nullable: true }) phone: string | null;
    @Column({ name: 'image_url', type: 'varchar', length: 1000, nullable: true }) imageUrl: string | null;
    @Column({ name: 'resource_urls', type: 'text', array: true, default: [] }) resourceUrls: string[];
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── In-house Vehicle ──────────────────────────────────────────────────────────
// Company-owned vehicles (as opposed to vehicles registered under a transport
// vendor). Each can be tied to a default road captain; the booking itinerary's
// Vehicle Number dropdown lists these and pre-fills the road captain from here.
export const INHOUSE_VEHICLE_CONDITIONS = ['working', 'in_repair', 'damaged'] as const;
export type InhouseVehicleCondition = (typeof INHOUSE_VEHICLE_CONDITIONS)[number];

@Entity({ schema: 'inventory_schema', name: 'inhouse_vehicles' })
export class InhouseVehicle {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ name: 'vehicle_number', type: 'varchar', length: 50 }) vehicleNumber: string;
    @Column({ name: 'vehicle_name', type: 'varchar', length: 255, nullable: true }) vehicleName: string | null;
    @Column({ name: 'vehicle_type_id', type: 'uuid', nullable: true }) vehicleTypeId: string | null;
    @Column({ name: 'road_captain_id', type: 'uuid', nullable: true }) roadCaptainId: string | null;
    @Column({ name: 'condition', type: 'varchar', length: 20, nullable: true }) condition: InhouseVehicleCondition | null;
    // Document expiry dates (YYYY-MM-DD). Drive the Transport department's expiry notifications + alerts.
    @Column({ name: 'blue_book_expiry', type: 'date', nullable: true }) blueBookExpiry: string | null;
    @Column({ name: 'insurance_expiry', type: 'date', nullable: true }) insuranceExpiry: string | null;
    @Column({ name: 'road_tax_expiry', type: 'date', nullable: true }) roadTaxExpiry: string | null;
    @Column({ name: 'route_permit_expiry', type: 'date', nullable: true }) routePermitExpiry: string | null;
    @Column({ name: 'pollution_expiry', type: 'date', nullable: true }) pollutionExpiry: string | null;
    @Column({ name: 'resource_urls', type: 'text', array: true, default: [] }) resourceUrls: string[];
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Vehicle Consultant ────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'vehicle_consultants' })
export class VehicleConsultant {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
    @Column({ type: 'varchar', length: 50, nullable: true }) phone: string | null;
    @Column({ name: 'image_url', type: 'varchar', length: 1000, nullable: true }) imageUrl: string | null;
    @Column({ name: 'resource_urls', type: 'text', array: true, default: [] }) resourceUrls: string[];
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Agents (expanded) ─────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'agents' })
export class Agent {
    @PrimaryGeneratedColumn('uuid') id: string;

    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'agency_address', type: 'text', nullable: true }) agencyAddress: string | null;
    @Column({ name: 'contact_person', type: 'varchar', length: 255, nullable: true }) contactPerson: string | null;
    @Column({ name: 'contact_number', type: 'varchar', length: 50, nullable: true }) contactNumber: string | null;
    @Column({ name: 'email_id', type: 'varchar', length: 255, nullable: true }) emailId: string | null;
    @Column({ name: 'invoicing_email_id', type: 'varchar', length: 255, nullable: true }) invoicingEmailId: string | null;
    @Column({ name: 'invoicing_currency', type: 'varchar', length: 10, default: 'USD' }) invoicingCurrency: string;
    @Column({ name: 'markup_pct', type: 'decimal', precision: 6, scale: 2, default: 0 }) markupPct: number;
    @Column({ name: 'pricing_type', type: 'varchar', length: 20, default: 'default' }) pricingType: 'default' | 'agent';
    @Column({ name: 'credit_facility', type: 'boolean', default: false }) creditFacility: boolean;
    @Column({ name: 'credit_terms', type: 'varchar', length: 500, nullable: true }) creditTerms: string | null;
    @Column({ name: 'invoicing_terms', type: 'text', nullable: true }) invoicingTerms: string | null;
    @Column({ name: 'payment_terms', type: 'text', nullable: true }) paymentTerms: string | null;
    @Column({ name: 'invoicing_company', type: 'varchar', length: 255, nullable: true }) invoicingCompany: string | null;
    @Column({ name: 'sales_person_id', type: 'uuid', nullable: true }) salesPersonId: string | null;
    @Column({ name: 'sales_person_ids', type: 'text', array: true, default: [] }) salesPersonIds: string[];
    /** @deprecated use invoicingCurrency */
    @Column({ type: 'varchar', length: 10, default: 'USD' }) currency: string;
    @Column({ name: 'logo_url', type: 'varchar', length: 1000, nullable: true }) logoUrl: string | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Transport Services ────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'transport_services' })
export class TransportService {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ name: 'service_name', type: 'varchar', length: 255 }) serviceName: string;
    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 }) rate: number;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Guide Roles ───────────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'guide_roles' })
export class GuideRole {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'min_capacity', type: 'int', nullable: true }) minCapacity: number | null;
    @Column({ name: 'max_capacity', type: 'int', nullable: true }) maxCapacity: number | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Guide Staff Member ────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'guide_staff_members' })
export class GuideStaffMember {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ name: 'guide_name', type: 'varchar', length: 255 }) guideName: string;
    @Column({ name: 'contact_number', type: 'varchar', length: 50, nullable: true }) contactNumber: string | null;
    @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
    @Column({ name: 'pan_no', type: 'varchar', length: 50, nullable: true }) panNo: string | null;
    @Column({ name: 'bank_name', type: 'varchar', length: 255, nullable: true }) bankName: string | null;
    @Column({ name: 'bank_number', type: 'varchar', length: 100, nullable: true }) bankNumber: string | null;
    @Column({ name: 'bank_branch', type: 'varchar', length: 255, nullable: true }) bankBranch: string | null;
    @Column({ name: 'service_ids', type: 'text', array: true, default: [] }) serviceIds: string[];
    @Column({ name: 'role_id', type: 'varchar', length: 255, nullable: true }) roleId: string | null;
    @Column({ name: 'role_name', type: 'varchar', length: 255, nullable: true }) roleName: string | null;
    @Column({ type: 'jsonb', default: [] }) licenses: Array<{ id?: string; type?: string; number?: string; expiryDate?: string }>;
    @Column({ type: 'jsonb', default: [] }) resources: Array<{ url: string; name: string }>;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

// ── Activity ──────────────────────────────────────────────────────────────────
@Entity({ schema: 'inventory_schema', name: 'activities' })
export class Activity {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ name: 'product_name', type: 'varchar', length: 255 }) productName: string;
    @Column({ type: 'text', nullable: true }) description: string | null;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'airport_sectors' })
export class AirportSector {
    @PrimaryGeneratedColumn('uuid') id: string;

    /** e.g. "KTM–DEL", "KTM–DOH" — used as the unique upsert key during import */
    @Column({ name: 'sector_name', type: 'varchar', length: 255, unique: true })
    sectorName: string;

    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date | null;
}

// ── Transport Partner Types ────────────────────────────────────────────────────
export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';