import { ActivitiesService } from '../services/activities.service';
export declare class ActivitiesController {
    private readonly activitiesService;
    constructor(activitiesService: ActivitiesService);
    findAll(): Promise<import("../entities/activity.entity").Activity[]>;
    findOne(id: string): Promise<import("../entities/activity.entity").Activity | null>;
    create(dto: any): Promise<import("../entities/activity.entity").Activity>;
}
