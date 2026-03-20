import { Repository } from 'typeorm';
import { Hotel } from '../entities/hotel.entity';
export declare class HotelsService {
    private readonly hotelRepo;
    constructor(hotelRepo: Repository<Hotel>);
    findAll(): Promise<Hotel[]>;
    findOne(id: string): Promise<Hotel | null>;
    create(data: Partial<Hotel>): Promise<Hotel>;
    update(id: string, data: Partial<Hotel>): Promise<Hotel | null>;
}
