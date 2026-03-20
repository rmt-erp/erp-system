import { VendorService } from '../services/vendors.service';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
export declare class VendorController {
    private readonly svc;
    constructor(svc: VendorService);
    list(query: VendorQueryDto): Promise<import("../entities/vendor.entity").Vendor[]>;
    stats(): Promise<{
        categoryId: any;
        categoryName: any;
        count: number;
    }[]>;
    findOne(id: string): Promise<import("../entities/vendor.entity").Vendor>;
    create(dto: CreateVendorDto): Promise<import("../entities/vendor.entity").Vendor>;
    update(id: string, dto: UpdateVendorDto): Promise<import("../entities/vendor.entity").Vendor>;
    remove(id: string): Promise<void>;
}
