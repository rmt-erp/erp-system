"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var PermissionSeederService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PermissionSeederService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const bcrypt = require("bcrypt");
const role_entity_1 = require("../entities/role.entity");
const permission_entity_1 = require("../entities/permission.entity");
const role_permission_entity_1 = require("../entities/role-permission.entity");
const user_entity_1 = require("../entities/user.entity");
const user_role_entity_1 = require("../entities/user-role.entity");
let PermissionSeederService = PermissionSeederService_1 = class PermissionSeederService {
    constructor(roleRepository, permissionRepository, rolePermissionRepository, userRepository, userRoleRepository) {
        this.roleRepository = roleRepository;
        this.permissionRepository = permissionRepository;
        this.rolePermissionRepository = rolePermissionRepository;
        this.userRepository = userRepository;
        this.userRoleRepository = userRoleRepository;
        this.logger = new common_1.Logger(PermissionSeederService_1.name);
    }
    async seedFromYaml() {
        const configPath = path.join(process.cwd(), 'config', 'permissions.yml');
        if (!fs.existsSync(configPath)) {
            this.logger.error(`Config file not found: ${configPath}`);
            return;
        }
        const fileContent = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(fileContent);
        this.logger.log('Seeding permissions...');
        await this.seedPermissions(config.permissions);
        this.logger.log('Seeding roles...');
        await this.seedRoles(config.roles);
        this.logger.log('Permission seeding completed!');
    }
    async seedPermissions(permissions) {
        for (const perm of permissions) {
            const existing = await this.permissionRepository.findOne({
                where: { name: perm.name },
            });
            if (existing) {
                await this.permissionRepository.update(existing.id, {
                    displayName: perm.displayName,
                    module: perm.module,
                    action: perm.action,
                });
            }
            else {
                await this.permissionRepository.save({
                    name: perm.name,
                    displayName: perm.displayName,
                    module: perm.module,
                    action: perm.action,
                });
            }
        }
        this.logger.log(`Processed ${permissions.length} permissions`);
    }
    async seedRoles(roles) {
        const allPermissions = await this.permissionRepository.find();
        for (const roleConfig of roles) {
            let role = await this.roleRepository.findOne({
                where: { name: roleConfig.name },
            });
            if (role) {
                await this.roleRepository.update(role.id, {
                    displayName: roleConfig.displayName,
                    description: roleConfig.description,
                    isSystem: roleConfig.isSystem,
                });
            }
            else {
                role = await this.roleRepository.save({
                    name: roleConfig.name,
                    displayName: roleConfig.displayName,
                    description: roleConfig.description,
                    isSystem: roleConfig.isSystem,
                });
            }
            await this.rolePermissionRepository.delete({ roleId: role.id });
            const permissionsToAssign = this.resolvePermissions(roleConfig.permissions, allPermissions);
            for (const perm of permissionsToAssign) {
                await this.rolePermissionRepository.save({
                    roleId: role.id,
                    permissionId: perm.id,
                });
            }
            this.logger.log(`Role "${roleConfig.name}" assigned ${permissionsToAssign.length} permissions`);
        }
    }
    resolvePermissions(permissionConfig, allPermissions) {
        if (permissionConfig === '*') {
            return allPermissions;
        }
        const resolved = [];
        for (const pattern of permissionConfig) {
            if (pattern.endsWith('.*')) {
                const prefix = pattern.slice(0, -2);
                const matches = allPermissions.filter((p) => p.name.startsWith(prefix + '.'));
                resolved.push(...matches);
            }
            else if (pattern.includes('*.')) {
                const [module, , action] = pattern.split('.');
                const matches = allPermissions.filter((p) => p.module === module && p.action === action);
                resolved.push(...matches);
            }
            else {
                const match = allPermissions.find((p) => p.name === pattern);
                if (match)
                    resolved.push(match);
            }
        }
        return [...new Map(resolved.map((p) => [p.id, p])).values()];
    }
    async seedSuperAdmin() {
        this.logger.log('─── Superadmin Seeding ───────────────────────────────');
        const superAdminRole = await this.roleRepository.findOne({
            where: { name: 'super_admin' },
        });
        if (!superAdminRole) {
            this.logger.error('❌  super_admin role not found. Run permission seeding first (seedFromYaml).');
            return;
        }
        const existingAssignment = await this.userRoleRepository.findOne({
            where: { roleId: superAdminRole.id },
            relations: ['user'],
        });
        if (existingAssignment) {
            const existingEmail = existingAssignment.user?.email ?? '(unknown)';
            this.logger.warn(`⚠️   Superadmin already exists (email: ${existingEmail}). ` +
                'Skipping creation to maintain uniqueness.');
            return;
        }
        const email = (process.env.SUPERADMIN_EMAIL || 'superadmin@erp.local').trim();
        const password = (process.env.SUPERADMIN_PASSWORD || 'ChangeMe@1234!').trim();
        const firstName = (process.env.SUPERADMIN_FIRST_NAME || 'Super').trim();
        const lastName = (process.env.SUPERADMIN_LAST_NAME || 'Admin').trim();
        this.logger.log(`Creating superadmin: ${email}`);
        const emailConflict = await this.userRepository.findOne({ where: { email } });
        if (emailConflict) {
            this.logger.error(`❌  A user with email "${email}" already exists but has no super_admin role. ` +
                'Resolve the conflict manually or set a different SUPERADMIN_EMAIL.');
            return;
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const superAdminUser = this.userRepository.create({
            email,
            passwordHash,
            firstName,
            lastName,
            isActive: true,
            isEmailVerified: true,
            emailVerificationToken: null,
            passwordResetToken: null,
            passwordResetExpiry: null,
        });
        const savedUser = await this.userRepository.save(superAdminUser);
        const userRole = this.userRoleRepository.create({
            userId: savedUser.id,
            roleId: superAdminRole.id,
            assignedBy: savedUser.id,
        });
        await this.userRoleRepository.save(userRole);
        const totalPermissions = await this.permissionRepository.count();
        this.logger.log('═══════════════════════════════════════════════════════');
        this.logger.log('  ✅  Superadmin user created successfully!');
        this.logger.log(`  📧  Email    : ${email}`);
        this.logger.log(`  🔑  Password : ${'*'.repeat(password.length)}  (set via SUPERADMIN_PASSWORD env var)`);
        this.logger.log(`  👤  Name     : ${firstName} ${lastName}`);
        this.logger.log(`  🎭  Role     : super_admin  →  ${totalPermissions} permissions (full access)`);
        this.logger.log('  ⚠️   IMPORTANT: Change the default password after first login!');
        this.logger.log('═══════════════════════════════════════════════════════');
    }
};
exports.PermissionSeederService = PermissionSeederService;
exports.PermissionSeederService = PermissionSeederService = PermissionSeederService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(role_entity_1.Role)),
    __param(1, (0, typeorm_1.InjectRepository)(permission_entity_1.Permission)),
    __param(2, (0, typeorm_1.InjectRepository)(role_permission_entity_1.RolePermission)),
    __param(3, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(4, (0, typeorm_1.InjectRepository)(user_role_entity_1.UserRole)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], PermissionSeederService);
//# sourceMappingURL=permission-seeder.service.js.map