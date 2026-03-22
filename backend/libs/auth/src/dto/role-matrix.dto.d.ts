export declare enum AccessLevel {
    NONE = "none",
    READ = "read",
    OWN = "own",
    ENTER = "enter",
    FULL = "full"
}
export declare class ModuleAccessDto {
    module: string;
    level: AccessLevel;
}
export declare class UpdateRoleMatrixDto {
    moduleAccess: ModuleAccessDto[];
}
export declare class RoleMatrixEntryDto {
    roleId: string;
    moduleAccess: ModuleAccessDto[];
}
export declare class BulkMatrixUpdateDto {
    roles: RoleMatrixEntryDto[];
}
//# sourceMappingURL=role-matrix.dto.d.ts.map