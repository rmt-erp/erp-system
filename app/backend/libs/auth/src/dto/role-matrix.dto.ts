import { IsArray, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty } from "@nestjs/swagger";

export class RolePermissionDeltaDto {
  @ApiProperty({ type: [String], required: false, default: [] })
  @IsArray()
  @IsString({ each: true })
  permissionIdsToAdd: string[] = [];

  @ApiProperty({ type: [String], required: false, default: [] })
  @IsArray()
  @IsString({ each: true })
  permissionIdsToRemove: string[] = [];
}

export class BulkRolePermissionDeltaDto {
  @ApiProperty({
    type: [Object],
    description: "Array of role permission deltas",
    example: [
      {
        roleId: "uuid-role-1",
        permissionIdsToAdd: ["uuid-permission-1"],
        permissionIdsToRemove: ["uuid-permission-2"],
      },
    ],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RolePermissionDeltaEntryDto)
  roles: RolePermissionDeltaEntryDto[];
}

export class RolePermissionDeltaEntryDto {
  @ApiProperty()
  @IsString()
  roleId: string;

  @ApiProperty({ type: RolePermissionDeltaDto })
  @ValidateNested()
  @Type(() => RolePermissionDeltaDto)
  delta: RolePermissionDeltaDto;
}
