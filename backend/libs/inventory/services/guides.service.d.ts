import { Repository } from 'typeorm';
import { Guide } from '../entities/guide.entity';
export declare class GuidesService {
    private readonly guideRepo;
    constructor(guideRepo: Repository<Guide>);
    findAll(): Promise<Guide[]>;
    findOne(id: string): Promise<Guide | null>;
    create(data: Partial<Guide>): Promise<Guide>;
    update(id: string, data: Partial<Guide>): Promise<Guide | null>;
}
