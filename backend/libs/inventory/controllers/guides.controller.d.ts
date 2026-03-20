import { GuidesService } from '../services/guides.service';
export declare class GuidesController {
    private readonly guidesService;
    constructor(guidesService: GuidesService);
    findAll(): Promise<import("../entities/guide.entity").Guide[]>;
    findOne(id: string): Promise<import("../entities/guide.entity").Guide | null>;
    create(dto: any): Promise<import("../entities/guide.entity").Guide>;
}
