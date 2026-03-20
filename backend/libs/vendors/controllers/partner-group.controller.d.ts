import { Repository } from 'typeorm';
import { VendorPartnerGroup } from '../entities/vendor.entity';
import { CreatePartnerGroupDto, UpdatePartnerGroupDto } from '../dto/partner-group.dto';
export declare class PartnerGroupController {
    private readonly repo;
    constructor(repo: Repository<VendorPartnerGroup>);
    findAll(categoryId?: string): Promise<VendorPartnerGroup[]>;
    create(dto: CreatePartnerGroupDto): Promise<VendorPartnerGroup>;
    update(id: string, dto: UpdatePartnerGroupDto): Promise<VendorPartnerGroup>;
    remove(id: string): Promise<void>;
}
