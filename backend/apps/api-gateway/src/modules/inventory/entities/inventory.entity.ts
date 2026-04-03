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
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}

@Entity({ schema: 'inventory_schema', name: 'permit_types' })
export class PermitType {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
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
    @Column({ type: 'varchar', length: 50, unique: true }) category: string; // FIT | GIT — unique, only one row per category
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
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}
 
@Entity({ schema: 'inventory_schema', name: 'agents' })
export class Agent {
    @PrimaryGeneratedColumn('uuid') id: string;
    @Column({ type: 'varchar', length: 255 }) name: string;
    @Column({ type: 'varchar', length: 10, default: 'USD' }) currency: string;
    @Column({ name: 'markup_pct', type: 'decimal', precision: 6, scale: 2, default: 0 }) markupPct: number;
    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at' }) deletedAt: Date;
}