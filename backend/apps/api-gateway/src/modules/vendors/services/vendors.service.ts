import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor } from '../entities/vendor.entity';

@Injectable()
export class VendorsService {
    constructor(
        @InjectRepository(Vendor)
        private readonly vendorRepo: Repository<Vendor>,
    ) { }

    async findAll(page = 1, limit = 10) {
        const [items, total] = await this.vendorRepo.findAndCount({
            skip: (page - 1) * limit,
            take: limit,
            order: { createdAt: 'DESC' },
        });
        return { items, total, page, limit };
    }

    async findOne(id: string) {
        return this.vendorRepo.findOne({ where: { id } });
    }

    async create(data: Partial<Vendor>) {
        const vendor = this.vendorRepo.create(data);
        return this.vendorRepo.save(vendor);
    }

    async update(id: string, data: Partial<Vendor>) {
        await this.vendorRepo.update(id, data);
        return this.findOne(id);
    }
}
