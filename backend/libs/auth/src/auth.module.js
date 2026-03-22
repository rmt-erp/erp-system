"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const jwt_1 = require("@nestjs/jwt");
const passport_1 = require("@nestjs/passport");
const typeorm_1 = require("@nestjs/typeorm");
const auth_service_1 = require("./services/auth.service");
const users_service_1 = require("./services/users.service");
const roles_service_1 = require("./services/roles.service");
const permission_seeder_service_1 = require("./services/permission-seeder.service");
const jwt_strategy_1 = require("./strategies/jwt.strategy");
const local_strategy_1 = require("./strategies/local.strategy");
const auth_controller_1 = require("./controllers/auth.controller");
const users_controller_1 = require("./controllers/users.controller");
const roles_controller_1 = require("./controllers/roles.controller");
const user_entity_1 = require("./entities/user.entity");
const role_entity_1 = require("./entities/role.entity");
const user_role_entity_1 = require("./entities/user-role.entity");
const user_session_entity_1 = require("./entities/user-session.entity");
const permission_entity_1 = require("./entities/permission.entity");
const role_permission_entity_1 = require("./entities/role-permission.entity");
const jwt_auth_guard_1 = require("./guards/jwt-auth.guard");
const permissions_guard_1 = require("./guards/permissions.guard");
let AuthModule = class AuthModule {
};
exports.AuthModule = AuthModule;
exports.AuthModule = AuthModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [
            passport_1.PassportModule.register({ defaultStrategy: 'jwt' }),
            jwt_1.JwtModule.registerAsync({
                imports: [config_1.ConfigModule],
                useFactory: (configService) => ({
                    secret: configService.getOrThrow('JWT_SECRET'),
                    signOptions: {
                        expiresIn: configService.get('JWT_EXPIRES_IN', '1d'),
                    },
                }),
                inject: [config_1.ConfigService],
            }),
            typeorm_1.TypeOrmModule.forFeature([
                user_entity_1.User,
                role_entity_1.Role,
                user_role_entity_1.UserRole,
                user_session_entity_1.UserSession,
                permission_entity_1.Permission,
                role_permission_entity_1.RolePermission,
            ]),
        ],
        controllers: [auth_controller_1.AuthController, users_controller_1.UsersController, roles_controller_1.RolesController],
        providers: [
            jwt_auth_guard_1.JwtAuthGuard,
            permissions_guard_1.PermissionsGuard,
            auth_service_1.AuthService,
            users_service_1.UsersService,
            roles_service_1.RolesService,
            permission_seeder_service_1.PermissionSeederService,
            jwt_strategy_1.JwtStrategy,
            local_strategy_1.LocalStrategy,
        ],
        exports: [
            jwt_auth_guard_1.JwtAuthGuard,
            permissions_guard_1.PermissionsGuard,
            auth_service_1.AuthService,
            users_service_1.UsersService,
            roles_service_1.RolesService,
            permission_seeder_service_1.PermissionSeederService,
            jwt_1.JwtModule,
            passport_1.PassportModule,
            typeorm_1.TypeOrmModule,
        ],
    })
], AuthModule);
//# sourceMappingURL=auth.module.js.map