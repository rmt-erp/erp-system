import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vehicle } from '../entities/vehicle.entity';

@Injectable()
export class VehiclesService {
    constructor(@InjectRepository(Vehicle) private readonly vehicleRepo: Repository<Vehicle>) { }

    async findAll() { return this.vehicleRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.vehicleRepo.findOne({ where: { id } }); }
    async create(data: Partial<Vehicle>) { const item = this.vehicleRepo.create(data); return this.vehicleRepo.save(item); }
    async update(id: string, data: Partial<Vehicle>) { await this.vehicleRepo.update(id, data); return this.findOne(id); }
}
