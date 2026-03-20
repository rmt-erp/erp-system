import { Repository } from 'typeorm';
import { Activity } from '../entities/activity.entity';
export declare class ActivitiesService {
    private readonly activityRepo;
    constructor(activityRepo: Repository<Activity>);
    findAll(): Promise<Activity[]>;
    findOne(id: string): Promise<Activity | null>;
    create(data: Partial<Activity>): Promise<Activity>;
    update(id: string, data: Partial<Activity>): Promise<Activity | null>;
}
