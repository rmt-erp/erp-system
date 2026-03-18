import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Param,
    UseInterceptors,
    UploadedFile,
    ParseUUIDPipe,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { UsersService, CreateUserDto, UpdateUserDto } from '../services/users.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/permissions.decorator';
import { AssignRolesDto } from '../dto/roles.dto';


@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) { }

    @Get()
    @ApiOperation({ summary: 'List all users' })
    @RequirePermission('users.view')
    findAll() {
        return this.usersService.findAll();
    }

    @Get('me')
    @ApiOperation({ summary: 'Get current user profile' })
    getMe(@CurrentUser('id') userId: string) {
        return this.usersService.findOne(userId);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get user by ID' })
    @RequirePermission('users.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create new user' })
    @RequirePermission('users.manage')
    create(@Body() dto: CreateUserDto) {
        return this.usersService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update user' })
    @RequirePermission('users.manage')
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateUserDto,
    ) {
        return this.usersService.update(id, dto);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete user' })
    @HttpCode(HttpStatus.NO_CONTENT)
    @RequirePermission('users.manage')
    delete(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.delete(id);
    }


    @Get(':id/roles')
    @ApiOperation({ summary: 'Get roles assigned to a user' })
    // @RequirePermission('users.view')
    getUserRoles(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.getUserRoles(id);
    }

    @Post(':id/roles')
    @ApiOperation({
        summary: 'Set roles for a user (replaces all existing roles)',
        description:
            'Completely replaces the user\'s current roles with the provided list. ' +
            'Pass an empty array to remove all roles.',
    })
    // @RequirePermission('users.manage')
    setRoles(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: AssignRolesDto,
        @CurrentUser('id') assignedBy: string,
    ) {
        return this.usersService.setRoles(id, dto.roleIds, assignedBy);
    }

    @Patch(':id/roles/add')
    @ApiOperation({
        summary: 'Add roles to a user (keeps existing roles)',
        description: 'Adds the provided roles without removing existing ones. Safe to call multiple times.',
    })
    // @RequirePermission('users.manage')
    addRoles(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: AssignRolesDto,
        @CurrentUser('id') assignedBy: string,
    ) {
        return this.usersService.addRoles(id, dto.roleIds, assignedBy);
    }

    @Patch(':id/roles/remove')
    @ApiOperation({
        summary: 'Remove specific roles from a user',
        description: 'Removes only the provided roles; leaves any other assigned roles intact.',
    })
    // @RequirePermission('users.manage')
    removeRoles(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: AssignRolesDto,
    ) {
        return this.usersService.removeRoles(id, dto.roleIds);
    }


    // @Post(':id/avatar')
    // @ApiOperation({ summary: 'Upload user avatar' })
    // @ApiConsumes('multipart/form-data')
    // @ApiBody({
    //     schema: {
    //         type: 'object',
    //         properties: { file: { type: 'string', format: 'binary' } },
    //     },
    // })
    // @UseInterceptors(FileInterceptor('file'))
    // async uploadAvatar(
    //     @Param('id', ParseUUIDPipe) id: string,
    //     @UploadedFile() file: Express.Multer.File,
    // ) {
    //     // TODO: Upload to storage (local/S3) and get URL
    //     const avatarUrl = `/uploads/avatars/${file.filename || file.originalname}`;
    //     return this.usersService.updateAvatar(id, avatarUrl);
    // }

    @Post('me/change-password')
    @ApiOperation({ summary: 'Change current user password' })
    changePassword(
        @CurrentUser('id') userId: string,
        @Body() body: { oldPassword: string; newPassword: string },
    ) {
        return this.usersService.changePassword(userId, body.oldPassword, body.newPassword);
    }
}
