import { PurchaseOrdersService } from '../services/purchase-orders.service';
export declare class PurchaseOrdersController {
    private readonly poService;
    constructor(poService: PurchaseOrdersService);
    findAll(): Promise<import("../entities/purchase-order.entity").PurchaseOrder[]>;
    findOne(id: string): Promise<import("../entities/purchase-order.entity").PurchaseOrder | null>;
    create(createPODto: any): Promise<import("../entities/purchase-order.entity").PurchaseOrder>;
}
