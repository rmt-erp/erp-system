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

// FIX: Use a RELATIVE path instead of the @app/inventory alias.
// The alias `@app/inventory` → `apps/api-gateway/src/modules/inventory` is defined
// in tsconfig.json, but NestJS CLI path-mapping can silently fail at runtime when
// a lib (libs/auth) imports from the apps layer via an alias.  The relative path is
// explicit and always resolves correctly.
// TypeORM deduplicates entity registrations by class reference, so having the same
// entity class in forFeature([]) of multiple modules is safe — it does NOT throw a
// "duplicate entity" error; each module just gets its own Repository token.
import {
  VendorCategory,
  RoomType,
  VehicleType,
  MealPlanCode,
  PermitType,
} from '../../../apps/api-gateway/src/modules/inventory/entities/inventory.entity';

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
      // FIX: PermissionSeederService injects repositories for these inventory entities.
      // Keep them here; the import is now a relative path (see above) so it resolves
      // reliably at runtime from inside the libs/ layer.
      VendorCategory,
      RoomType,
      VehicleType,
      MealPlanCode,
      PermitType,
    ]),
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