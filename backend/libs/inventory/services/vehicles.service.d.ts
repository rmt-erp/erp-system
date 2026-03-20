import { Repository } from 'typeorm';
import { Vehicle } from '../entities/vehicle.entity';
export declare class VehiclesService {
    private readonly vehicleRepo;
    constructor(vehicleRepo: Repository<Vehicle>);
    findAll(): Promise<Vehicle[]>;
    findOne(id: string): Promise<Vehicle | null>;
    create(data: Partial<Vehicle>): Promise<Vehicle>;
    update(id: string, data: Partial<Vehicle>): Promise<Vehicle | null>;
}
