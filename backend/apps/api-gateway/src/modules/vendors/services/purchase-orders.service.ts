import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PurchaseOrder } from '../entities/purchase-order.entity';

@Injectable()
export class PurchaseOrdersService {
    constructor(
        @InjectRepository(PurchaseOrder)
        private readonly poRepo: Repository<PurchaseOrder>,
    ) { }

    async findAll() {
        return this.poRepo.find({ order: { createdAt: 'DESC' } });
    }

    async findOne(id: string) {
        return this.poRepo.findOne({ where: { id } });
    }

    async create(data: Partial<PurchaseOrder>) {
        const po = this.poRepo.create(data);
        return this.poRepo.save(po);
    }
}
