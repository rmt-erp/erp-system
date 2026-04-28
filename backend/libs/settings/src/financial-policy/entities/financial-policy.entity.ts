import {
    Entity, PrimaryGeneratedColumn, Column,
    CreateDateColumn, UpdateDateColumn,
    ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { FiscalYear } from '../../fiscalYear/entities/fiscal-year.entity';

export interface TdsRule {
    id: string;          // client-generated uuid for stable keys
    label: string;       // e.g. "Contractor payments", "Technical services"
    rate: number;        // e.g. 10, 1.5
    description: string | null;
    isActive: boolean;
}

@Entity({ name: 'financial_policy' })
export class FinancialPolicy {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
    @Index({ unique: true })
    fiscalYearId: string | null;

    @ManyToOne(() => FiscalYear, { onDelete: 'CASCADE', nullable: true })
    @JoinColumn({ name: 'fiscal_year_id' })
    fiscalYear: FiscalYear | null;

    // ── Tax Rates ─────────────────────────────────────
    @Column({ name: 'tds_rate', type: 'decimal', precision: 5, scale: 2, default: 15 })
    tdsRate: number;

    @Column({ name: 'tds_rules', type: 'jsonb', nullable: true, default: null })
    tdsRules: TdsRule[] | null;

    @Column({ name: 'vat_rate', type: 'decimal', precision: 5, scale: 2, default: 13 })
    vatRate: number;

    @Column({ name: 'tds_auto_calculate', type: 'boolean', default: true })
    tdsAutoCalculate: boolean;

    @Column({ name: 'vat_auto_apply', type: 'boolean', default: true })
    vatAutoApply: boolean;

    // ── Payment Terms ─────────────────────────────────
    @Column({ name: 'payment_terms_days', type: 'int', default: 30 })
    paymentTermsDays: number;

    @Column({ name: 'overdue_alert_days', type: 'int', default: 7 })
    overdueAlertDays: number;

    // ── Commission Settings ───────────────────────────
    @Column({ name: 'default_commission_pct', type: 'decimal', precision: 5, scale: 2, default: 10 })
    defaultCommissionPct: number;

    @Column({ name: 'show_commission_on_invoice', type: 'boolean', default: true })
    showCommissionOnInvoice: boolean;

    @Column({ name: 'commission_type', type: 'varchar', length: 20, default: 'percentage' })
    commissionType: string; // 'percentage' | 'flat_fee' | 'tiered'

    @Column({ name: 'commission_flat_fee', type: 'decimal', precision: 10, scale: 2, default: 0 })
    commissionFlatFee: number;

    @Column({ name: 'commission_applies_to_vendor', type: 'boolean', default: true })
    commissionAppliesToVendor: boolean;

    @Column({ name: 'commission_applies_to_agent', type: 'boolean', default: true })
    commissionAppliesToAgent: boolean;

    // Tiered JSON: [{upTo: 10000, pct: 5}, {upTo: 50000, pct: 8}, {upTo: null, pct: 10}]
    @Column({ name: 'commission_tiers', type: 'jsonb', nullable: true, default: null })
    commissionTiers: { upTo: number | null; pct: number }[] | null;

    // ── Document Numbering ────────────────────────────
    @Column({ name: 'receipt_prefix', type: 'varchar', default: 'REC' })
    receiptPrefix: string;

    @Column({ name: 'receipt_fy_code', type: 'varchar', default: '2081' })
    receiptFyCode: string;

    @Column({ name: 'receipt_digits', type: 'int', default: 5 })
    receiptDigits: number;

    @Column({ name: 'invoice_prefix', type: 'varchar', default: 'INV' })
    invoicePrefix: string;

    @Column({ name: 'invoice_fy_code', type: 'varchar', default: '2081' })
    invoiceFyCode: string;

    @Column({ name: 'invoice_digits', type: 'int', default: 5 })
    invoiceDigits: number;

    @Column({ name: 'budget_prefix', type: 'varchar', default: 'BUD' })
    budgetPrefix: string;

    @Column({ name: 'budget_fy_code', type: 'varchar', default: '2081' })
    budgetFyCode: string;

    @Column({ name: 'budget_digits', type: 'int', default: 5 })
    budgetDigits: number;

    @Column({ name: 'extra_sales_prefix', type: 'varchar', default: 'EX' })
    extraSalesPrefix: string;

    @Column({ name: 'extra_sales_fy_code', type: 'varchar', default: '2081' })
    extraSalesFyCode: string;

    @Column({ name: 'extra_sales_digits', type: 'int', default: 5 })
    extraSalesDigits: number;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}