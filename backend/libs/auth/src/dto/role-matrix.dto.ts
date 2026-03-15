import { IsArray, IsString, IsEnum, ValidateNested, IsObject } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export enum AccessLevel {
    NONE  = 'none',
    READ  = 'read',
    OWN   = 'own',
    ENTER = 'enter',
    FULL  = 'full',
}

export class ModuleAccessDto {
    @ApiProperty({ example: 'M1' })
    @IsString()
    module: string;

    @ApiProperty({ enum: AccessLevel })
    @IsEnum(AccessLevel)
    level: AccessLevel;
}

export class UpdateRoleMatrixDto {
    @ApiProperty({ type: [ModuleAccessDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ModuleAccessDto)
    moduleAccess: ModuleAccessDto[];
}

export class RoleMatrixEntryDto {
    @ApiProperty()
    @IsString()
    roleId: string;

    @ApiProperty({ type: [ModuleAccessDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ModuleAccessDto)
    moduleAccess: ModuleAccessDto[];
}

export class BulkMatrixUpdateDto {
    @ApiProperty({
        type: [RoleMatrixEntryDto],
        description: 'Array of role + module access pairs',
        example: [
            {
                roleId: 'uuid-role-1',
                moduleAccess: [
                    { module: 'M1', level: 'full' },
                    { module: 'M2', level: 'read' },
                ],
            },
        ],
    })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => RoleMatrixEntryDto)
    roles: RoleMatrixEntryDto[];
}