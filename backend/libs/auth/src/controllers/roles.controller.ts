import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  RolesService,
  CreateRoleDto,
  UpdateRoleDto,
} from "../services/roles.service";
import { BulkRolePermissionDeltaDto } from "../dto/role-matrix.dto";

// ── Controller ────────────────────────────────────────────────────────────────

@ApiTags("Roles")
@ApiBearerAuth()
@Controller("roles")
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @ApiOperation({ summary: "List all roles with permissions" })
  // @RequirePermission('roles.view')
  findAll() {
    return this.rolesService.findAll();
  }

  @Get("permissions")
  @ApiOperation({ summary: "List all permissions grouped by module" })
  // @RequirePermission('roles.view')
  getPermissions() {
    return this.rolesService.getPermissionsByModule();
  }

  @Get(":id")
  @ApiOperation({ summary: "Get role by ID" })
  // @RequirePermission('roles.view')
  findOne(@Param("id", ParseUUIDPipe) id: string) {
    return this.rolesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: "Create new role" })
  // @RequirePermission('roles.manage')
  create(@Body() dto: CreateRoleDto) {
    return this.rolesService.create(dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update role permissions" })
  // @RequirePermission('roles.manage')
  update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    return this.rolesService.update(id, dto);
  }

  @Post("matrix/permissions/bulk")
  @ApiOperation({
    summary: "Apply a bulk permission delta for the current checkbox matrix",
  })
  // @RequirePermission('roles.manage')
  saveBulkPermissionDelta(@Body() dto: BulkRolePermissionDeltaDto) {
    return this.rolesService.saveBulkPermissionDelta(dto.roles);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete role" })
  // @RequirePermission('roles.manage')
  delete(@Param("id", ParseUUIDPipe) id: string) {
    return this.rolesService.delete(id);
  }
}
