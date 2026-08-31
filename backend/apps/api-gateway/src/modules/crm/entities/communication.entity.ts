import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
} from 'typeorm';

export enum CommunicationType {
    EMAIL = 'email',
    SMS = 'sms',
    WHATSAPP = 'whatsapp',
    CALL = 'call',
    MEETING = 'meeting',
}

export enum CommunicationDirection {
    INBOUND = 'inbound',
    OUTBOUND = 'outbound',
}

@Entity({ name: 'communications', schema: 'crm_schema' })
export class Communication {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string;

    @Column({ name: 'lead_id', type: 'uuid', nullable: true })
    leadId: string;

    @Column({ name: 'agent_id', type: 'uuid', nullable: true })
    agentId: string;

    @Column({ name: 'communication_type', type: 'enum', enum: CommunicationType })
    communicationType: CommunicationType;

    @Column({ type: 'enum', enum: CommunicationDirection, default: CommunicationDirection.OUTBOUND })
    direction: CommunicationDirection;

    @Column({ nullable: true })
    subject: string;

    @Column({ type: 'text', nullable: true })
    message: string;

    @Column({ name: 'template_id', type: 'uuid', nullable: true })
    templateId: string;

    // For calls
    @Column({ name: 'call_duration', nullable: true })
    callDuration: number;

    @Column({ name: 'call_recording_url', type: 'text', nullable: true })
    callRecordingUrl: string;

    @Column({ name: 'call_outcome', nullable: true })
    callOutcome: string;

    // Tracking
    @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
    sentAt: Date;

    @Column({ name: 'delivered_at', type: 'timestamptz', nullable: true })
    deliveredAt: Date;

    @Column({ name: 'opened_at', type: 'timestamptz', nullable: true })
    openedAt: Date;

    @Column({ name: 'clicked_at', type: 'timestamptz', nullable: true })
    clickedAt: Date;

    @Column({ name: 'sent_by', type: 'uuid', nullable: true })
    sentBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}