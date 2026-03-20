import { ContractsService } from '../services/contracts.service';
export declare class ContractsController {
    private readonly contractsService;
    constructor(contractsService: ContractsService);
    findAll(): Promise<import("../entities/vendor-contract.entity").VendorContract[]>;
    findOne(id: string): Promise<import("../entities/vendor-contract.entity").VendorContract | null>;
    create(createContractDto: any): Promise<import("../entities/vendor-contract.entity").VendorContract>;
}
