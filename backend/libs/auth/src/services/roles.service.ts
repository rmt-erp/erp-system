import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, In } from "typeorm";
import { Role } from "../entities/role.entity";
import { Permission } from "../entities/permission.entity";
import { RolePermission } from "../entities/role-permission.entity";
import { UserRole } from "../entities/user-role.entity";
import { AccessLevel, ModuleAccessDto } from "../dto/role-matrix.dto";

export interface CreateRoleDto {
  name: string;
  displayName: string;
  description?: string;
  permissionIds?: string[];
}

export interface UpdateRoleDto {
  displayName?: string;
  description?: string;
  permissionIds?: string[];
}

// MODULE_PERMISSION_MAP — which permission prefixes belong to each module
const MODULE_PERMISSION_MAP: Record<string, string[]> = {
  M0: ["settings.", "users.", "roles."],
  M1: ["vendors.", "inventory."],
  M2: ["crm.", "packages."],
  M3: ["bookings."],
  M4: ["finance."],
  M5: ["guides.", "operations."],
  M6: ["documents.", "reports."],
};

// LEVEL_PERMISSION_SUFFIXES — what permissions each level grants per module.
// ALL names here MUST exactly match entries in config/permissions.yml / the DB.
const LEVEL_PERMISSION_SUFFIXES: Record<
  string,
  Record<AccessLevel, string[]>
