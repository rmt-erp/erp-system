import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Quotation } from './quotation.entity';

@Entity({ name: 'quotation_items', schema: 'crm_schema' })
export class QuotationItem {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'quotation_id', type: 'uuid' })
    quotationId: string;

    @Column({ name: 'item_type' })
    itemType: string;

    @Column({ type: 'text' })
    description: string;

    @Column({ default: 1 })
    quantity: number;

    @Column({ name: 'unit_price', type: 'decimal', precision: 12, scale: 2 })
    unitPrice: number;

    @Column({ name: 'total_price', type: 'decimal', precision: 12, scale: 2 })
    totalPrice: number;

    @Column({ default: 0 })
    sequence: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @ManyToOne(() => Quotation,(quotation: any) => quotation.items)
    @JoinColumn({ name: 'quotation_id' })
    quotation: Quotation;
}
