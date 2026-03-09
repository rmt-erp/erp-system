import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'purchase_order_items', schema: 'vendor_schema' })
export class PurchaseOrderItem {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'po_id', type: 'uuid' })
    poId: string;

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

    @Column({ name: 'service_date', type: 'date', nullable: true })
    serviceDate: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
