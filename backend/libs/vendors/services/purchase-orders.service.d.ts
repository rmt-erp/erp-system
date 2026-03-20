import { Repository } from 'typeorm';
import { PurchaseOrder } from '../entities/purchase-order.entity';
export declare class PurchaseOrdersService {
    private readonly poRepo;
    constructor(poRepo: Repository<PurchaseOrder>);
    findAll(): Promise<PurchaseOrder[]>;
    findOne(id: string): Promise<PurchaseOrder | null>;
    create(data: Partial<PurchaseOrder>): Promise<PurchaseOrder>;
}
