import { Repository } from 'typeorm';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
export declare class PermissionSeederService {
    private readonly roleRepository;
    private readonly permissionRepository;
    private readonly rolePermissionRepository;
    private readonly userRepository;
    private readonly userRoleRepository;
    private readonly logger;
    constructor(roleRepository: Repository<Role>, permissionRepository: Repository<Permission>, rolePermissionRepository: Repository<RolePermission>, userRepository: Repository<User>, userRoleRepository: Repository<UserRole>);
    seedFromYaml(): Promise<void>;
    private seedPermissions;
    private seedRoles;
    private resolvePermissions;
    seedSuperAdmin(): Promise<void>;
}
//# sourceMappingURL=permission-seeder.service.d.ts.map