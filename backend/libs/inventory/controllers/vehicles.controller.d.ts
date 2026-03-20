import { VehiclesService } from '../services/vehicles.service';
export declare class VehiclesController {
    private readonly vehiclesService;
    constructor(vehiclesService: VehiclesService);
    findAll(): Promise<import("../entities/vehicle.entity").Vehicle[]>;
    findOne(id: string): Promise<import("../entities/vehicle.entity").Vehicle | null>;
    create(dto: any): Promise<import("../entities/vehicle.entity").Vehicle>;
    update(id: string, dto: any): Promise<import("../entities/vehicle.entity").Vehicle | null>;
}
