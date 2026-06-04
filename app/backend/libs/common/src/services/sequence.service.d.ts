import { DataSource } from 'typeorm';
export declare class SequenceService {
    private readonly dataSource;
    private readonly logger;
    constructor(dataSource: DataSource);
    getNextSequence(prefix: string): Promise<string>;
}
export declare function generateSequenceNumber(prefix: string): Promise<string>;
//# sourceMappingURL=sequence.service.d.ts.map