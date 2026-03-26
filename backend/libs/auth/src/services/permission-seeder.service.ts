import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import * as bcrypt from 'bcrypt';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
// Inventory lookup entities live in the apps layer — imported via relative path
// to avoid a cross-lib alias that wouldn't resolve in the CLI / seed context
import {
  VendorCategory,
  RoomType,
  VehicleType,
  MealPlanCode,
  PermitType,
} from '../../../../apps/api-gateway/src/modules/inventory/entities/inventory.entity';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface PermissionConfig {
  name: string;
  displayName: string;
  module: string;
  action: string;
}

interface RoleConfig {
  name: string;
  displayName: string;
  description: string;
  isSystem: boolean;
  permissions: string[] | '*';
}

interface PermissionsYaml {
  permissions: PermissionConfig[];
  roles: RoleConfig[];
}

// ── Seed data ─────────────────────────────────────────────────────────────────

const VENDOR_CATEGORY_SEEDS = [
  { name: 'Hotel / Lodge',    sortOrder: 0 },
  { name: 'Transport',        sortOrder: 1 },
  { name: 'Airline',          sortOrder: 2 },
  { name: 'Guide / Staff',    sortOrder: 3 },
  { name: 'DMC / Receptive',  sortOrder: 4 },
  { name: 'Activity',         sortOrder: 5 },
  { name: 'Miscellaneous',    sortOrder: 6 },
];

const ROOM_TYPE_SEEDS = [
  { name: 'Single',  sortOrder: 0 },
  { name: 'Double',  sortOrder: 1 },
  { name: 'Twin',    sortOrder: 2 },
  { name: 'Triple',  sortOrder: 3 },
  { name: 'Family',  sortOrder: 4 },
  { name: 'Suite',   sortOrder: 5 },
  { name: 'FOC',     sortOrder: 6 },
];

const VEHICLE_TYPE_SEEDS = [
  { name: 'Car (1-3 Pax)',       sortOrder: 0 },
  { name: 'Van (4-7 Pax)',       sortOrder: 1 },
  { name: 'Hi-Ace (7-12 Pax)',   sortOrder: 2 },
  { name: 'Coaster (14-20 Pax)', sortOrder: 3 },
  { name: 'Bus (28+ Pax)',       sortOrder: 4 },
  { name: '4WD',                 sortOrder: 5 },
  { name: 'Helicopter',          sortOrder: 6 },
];

const MEAL_PLAN_SEEDS = [
  { code: 'BB', name: 'Bed & Breakfast', sortOrder: 0 },
  { code: 'HB', name: 'Half Board',      sortOrder: 1 },
  { code: 'FB', name: 'Full Board',      sortOrder: 2 },
  { code: 'AI', name: 'All Inclusive',   sortOrder: 3 },
  { code: 'RO', name: 'Room Only',       sortOrder: 4 },
];

