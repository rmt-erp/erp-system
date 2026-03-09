import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Hotel } from '../entities/hotel.entity';

@Injectable()
export class HotelsService {
    constructor(@InjectRepository(Hotel) private readonly hotelRepo: Repository<Hotel>) { }

    async findAll() { return this.hotelRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.hotelRepo.findOne({ where: { id } }); }
    async create(data: Partial<Hotel>) { const item = this.hotelRepo.create(data); return this.hotelRepo.save(item); }
    async update(id: string, data: Partial<Hotel>) { await this.hotelRepo.update(id, data); return this.findOne(id); }
}
