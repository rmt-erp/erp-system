import { Repository } from 'typeorm';
import { VendorContract } from '../entities/vendor-contract.entity';
export declare class ContractsService {
    private readonly contractRepo;
    constructor(contractRepo: Repository<VendorContract>);
    findAll(): Promise<VendorContract[]>;
    findOne(id: string): Promise<VendorContract | null>;
    create(data: Partial<VendorContract>): Promise<VendorContract>;
}
