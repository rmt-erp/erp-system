import { Injectable } from '@nestjs/common';

@Injectable()
export class UtilsService {
    formatCurrency(amount: number, currency: string = 'USD'): string {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency,
        }).format(amount);
    }

    formatDate(date: Date | string, format: string = 'short'): string {
        const d = new Date(date);
        if (format === 'short') {
            return d.toLocaleDateString('en-US');
        }
        return d.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });
    }

    calculateDaysBetween(startDate: Date | string, endDate: Date | string): number {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end.getTime() - start.getTime());
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    slugify(text: string): string {
        return text
            .toLowerCase()
            .replace(/[^\w ]+/g, '')
            .replace(/ +/g, '-');
    }

    generateRandomCode(length: number = 8): string {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let result = '';
        for (let i = 0; i < length; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return result;
    }

    paginate<T>(items: T[], page: number, limit: number) {
        const startIndex = (page - 1) * limit;
        const endIndex = page * limit;

        return {
            data: items.slice(startIndex, endIndex),
            meta: {
                total: items.length,
                page,
                limit,
                totalPages: Math.ceil(items.length / limit),
            },
        };
    }
}
