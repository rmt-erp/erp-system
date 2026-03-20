import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthService } from './services/auth.service';
import { UsersService } from './services/users.service';
import { RolesService } from './services/roles.service';
import { PermissionSeederService } from './services/permission-seeder.service';

import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';

import { AuthController } from './controllers/auth.controller';
import { UsersController } from './controllers/users.controller';
import { RolesController } from './controllers/roles.controller';

import { User } from './entities/user.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { UserSession } from './entities/user-session.entity';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';

import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { AuditLogModule } from '../../settings/src/audit-log/audit-log.module';
import { InventoryModule } from '../../inventory/inventory.module';
import { VendorsModule } from '../../vendors/vendors.module';

@Global()
@Module({
    imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.registerAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                secret: configService.get('JWT_SECRET', 'super-secret-key'),
                signOptions: {
                    expiresIn: configService.get('JWT_EXPIRES_IN', '1d'),
                },
            }),
            inject: [ConfigService],
        }),
        TypeOrmModule.forFeature([
            User,
            Role,
            UserRole,
            UserSession,
            Permission,
            RolePermission,
        ]),
        AuditLogModule,
        InventoryModule,
        VendorsModule,
    ],
    controllers: [AuthController, UsersController, RolesController],
    providers: [
        {
            provide: APP_GUARD,
            useClass: JwtAuthGuard,
        },
        {
            provide: APP_GUARD,
            useClass: PermissionsGuard,
        },
        AuthService,
        UsersService,
        RolesService,
        PermissionSeederService,
        JwtStrategy,
        LocalStrategy,
    ],
    exports: [
        AuthService,
        UsersService,
        RolesService,
        PermissionSeederService,
        JwtModule,
        PassportModule,
    ],
})
export class AuthModule { }
