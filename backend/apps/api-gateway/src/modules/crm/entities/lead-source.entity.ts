import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    DeleteDateColumn,
} from 'typeorm';

// Backs the dynamic "Lead Source" dropdown on the Lead form (replaces the
// old hardcoded LeadSource enum on Lead). Same shape/CRUD pattern as
// inventory_schema's NamedItem lookups (ProductType, RoomType, etc.) —
// see inventory.entity.ts — but scoped to crm_schema since lead sources are
// CRM business configuration, not warehouse/vendor inventory.
//
// "Agent" is seeded as a default row (see migration) and is treated
// specially by the frontend: selecting it reveals the Agent picker
// (backed by inventory_schema.agents) on the Lead form.
@Entity({ schema: 'crm_schema', name: 'lead_sources' })
export class LeadSource {
    @PrimaryGeneratedColumn('uuid') id: string;

    @Column({ type: 'varchar', length: 255 }) name: string;

    // Marks the row that should behave as "Agent" (default-selected on the
    // Lead form, reveals the Agent picker). Only one row should have this
    // set true; enforced in LeadSourcesService rather than a DB constraint
    // so it can be safely disabled/moved by an admin without a migration.
    @Column({ name: 'is_agent_source', type: 'boolean', default: false })
    isAgentSource: boolean;

    @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
    @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
    @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' }) deletedAt: Date | null;
}