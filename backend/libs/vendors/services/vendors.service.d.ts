import { Repository } from 'typeorm';
import { Vendor } from '../entities/vendor.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
export declare class VendorService {
    private vendorRepo;
    private categoryRepo;
    constructor(vendorRepo: Repository<Vendor>, categoryRepo: Repository<VendorCategory>);
    list(query?: VendorQueryDto): Promise<Vendor[]>;
    stats(): Promise<{
        categoryId: any;
        categoryName: any;
        count: number;
    }[]>;
    findOne(id: string): Promise<Vendor>;
    listHotels(): Promise<Vendor[]>;
    create(dto: CreateVendorDto): Promise<Vendor>;
    update(id: string, dto: UpdateVendorDto): Promise<Vendor>;
    remove(id: string): Promise<void>;
    private generateCode;
}
