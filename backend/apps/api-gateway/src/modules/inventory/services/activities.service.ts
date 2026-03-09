import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Activity } from '../entities/activity.entity';

@Injectable()
export class ActivitiesService {
    constructor(@InjectRepository(Activity) private readonly activityRepo: Repository<Activity>) { }

    async findAll() { return this.activityRepo.find({ order: { createdAt: 'DESC' } }); }
    async findOne(id: string) { return this.activityRepo.findOne({ where: { id } }); }
    async create(data: Partial<Activity>) { const item = this.activityRepo.create(data); return this.activityRepo.save(item); }
    async update(id: string, data: Partial<Activity>) { await this.activityRepo.update(id, data); return this.findOne(id); }
}