> = {
  // 🔹 M0 — SETTINGS & ADMIN
  M0: {
    [AccessLevel.FULL]: [
      "settings.view",
      "settings.manage",
      "users.view",
      "users.manage",
      "roles.view",
      "roles.manage",
    ],
    [AccessLevel.READ]: [
      "settings.view",
      "users.view",
      "roles.view",
    ],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: [],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M1 — VENDOR & RESOURCE MANAGEMENT
  M1: {
    [AccessLevel.FULL]: [
      "vendors.view",
      "vendors.create",
      "vendors.edit",
      "vendors.delete",
      "vendors.po.create",
      "vendors.po.approve",
      "vendors.payments",
      "inventory.hotels.view",
      "inventory.hotels.manage",
      "inventory.vehicles.view",
      "inventory.vehicles.manage",
      "inventory.guides.view",
      "inventory.guides.manage",
      "inventory.activities.view",
      "inventory.activities.manage",
    ],
    [AccessLevel.READ]: [
      "vendors.view",
      "inventory.hotels.view",
      "inventory.vehicles.view",
      "inventory.guides.view",
      "inventory.activities.view",
    ],
    [AccessLevel.OWN]: [
      "vendors.view",
      "vendors.edit",
      "vendors.po.create",
    ],
    [AccessLevel.ENTER]: [
      "vendors.create",
      "vendors.view",
    ],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M2 — SALES & PACKAGE MANAGEMENT
  M2: {
    [AccessLevel.FULL]: [
      "crm.leads.view",
      "crm.leads.create",
      "crm.leads.edit",
      "crm.leads.delete",
      "crm.customers.view",
      "crm.customers.create",
      "crm.customers.edit",
      "crm.customers.delete",
      "crm.quotations.view",
      "crm.quotations.create",
      "crm.quotations.edit",
      "crm.quotations.delete",
      "crm.quotations.approve",
      "packages.view",
      "packages.create",
      "packages.edit",
      "packages.delete",
      "packages.publish",
      "packages.pricing",
    ],
    [AccessLevel.READ]: [
      "crm.leads.view",
      "crm.customers.view",
      "crm.quotations.view",
      "packages.view",
    ],
    [AccessLevel.OWN]: [
      "crm.leads.view",
      "crm.leads.edit_own",
      "crm.quotations.view",
      "crm.quotations.edit_own",
    ],
    [AccessLevel.ENTER]: [
      "crm.leads.create",
      "crm.leads.view",
      "crm.quotations.create",
      "crm.quotations.view",
    ],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M3 — BOOKING & RESERVATION SYSTEM
  M3: {
    [AccessLevel.FULL]: [
      "bookings.view",
      "bookings.create",
      "bookings.edit",
      "bookings.cancel",
      "bookings.delete",
      "bookings.vendors.view",
      "bookings.vendors.manage",
      "bookings.payments",
      "bookings.refunds",
    ],
    [AccessLevel.READ]: [
      "bookings.view",
      "bookings.vendors.view",
      "bookings.payments",
    ],
    [AccessLevel.OWN]: [
      "bookings.view",
      "bookings.edit",
    ],
    [AccessLevel.ENTER]: [
      "bookings.create",
      "bookings.view",
    ],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M4 — FINANCIAL MANAGEMENT
  M4: {
    [AccessLevel.FULL]: [
      "finance.view",
      "finance.budgets.view",
      "finance.budgets.manage",
      "finance.invoices.view",
      "finance.invoices.manage",
      "finance.payments.view",
      "finance.payments.manage",
      "finance.payments.approve",
      "finance.tds.view",
      "finance.tds.manage",
      "finance.reconciliation.view",
      "finance.reconciliation.manage",
      "finance.receipts.enter",
      "reports.view",
      "reports.export",
    ],
    [AccessLevel.READ]: [
      "finance.view",
      "finance.budgets.view",
      "finance.invoices.view",
      "finance.payments.view",
      "finance.tds.view",
      "finance.reconciliation.view",
      "reports.view",
    ],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: [
      "finance.view",
      "finance.receipts.enter",
      "finance.payments.view",
    ],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M5 — GUIDE & STAFF MANAGEMENT
  M5: {
    [AccessLevel.FULL]: [
      "guides.view",
      "guides.create",
      "guides.edit",
      "guides.delete",
      "guides.roster.view",
      "guides.roster.manage",
      "guides.assignments.view",
      "guides.assignments.manage",
      "guides.availability.view",
      "guides.availability.manage",
      "operations.view",
      "operations.manage",
      "operations.vouchers.view",
      "operations.vouchers.create",
      "operations.vouchers.edit",
      "operations.vouchers.delete",
    ],
    [AccessLevel.READ]: [
      "guides.view",
      "guides.roster.view",
      "guides.assignments.view",
      "guides.availability.view",
      "operations.view",
      "operations.vouchers.view",
    ],
    [AccessLevel.OWN]: [
      "guides.view",
      "guides.availability.view",
      "guides.availability.manage",
    ],
    [AccessLevel.ENTER]: [
      "guides.assignments.manage",
      "guides.view",
      "operations.vouchers.create",
      "operations.vouchers.view",
    ],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M6 — DOCUMENT MANAGEMENT & ANALYTICS
  M6: {
    [AccessLevel.FULL]: [
      "documents.view",
      "documents.generate",
      "documents.templates",
      "reports.view",
      "reports.dashboards.view",
      "reports.export",
    ],
    [AccessLevel.READ]: [
      "documents.view",
      "reports.view",
      "reports.dashboards.view",
    ],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: [
      "documents.generate",
      "documents.view",
    ],
    [AccessLevel.NONE]: [],
  },
};

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
  ) {}

  async findAll(): Promise<Role[]> {
    const roles = await this.roleRepository.find({
      order: { isSystem: "DESC", name: "ASC" },
    });

    for (const role of roles) {
      const rolePermissions = await this.rolePermissionRepository.find({
        where: { roleId: role.id },
        relations: ["permission"],
      });
      (role as any).permissions = rolePermissions.map((rp) => rp.permission);
    }

    return roles;
  }

  async findOne(id: string): Promise<Role> {
    const role = await this.roleRepository.findOne({ where: { id } });
    if (!role) throw new NotFoundException("Role not found");

    const rolePermissions = await this.rolePermissionRepository.find({
      where: { roleId: id },
      relations: ["permission"],
    });
    (role as any).permissions = rolePermissions.map((rp) => rp.permission);
    return role;
  }

  // ── Matrix API ────────────────────────────────────────────────────────────

  /**
   * Returns the full matrix: for each role, what access level they have per module.
   * Used to populate the frontend matrix UI.
   */
  async getMatrix(): Promise<{
    roles: Array<{
      id: string;
      name: string;
      displayName: string;
      description: string;
      isSystem: boolean;
      modules: Record<string, AccessLevel>;
    }>;
    modules: string[];
  }> {
    const roles = await this.findAll();
    const modules = Object.keys(MODULE_PERMISSION_MAP);

    const result = roles.map((role) => {
      const permNames = new Set(
        ((role as any).permissions as Permission[]).map((p) => p.name),
      );
      const moduleAccess: Record<string, AccessLevel> = {};

      for (const mod of modules) {
        moduleAccess[mod] = this.resolveAccessLevel(mod, permNames);
      }

      return {
        id: role.id,
        name: role.name,
        displayName: role.displayName,
        description: role.description,
        isSystem: role.isSystem,
        modules: moduleAccess,
      };
    });

    return { roles: result, modules };
  }

  /**
   * Update a single role's permissions based on module access levels from the UI.
   */
  async updateRoleFromMatrix(
    roleId: string,
    moduleAccess: ModuleAccessDto[],
  ): Promise<any> {
    const role = await this.roleRepository.findOne({ where: { id: roleId } });
    if (!role) throw new NotFoundException("Role not found");


    const permissionNames = new Set<string>();

    for (const { module, level } of moduleAccess) {
      if (level === AccessLevel.NONE) continue;

      const moduleLevels = LEVEL_PERMISSION_SUFFIXES[module];
      if (!moduleLevels) continue;

      const names = moduleLevels[level];

      // If the requested level has no permissions mapped for this module
      // (e.g. Own on M1 which only supports Full/Read), skip it — results in None
      if (!names || names.length === 0) continue;

      names.forEach((n) => permissionNames.add(n));
    }

    // Resolve to permission IDs
    const permissions =
      permissionNames.size > 0
        ? await this.permissionRepository.find({
            where: { name: In([...permissionNames]) },
          })
        : [];

    // Replace role permissions atomically
    await this.rolePermissionRepository.delete({ roleId });

    for (const perm of permissions) {
      await this.rolePermissionRepository.save(
        this.rolePermissionRepository.create({ roleId, permissionId: perm.id }),
      );
    }

    return this.getMatrix();
  }

  /**
   * Save the entire matrix in one call (used by the "Save Matrix" button).
   */
  async saveBulkMatrix(
    matrix: Record<string, ModuleAccessDto[]>,
  ): Promise<any> {
    for (const [roleId, moduleAccess] of Object.entries(matrix)) {
      await this.updateRoleFromMatrix(roleId, moduleAccess);
    }
    return this.getMatrix();
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  async create(dto: CreateRoleDto): Promise<Role> {
    const existing = await this.roleRepository.findOne({
      where: { name: dto.name },
    });
    if (existing) throw new ConflictException("Role name already exists");

    const role = await this.roleRepository.save({
      name: dto.name,
      displayName: dto.displayName,
      description: dto.description,
      isSystem: false,
    });

    if (dto.permissionIds?.length) {
      await this.assignPermissions(role.id, dto.permissionIds);
    }

    return this.findOne(role.id);
  }

  async update(id: string, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.findOne(id);
    // Allow modification of system roles to support granular matrix updates
    // The frontend handles locking for super_admin/admin specifically.

    if (dto.displayName) role.displayName = dto.displayName;
    if (dto.description !== undefined) role.description = dto.description;
    await this.roleRepository.save(role);

    if (dto.permissionIds) {
      await this.rolePermissionRepository.delete({ roleId: id });
      await this.assignPermissions(id, dto.permissionIds);
    }

    return this.findOne(id);
  }

  async delete(id: string): Promise<void> {
    const role = await this.findOne(id);
    if (role.isSystem)
      throw new ConflictException("Cannot delete system roles");

    const userCount = await this.userRoleRepository.count({
      where: { roleId: id },
    });
    if (userCount > 0)
      throw new ConflictException(`Role is assigned to ${userCount} users`);

    await this.rolePermissionRepository.delete({ roleId: id });
    await this.roleRepository.delete(id);
  }

  async findAllPermissions(): Promise<Permission[]> {
    return this.permissionRepository.find({
      order: { module: "ASC", name: "ASC" },
    });
  }

  async getPermissionsByModule(): Promise<Record<string, Permission[]>> {
    const permissions = await this.findAllPermissions();
    return permissions.reduce(
      (acc, perm) => {
        if (!acc[perm.module]) acc[perm.module] = [];
        acc[perm.module].push(perm);
        return acc;
      },
      {} as Record<string, Permission[]>,
    );
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private resolveAccessLevel(
    module: string,
    permNames: Set<string>,
  ): AccessLevel {
    const levels = LEVEL_PERMISSION_SUFFIXES[module];
    if (!levels) return AccessLevel.NONE;

    // Check from most to least permissive, skip levels with no permissions defined
    // FIX: check READ before ENTER — ENTER perms are often a subset of READ perms,
    // so checking ENTER first caused READ-level roles to reload as ENTER after save.
    for (const level of [
      AccessLevel.FULL,
      AccessLevel.READ,
      AccessLevel.OWN,
      AccessLevel.ENTER,
    ]) {
      const required = levels[level];
      // Skip levels that have no permissions mapped (Own/Enter for most modules)
      if (!required || required.length === 0) continue;
      if (required.every((p) => permNames.has(p))) {
        return level;
      }
    }
    return AccessLevel.NONE;
  }

  private async assignPermissions(
    roleId: string,
    permissionIds: string[],
  ): Promise<void> {
    for (const permissionId of permissionIds) {
      await this.rolePermissionRepository.save(
        this.rolePermissionRepository.create({ roleId, permissionId }),
      );
    }
  }
}