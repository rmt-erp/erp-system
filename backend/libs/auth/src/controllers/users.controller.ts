import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Param,
    Req,
    UseInterceptors,
    UploadedFile,
    ParseUUIDPipe,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { Request } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { extractOriginFromHeaders } from '@app/common';
import { UsersService, CreateUserDto, UpdateUserDto } from '../services/users.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/permissions.decorator';
import { AssignRolesDto } from '../dto/roles.dto';
import { SetUserPasswordDto, SetUserStatusDto } from '../dto/user-admin.dto';
import { UpdateOwnProfileDto } from '../dto/update-own-profile.dto';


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

    /**
     * Self-service: a user edits their OWN name / phone from the Profile page.
     * No @RequirePermission on purpose — it only ever acts on the caller's own
     * account and only on these fields (see UpdateOwnProfileDto), so it cannot be
     * used to change roles, department or status. MUST stay declared before
     * `@Patch(':id')` below, otherwise "me" is matched as an id.
     */
    @Patch('me')
    @ApiOperation({ summary: 'Update my own profile (first name, last name, phone)' })
    updateMe(@CurrentUser('id') userId: string, @Body() dto: UpdateOwnProfileDto) {
        return this.usersService.updateOwnProfile(userId, dto);
    }

    /**
     * Backs @mention autocomplete in comment composers (itinerary day
     * accordion, costing sheet, booking discussion thread). No
     * @RequirePermission on purpose — every authenticated user needs to be
     * able to tag a colleague even without `users.view`; the service layer
     * only returns name/email/avatar, nothing sensitive. Registered ahead
     * of the `:id` route below so "mentionable" isn't swallowed as a uuid
     * param.
     */
    @Get('mentionable')
    @ApiOperation({ summary: 'Lightweight active-user directory for @mention pickers' })
    findMentionable() {
        return this.usersService.findMentionable();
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
        @CurrentUser() actor: { id: string; roles?: string[] },
    ) {
        return this.usersService.update(id, dto, actor);
    }

    @Patch(':id/status')
    @ApiOperation({
        summary: 'Enable or disable a user account',
        description:
            'Disabled users cannot sign in and lose API access immediately. ' +
            'You cannot disable yourself, and only a super admin can change the status ' +
            'of another super admin.',
    })
    @RequirePermission('users.manage')
    setStatus(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: SetUserStatusDto,
        @CurrentUser() actor: { id: string; roles?: string[] },
    ) {
        return this.usersService.setStatus(id, dto.isActive, actor);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete user' })
    @HttpCode(HttpStatus.NO_CONTENT)
    @RequirePermission('users.manage')
    delete(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.delete(id);
    }


    @Post(':id/reset-password')
    @ApiOperation({
        summary: 'Admin-triggered password reset',
        description:
            'Generates a new password reset token for the user and emails them a reset ' +
            'link via the configured SMTP account (e.g. a Gmail address + Google App ' +
            'Password from the environment). The user sets their own new password by ' +
            'following the link, the same way self-service "forgot password" works.',
    })
    @RequirePermission('users.manage')
    resetPassword(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
        // Build the reset link against whichever admin frontend (localhost,
        // admin-dev, admin-uat) the request actually came from.
        const origin = extractOriginFromHeaders(req.headers);
        return this.usersService.resetPassword(id, origin);
    }

    @Post(':id/set-password')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "Super admin: set a user's password directly",
        description:
            'Sets the password immediately, without sending an email. Restricted to super ' +
            'admins. The email-based reset (POST :id/reset-password) remains available.',
    })
    @RequirePermission('users.manage')
    setPassword(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: SetUserPasswordDto,
        @CurrentUser() actor: { id: string; roles?: string[] },
    ) {
        return this.usersService.setPassword(id, dto.newPassword, actor);
    }

    @Get(':id/roles')
    @ApiOperation({ summary: 'Get roles assigned to a user' })
    @RequirePermission('users.view')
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
    @RequirePermission('users.manage')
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
    @RequirePermission('users.manage')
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
    @RequirePermission('users.manage')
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