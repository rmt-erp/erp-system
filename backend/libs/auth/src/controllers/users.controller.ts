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
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { UsersService, CreateUserDto, UpdateUserDto } from '../services/users.service';
import { CurrentUser } from '../decorators/current-user.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) { }

    @Get()
    @ApiOperation({ summary: 'List all users' })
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
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create new user' })
    create(@Body() dto: CreateUserDto) {
        return this.usersService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update user' })
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateUserDto,
    ) {
        return this.usersService.update(id, dto);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete user' })
    delete(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.delete(id);
    }

    @Post(':id/avatar')
    @ApiOperation({ summary: 'Upload user avatar' })
    @ApiConsumes('multipart/form-data')
    @ApiBody({
        schema: {
            type: 'object',
            properties: { file: { type: 'string', format: 'binary' } },
        },
    })
    @UseInterceptors(FileInterceptor('file'))
    async uploadAvatar(
        @Param('id', ParseUUIDPipe) id: string,
        @UploadedFile() file: Express.Multer.File,
    ) {
        // TODO: Upload to storage (local/S3) and get URL
        const avatarUrl = `/uploads/avatars/${file.filename || file.originalname}`;
        return this.usersService.updateAvatar(id, avatarUrl);
    }

    @Post('me/change-password')
    @ApiOperation({ summary: 'Change current user password' })
    changePassword(
        @CurrentUser('id') userId: string,
        @Body() body: { oldPassword: string; newPassword: string },
    ) {
        return this.usersService.changePassword(userId, body.oldPassword, body.newPassword);
    }
}
