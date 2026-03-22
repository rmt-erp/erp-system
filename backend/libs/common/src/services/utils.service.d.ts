export declare class UtilsService {
    formatCurrency(amount: number, currency?: string): string;
    formatDate(date: Date | string, format?: string): string;
    calculateDaysBetween(startDate: Date | string, endDate: Date | string): number;
    slugify(text: string): string;
    generateRandomCode(length?: number): string;
    paginate<T>(items: T[], page: number, limit: number): {
        data: T[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    };
}
//# sourceMappingURL=utils.service.d.ts.map