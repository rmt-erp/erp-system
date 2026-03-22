import { Module, Global } from '@nestjs/common';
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
import { MealPlanCode, PermitType, RoomType, VehicleType, VendorCategory } from 'apps/api-gateway/src/modules/inventory/entities/inventory.entity';

// ✅ No longer imports AuditLogModule — RequestContextService is now in CommonModule (@Global)
// This breaks the auth ↔ settings circular dependency

@Global()
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN', '1d'),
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
      // ✅ Add these to satisfy PermissionSeederService dependencies
      RoomType,
      VehicleType,
      MealPlanCode,
      PermitType,
      VendorCategory,
    ]),


    // ✅ AuditLogModule removed — RequestContextService comes from CommonModule (global)
  ],
  controllers: [AuthController, UsersController, RolesController],
  providers: [
    JwtAuthGuard,
    PermissionsGuard,
    AuthService,
    UsersService,
    RolesService,
    PermissionSeederService,
    JwtStrategy,
    LocalStrategy,
  ],
  exports: [
    JwtAuthGuard,
    PermissionsGuard,
    AuthService,
    UsersService,
    RolesService,
    PermissionSeederService,
    JwtModule,
    PassportModule,
    TypeOrmModule,
  ],
})
export class AuthModule {}
