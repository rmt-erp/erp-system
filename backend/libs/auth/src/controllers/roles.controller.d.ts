import { RolesService, CreateRoleDto, UpdateRoleDto } from '../services/roles.service';
import { UpdateRoleMatrixDto, BulkMatrixUpdateDto } from '../dto/role-matrix.dto';
export declare class RolesController {
    private readonly rolesService;
    constructor(rolesService: RolesService);
    findAll(): Promise<import("..").Role[]>;
    getMatrix(): Promise<{
        roles: Array<{
            id: string;
            name: string;
            displayName: string;
            description: string;
            isSystem: boolean;
            modules: Record<string, import("../dto/role-matrix.dto").AccessLevel>;
        }>;
        modules: string[];
    }>;
    getPermissions(): Promise<Record<string, import("..").Permission[]>>;
    findOne(id: string): Promise<import("..").Role>;
    create(dto: CreateRoleDto): Promise<import("..").Role>;
    update(id: string, dto: UpdateRoleDto): Promise<import("..").Role>;
    updateRoleMatrix(id: string, dto: UpdateRoleMatrixDto): Promise<any>;
    saveBulkMatrix(dto: BulkMatrixUpdateDto): Promise<any>;
    delete(id: string): Promise<void>;
}
//# sourceMappingURL=roles.controller.d.ts.map