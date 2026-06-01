import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Package } from '../entities/package.entity';

@Injectable()
export class PackagesService {
    constructor(
        @InjectRepository(Package)
        private readonly packageRepo: Repository<Package>,
    ) { }

    async findAll(page = 1, limit = 10) {
        const [items, total] = await this.packageRepo.findAndCount({
            skip: (page - 1) * limit,
            take: limit,
            order: { createdAt: 'DESC' },
        });
        return { items, total, page, limit };
    }

    async findOne(id: string) {
        return this.packageRepo.findOne({ where: { id } });
    }

    async create(data: Partial<Package>) {
        const pkg = this.packageRepo.create(data);
        return this.packageRepo.save(pkg);
    }

    async update(id: string, data: Partial<Package>) {
        await this.packageRepo.update(id, data);
        return this.findOne(id);
    }
}
