import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RolesService, CreateRoleDto, UpdateRoleDto } from '../services/roles.service';
import { RequirePermission } from '../decorators/permissions.decorator';
import { UpdateRoleMatrixDto, BulkMatrixUpdateDto } from '../dto/role-matrix.dto';

// ── Controller ────────────────────────────────────────────────────────────────

@ApiTags('Roles')
@ApiBearerAuth()
@Controller('roles')
export class RolesController {
    constructor(private readonly rolesService: RolesService) {}

    @Get()
    @ApiOperation({ summary: 'List all roles with permissions' })
    // @RequirePermission('roles.view')
    findAll() {
        return this.rolesService.findAll();
    }

    @Get('matrix')
    @ApiOperation({ summary: 'Get full access matrix (roles × modules)' })
    // @RequirePermission('roles.view')
    getMatrix() {
        return this.rolesService.getMatrix();
    }

    @Get('permissions')
    @ApiOperation({ summary: 'List all permissions grouped by module' })
    // @RequirePermission('roles.view')
    getPermissions() {
        return this.rolesService.getPermissionsByModule();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get role by ID' })
    // @RequirePermission('roles.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.rolesService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create new role' })
    // @RequirePermission('roles.manage')
    create(@Body() dto: CreateRoleDto) {
        return this.rolesService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update role permissions' })
    // @RequirePermission('roles.manage')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
        return this.rolesService.update(id, dto);
    }

    @Patch(':id/matrix')
    @ApiOperation({ summary: 'Update a single role via access level matrix' })
    // @RequirePermission('roles.manage')
    updateRoleMatrix(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateRoleMatrixDto,
    ) {
        return this.rolesService.updateRoleFromMatrix(id, dto.moduleAccess);
    }

    @Post('matrix/bulk')
    @ApiOperation({ summary: 'Save the full matrix from the frontend UI in one call' })
    // @RequirePermission('roles.manage')
    saveBulkMatrix(@Body() dto: BulkMatrixUpdateDto) {
        // Convert array shape → Record shape for service
        const matrix = Object.fromEntries(
            dto.roles.map((r) => [r.roleId, r.moduleAccess]),
        );
        return this.rolesService.saveBulkMatrix(matrix);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete role' })
    // @RequirePermission('roles.manage')
    delete(@Param('id', ParseUUIDPipe) id: string) {
        return this.rolesService.delete(id);
    }
}