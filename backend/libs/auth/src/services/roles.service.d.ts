import { Repository } from "typeorm";
import { Role } from "../entities/role.entity";
import { Permission } from "../entities/permission.entity";
import { RolePermission } from "../entities/role-permission.entity";
import { UserRole } from "../entities/user-role.entity";
import { AccessLevel, ModuleAccessDto } from "../dto/role-matrix.dto";
export interface CreateRoleDto {
    name: string;
    displayName: string;
    description?: string;
    permissionIds?: string[];
}
export interface UpdateRoleDto {
    displayName?: string;
    description?: string;
    permissionIds?: string[];
}
export declare class RolesService {
    private readonly roleRepository;
    private readonly permissionRepository;
    private readonly rolePermissionRepository;
    private readonly userRoleRepository;
    constructor(roleRepository: Repository<Role>, permissionRepository: Repository<Permission>, rolePermissionRepository: Repository<RolePermission>, userRoleRepository: Repository<UserRole>);
    findAll(): Promise<Role[]>;
    findOne(id: string): Promise<Role>;
    getMatrix(): Promise<{
        roles: Array<{
            id: string;
            name: string;
            displayName: string;
            description: string;
            isSystem: boolean;
            modules: Record<string, AccessLevel>;
        }>;
        modules: string[];
    }>;
    updateRoleFromMatrix(roleId: string, moduleAccess: ModuleAccessDto[]): Promise<any>;
    saveBulkMatrix(matrix: Record<string, ModuleAccessDto[]>): Promise<any>;
    create(dto: CreateRoleDto): Promise<Role>;
    update(id: string, dto: UpdateRoleDto): Promise<Role>;
    delete(id: string): Promise<void>;
    findAllPermissions(): Promise<Permission[]>;
    getPermissionsByModule(): Promise<Record<string, Permission[]>>;
    private resolveAccessLevel;
    private assignPermissions;
}
//# sourceMappingURL=roles.service.d.ts.map