import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DocumentTemplate } from '../entities/document-template.entity';

@Injectable()
export class TemplatesService {
    constructor(@InjectRepository(DocumentTemplate) private readonly templateRepo: Repository<DocumentTemplate>) { }

    async findAll() { return this.templateRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.templateRepo.findOne({ where: { id } }); }
    async create(data: Partial<DocumentTemplate>) { const item = this.templateRepo.create(data); return this.templateRepo.save(item); }
}
