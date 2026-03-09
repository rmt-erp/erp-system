import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Guide } from '../entities/guide.entity';

@Injectable()
export class GuidesService {
    constructor(@InjectRepository(Guide) private readonly guideRepo: Repository<Guide>) { }

    async findAll() { return this.guideRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.guideRepo.findOne({ where: { id } }); }
    async create(data: Partial<Guide>) { const item = this.guideRepo.create(data); return this.guideRepo.save(item); }
    async update(id: string, data: Partial<Guide>) { await this.guideRepo.update(id, data); return this.findOne(id); }
}
