export declare class FinancialPolicy {
    id: string;
    tdsRate: number;
    vatRate: number;
    tdsAutoCalculate: boolean;
    vatAutoApply: boolean;
    paymentTermsDays: number;
    overdueAlertDays: number;
    defaultCommissionPct: number;
    showCommissionOnInvoice: boolean;
    commissionType: string;
    commissionFlatFee: number;
    commissionAppliesToVendor: boolean;
    commissionAppliesToAgent: boolean;
    commissionTiers: {
        upTo: number | null;
        pct: number;
    }[] | null;
    receiptPrefix: string;
    receiptFyCode: string;
    receiptDigits: number;
    invoicePrefix: string;
    invoiceFyCode: string;
    invoiceDigits: number;
    budgetPrefix: string;
    budgetFyCode: string;
    budgetDigits: number;
    extraSalesPrefix: string;
    extraSalesFyCode: string;
    extraSalesDigits: number;
    createdAt: Date;
    updatedAt: Date;
}
