export declare class VendorInvoice {
    id: string;
    invoiceNumber: string;
    vendorId: string;
    poId: string;
    invoiceDate: Date;
    dueDate: Date;
    totalAmount: number;
    paidAmount: number;
    currency: string;
    status: string;
    notes: string;
    createdAt: Date;
    updatedAt: Date;
}
