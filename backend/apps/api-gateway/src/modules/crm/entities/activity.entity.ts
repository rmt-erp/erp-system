import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'activities', schema: 'crm_schema' })
export class Activity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string;

    @Column({ name: 'lead_id', type: 'uuid', nullable: true })
    leadId: string;

    // Phase 4, item 1: agents (B2B partners) get the same nullable FK
    // pattern as customerId/leadId above rather than a parallel activity
    // system — see vendors/ Agent 360 view.
    @Column({ name: 'agent_id', type: 'uuid', nullable: true })
    agentId: string;

    @Column({ name: 'activity_type' })
    activityType: string;

    @Column()
    subject: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ name: 'scheduled_at', type: 'timestamptz', nullable: true })
    scheduledAt: Date;

    @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
    completedAt: Date;

    @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
    assignedTo: string;

    @Column({ default: 'pending' })
    status: string;

    @Column({ default: 'medium' })
    priority: string;

    @Column({ type: 'text', nullable: true })
    outcome: string;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}