import { HotelsService } from '../services/hotels.service';
export declare class HotelsController {
    private readonly hotelsService;
    constructor(hotelsService: HotelsService);
    findAll(): Promise<import("../entities/hotel.entity").Hotel[]>;
    findOne(id: string): Promise<import("../entities/hotel.entity").Hotel | null>;
    create(dto: any): Promise<import("../entities/hotel.entity").Hotel>;
    update(id: string, dto: any): Promise<import("../entities/hotel.entity").Hotel | null>;
}
