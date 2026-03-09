import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VendorContract } from '../entities/vendor-contract.entity';

@Injectable()
export class ContractsService {
    constructor(
        @InjectRepository(VendorContract)
        private readonly contractRepo: Repository<VendorContract>,
    ) { }

    async findAll() {
        return this.contractRepo.find({ order: { createdAt: 'DESC' } });
    }

    async findOne(id: string) {
        return this.contractRepo.findOne({ where: { id } });
    }

    async create(data: Partial<VendorContract>) {
        const contract = this.contractRepo.create(data);
        return this.contractRepo.save(contract);
    }
}
