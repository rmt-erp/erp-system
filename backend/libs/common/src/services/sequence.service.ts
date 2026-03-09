import { Injectable } from '@nestjs/common';

let sequences: { [key: string]: number } = {};

@Injectable()
export class SequenceService {
    async getNextSequence(prefix: string): Promise<string> {
        const date = new Date();
        const year = date.getFullYear().toString().slice(-2);
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const key = `${prefix}${year}${month}`;

        if (!sequences[key]) {
            sequences[key] = 0;
        }

        sequences[key]++;
        const seq = sequences[key].toString().padStart(5, '0');

        return `${key}${seq}`;
    }
}

// Standalone function for use outside DI context
export async function generateSequenceNumber(prefix: string): Promise<string> {
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const key = `${prefix}${year}${month}`;

    if (!sequences[key]) {
        sequences[key] = 0;
    }

    sequences[key]++;
    const seq = sequences[key].toString().padStart(5, '0');

    return `${key}${seq}`;
}