const PERMIT_TYPE_SEEDS = [
  { name: 'TIMS Card',                sortOrder: 0 },
  { name: 'Sagarmatha NP',            sortOrder: 1 },
  { name: 'Annapurna CA',             sortOrder: 2 },
  { name: 'Langtang NP',              sortOrder: 3 },
  { name: 'Upper Mustang Restricted', sortOrder: 4 },
  { name: 'Kanchenjunga CA',          sortOrder: 5 },
  { name: 'Manaslu CA',               sortOrder: 6 },
  { name: 'Special Permit',           sortOrder: 7 },
];

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class PermissionSeederService {
  private readonly logger = new Logger(PermissionSeederService.name);

  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(VendorCategory)
    private readonly vendorCategoryRepository: Repository<VendorCategory>,
    @InjectRepository(RoomType)
    private readonly roomTypeRepository: Repository<RoomType>,
    @InjectRepository(VehicleType)
    private readonly vehicleTypeRepository: Repository<VehicleType>,
    @InjectRepository(MealPlanCode)
    private readonly mealPlanCodeRepository: Repository<MealPlanCode>,
    @InjectRepository(PermitType)
    private readonly permitTypeRepository: Repository<PermitType>,
  ) {}

  // ── Permissions & Roles ────────────────────────────────────────────────────

  async seedFromYaml(): Promise<void> {
    const configPath = path.join(process.cwd(), 'config', 'permissions.yml');

    if (!fs.existsSync(configPath)) {
      this.logger.error(`Config file not found: ${configPath}`);
      return;
    }

    const fileContent = fs.readFileSync(configPath, 'utf8');
    const config = yaml.load(fileContent) as PermissionsYaml;

    this.logger.log('Seeding permissions...');
    await this.seedPermissions(config.permissions);

    this.logger.log('Seeding roles...');
    await this.seedRoles(config.roles);

    this.logger.log('Permission seeding completed!');
  }

  private async seedPermissions(permissions: PermissionConfig[]): Promise<void> {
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
      } else {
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

  private async seedRoles(roles: RoleConfig[]): Promise<void> {
    const allPermissions = await this.permissionRepository.find();

    for (const roleConfig of roles) {
      let role = await this.roleRepository.findOne({
        where: { name: roleConfig.name },
      });

      const isExistingRole = !!role;

      if (role) {
        // Update role metadata only — do NOT touch permissions for existing roles.
        // Permissions may have been customised by an admin via the matrix UI;
        // overwriting them here would silently discard those changes.
        await this.roleRepository.update(role.id, {
          displayName: roleConfig.displayName,
          description: roleConfig.description,
          isSystem: roleConfig.isSystem,
        });
      } else {
        role = await this.roleRepository.save({
          name: roleConfig.name,
          displayName: roleConfig.displayName,
          description: roleConfig.description,
          isSystem: roleConfig.isSystem,
        });
      }

      // Only seed default permissions for brand-new roles.
      // Existing roles keep whatever permissions are already in the DB so that
      // changes made through the Roles & Permissions matrix are preserved.
      // Seed permissions.
      // For NEW roles, always seed.
      // For EXISTING roles:
      // - If isSystem: true, SYNC permissions from YAML (overwrite/refresh).
      //   This ensures system roles stay in sync with the codebase config.
      // - If isSystem: false, PRESERVE existing permissions.
      //   This avoids discarding manual customizations made via the UI.
      if (!isExistingRole || roleConfig.isSystem) {
        const permissionsToAssign = this.resolvePermissions(
          roleConfig.permissions,
          allPermissions,
        );

        // For system roles, we might want to clear old ones first to ensure an exact match.
        if (isExistingRole && roleConfig.isSystem) {
          await this.rolePermissionRepository.delete({ roleId: role!.id });
        }

        for (const perm of permissionsToAssign) {
          await this.rolePermissionRepository.save({
            roleId: role!.id,
            permissionId: perm.id,
          });
        }

        this.logger.log(
          `Role "${roleConfig.name}" ${isExistingRole ? 'synced' : 'created'} with ${permissionsToAssign.length} permissions`,
        );
      } else {
        this.logger.log(
          `Role "${roleConfig.name}" already exists — metadata updated, manual permissions preserved`,
        );
      }
    }
  }

  private resolvePermissions(
    permissionConfig: string[] | '*',
    allPermissions: Permission[],
  ): Permission[] {
    if (permissionConfig === '*') return allPermissions;

    const resolved: Permission[] = [];

    for (const pattern of permissionConfig) {
      if (pattern.endsWith('.*')) {
        const prefix = pattern.slice(0, -2);
        resolved.push(...allPermissions.filter((p) => p.name.startsWith(prefix + '.')));
      } else if (pattern.includes('*.')) {
        const [module, , action] = pattern.split('.');
        resolved.push(
          ...allPermissions.filter((p) => p.module === module && p.action === action),
        );
      } else {
        const match = allPermissions.find((p) => p.name === pattern);
        if (match) resolved.push(match);
      }
    }

    return [...new Map(resolved.map((p) => [p.id, p])).values()];
  }

  // ── Inventory Lookup Tables ────────────────────────────────────────────────

  async seedInventoryCategories(): Promise<void> {
    this.logger.log('─── Inventory Lookup Seeding ─────────────────────────');
    await this.seedSimpleList('Vendor Categories', this.vendorCategoryRepository, VENDOR_CATEGORY_SEEDS);
    await this.seedSimpleList('Room Types',        this.roomTypeRepository,        ROOM_TYPE_SEEDS);
    await this.seedSimpleList('Vehicle Types',     this.vehicleTypeRepository,     VEHICLE_TYPE_SEEDS);
    await this.seedSimpleList('Permit Types',      this.permitTypeRepository,      PERMIT_TYPE_SEEDS);
    await this.seedMealPlanCodes();
    this.logger.log('─── Inventory Lookup Seeding Complete ────────────────');
  }

  private async seedSimpleList(
    label: string,
    repo: Repository<any>,
    seeds: Array<{ name: string; sortOrder: number }>,
  ): Promise<void> {
    let created = 0;
    let skipped = 0;

    for (const seed of seeds) {
      const existing = await repo.findOne({
        where: { name: seed.name },
        withDeleted: true,
      });

      if (existing) {
        if (existing.deletedAt) {
          await repo.restore(existing.id);
          await repo.update(existing.id, { sortOrder: seed.sortOrder, isActive: true });
          this.logger.log(`  ♻️   [${label}] Restored: ${seed.name}`);
          created++;
        } else {
          skipped++;
        }
        continue;
      }

      await repo.save(repo.create({ name: seed.name, sortOrder: seed.sortOrder, isActive: true }));
      this.logger.log(`  ✅  [${label}] Created: ${seed.name}`);
      created++;
    }

    this.logger.log(`  📋  ${label} — created/restored: ${created}, skipped: ${skipped}`);
  }

  private async seedMealPlanCodes(): Promise<void> {
    let created = 0;
    let skipped = 0;

    for (const seed of MEAL_PLAN_SEEDS) {
      const existing = await this.mealPlanCodeRepository.findOne({
        where: { code: seed.code },
        withDeleted: true,
      });

      if (existing) {
        if (existing.deletedAt) {
          await this.mealPlanCodeRepository.restore(existing.id);
          await this.mealPlanCodeRepository.update(existing.id, {
            name: seed.name,
            sortOrder: seed.sortOrder,
            isActive: true,
          });
          this.logger.log(`  ♻️   [Meal Plans] Restored: ${seed.code} — ${seed.name}`);
          created++;
        } else {
          skipped++;
        }
        continue;
      }

      await this.mealPlanCodeRepository.save(
        this.mealPlanCodeRepository.create({
          code: seed.code,
          name: seed.name,
          sortOrder: seed.sortOrder,
          isActive: true,
        }),
      );
      this.logger.log(`  ✅  [Meal Plans] Created: ${seed.code} — ${seed.name}`);
      created++;
    }

    this.logger.log(`  📋  Meal Plan Codes — created/restored: ${created}, skipped: ${skipped}`);
  }

  // ── Superadmin ─────────────────────────────────────────────────────────────

  async seedSuperAdmin(): Promise<void> {
    this.logger.log('─── Superadmin Seeding ───────────────────────────────');

    const superAdminRole = await this.roleRepository.findOne({
      where: { name: 'super_admin' },
    });

    if (!superAdminRole) {
      this.logger.error(
        '❌  super_admin role not found. Run permission seeding first (seedFromYaml).',
      );
      return;
    }

    const existingAssignment = await this.userRoleRepository.findOne({
      where: { roleId: superAdminRole.id },
      relations: ['user'],
    });

    if (existingAssignment) {
      const existingEmail = existingAssignment.user?.email ?? '(unknown)';
      this.logger.warn(
        `⚠️   Superadmin already exists (email: ${existingEmail}). Skipping creation.`,
      );
      return;
    }

    const email     = (process.env.SUPERADMIN_EMAIL      || 'superadmin@erp.local').trim();
    const password  = (process.env.SUPERADMIN_PASSWORD    || 'ChangeMe@1234!').trim();
    const firstName = (process.env.SUPERADMIN_FIRST_NAME  || 'Super').trim();
    const lastName  = (process.env.SUPERADMIN_LAST_NAME   || 'Admin').trim();

    this.logger.log(`Creating superadmin: ${email}`);

    const emailConflict = await this.userRepository.findOne({ where: { email } });
    if (emailConflict) {
      this.logger.error(
        `❌  A user with email "${email}" already exists but has no super_admin role. ` +
        'Resolve the conflict manually or set a different SUPERADMIN_EMAIL.',
      );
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
}
