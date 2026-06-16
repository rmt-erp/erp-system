import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Document } from '../entities/document.entity';

@Injectable()
export class DocumentsService {
    constructor(@InjectRepository(Document) private readonly documentRepo: Repository<Document>) { }

    async findAll() { return this.documentRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.documentRepo.findOne({ where: { id } }); }
    async create(data: Partial<Document>) { const item = this.documentRepo.create(data); return this.documentRepo.save(item); }
}
