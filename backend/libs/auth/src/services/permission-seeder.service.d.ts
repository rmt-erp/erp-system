import { Repository } from 'typeorm';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { VendorCategory, RoomType, VehicleType, MealPlanCode, PermitType } from '../../../inventory/entities/inventory.entity';
export declare class PermissionSeederService {
    private readonly roleRepository;
    private readonly permissionRepository;
    private readonly rolePermissionRepository;
    private readonly userRepository;
    private readonly userRoleRepository;
    private readonly vendorCategoryRepository;
    private readonly roomTypeRepository;
    private readonly vehicleTypeRepository;
    private readonly mealPlanCodeRepository;
    private readonly permitTypeRepository;
    private readonly logger;
    constructor(roleRepository: Repository<Role>, permissionRepository: Repository<Permission>, rolePermissionRepository: Repository<RolePermission>, userRepository: Repository<User>, userRoleRepository: Repository<UserRole>, vendorCategoryRepository: Repository<VendorCategory>, roomTypeRepository: Repository<RoomType>, vehicleTypeRepository: Repository<VehicleType>, mealPlanCodeRepository: Repository<MealPlanCode>, permitTypeRepository: Repository<PermitType>);
    seedFromYaml(): Promise<void>;
    private seedPermissions;
    private seedRoles;
    private resolvePermissions;
    seedInventoryCategories(): Promise<void>;
    private seedSimpleList;
    private seedMealPlanCodes;
    seedSuperAdmin(): Promise<void>;
}
