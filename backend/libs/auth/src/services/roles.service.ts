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

// LEVEL_PERMISSION_SUFFIXES — what permissions each level grants per module
const LEVEL_PERMISSION_SUFFIXES: Record<
  string,
  Record<AccessLevel, string[]>
> =
 {
  // 🔹 M0 — SETTINGS (GLOBAL CONTROL)
  M0: {
    [AccessLevel.FULL]: [
      "settings.view",
      "settings.manage",

      "users.view",
      "users.create",
      "users.update",
      "users.delete",

      "roles.view",
      "roles.manage",

      "fiscalYear.view",
      "fiscalYear.manage",

      "currency.view",
      "currency.manage",

      "expenseHeads.view",
      "expenseHeads.manage",

      "brands.view",
      "brands.manage",
      "company.manage",

      "financialPolicy.view",
      "financialPolicy.manage",
    ],
    [AccessLevel.READ]: [
      "settings.view",
      "users.view",
      "roles.view",
      "fiscalYear.view",
      "currency.view",
      "expenseHeads.view",
      "brands.view",
      "financialPolicy.view",
    ],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: [],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M1 — VENDORS & RESOURCES
  M1: {
    [AccessLevel.FULL]: [
      "vendors.view",
      "vendors.create",
      "vendors.update",
      "vendors.delete",

      "inventory.hotels.view",
      "inventory.hotels.manage",

      "inventory.transport.view",
      "inventory.transport.manage",

      "inventory.guides.view",
      "inventory.guides.manage",

      "rateCards.manage",
      "contracts.manage",

      "po.create",
      "po.view",
      "po.approve",
    ],
    [AccessLevel.READ]: [
      "vendors.view",
      "inventory.hotels.view",
      "inventory.transport.view",
      "inventory.guides.view",
      "po.view",
    ],
    [AccessLevel.OWN]: [
      "vendors.view",
      "vendors.update_own",
      "po.create",
      "po.view",
    ],
    [AccessLevel.ENTER]: ["vendors.create"],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M2 — SALES & PACKAGES
  M2: {
    [AccessLevel.FULL]: [
      "crm.leads.view",
      "crm.leads.create",
      "crm.leads.update",
      "crm.leads.delete",

      "crm.customers.view",
      "crm.customers.manage",

      "crm.quotations.view",
      "crm.quotations.create",
      "crm.quotations.update",
      "crm.quotations.send",

      "packages.view",
      "packages.create",
      "packages.update",
      "packages.delete",

      "seriesTemplates.manage",
    ],
    [AccessLevel.READ]: [
      "crm.leads.view",
      "crm.customers.view",
      "crm.quotations.view",
      "packages.view",
    ],
    [AccessLevel.OWN]: [
      "crm.leads.view",
      "crm.leads.update_own",
      "crm.quotations.view",
      "crm.quotations.update_own",
      "crm.quotations.send",
    ],
    [AccessLevel.ENTER]: ["crm.leads.create", "crm.quotations.create"],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M3 — BOOKINGS
  M3: {
    [AccessLevel.FULL]: [
      "bookings.view",
      "bookings.create",
      "bookings.update",
      "bookings.cancel",

      "passengers.manage",

      "invoice.generate",
      "invoice.view",

      "payments.collect",
      "payments.view",
    ],
    [AccessLevel.READ]: ["bookings.view", "invoice.view", "payments.view"],
    [AccessLevel.OWN]: ["bookings.view", "bookings.update_own"],
    [AccessLevel.ENTER]: ["bookings.create", "passengers.manage"],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M4 — FINANCE
  M4: {
    [AccessLevel.FULL]: [
      "finance.view",
      "finance.manage",

      "budgets.manage",
      "tds.manage",

      "reconciliation.perform",

      "accounts.receivable",
      "accounts.payable",

      "reports.finance",
    ],
    [AccessLevel.READ]: ["finance.view", "reports.finance"],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: ["finance.view", "payments.record", "receipts.enter"],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M5 — STAFF & GUIDE
  M5: {
    [AccessLevel.FULL]: [
      "staff.view",
      "staff.create",
      "staff.update",
      "staff.delete",

      "staff.assign",
      "staff.availability.manage",

      "staff.payments",
    ],
    [AccessLevel.READ]: ["staff.view", "staff.availability.view"],
    [AccessLevel.OWN]: ["staff.view", "staff.availability.update_own"],
    [AccessLevel.ENTER]: ["staff.assign"],
    [AccessLevel.NONE]: [],
  },

  // 🔹 M6 — DOCUMENTS & ANALYTICS
  M6: {
    [AccessLevel.FULL]: [
      "documents.generate",
      "documents.view",

      "reports.view",
      "reports.export",

      "analytics.view",
    ],
    [AccessLevel.READ]: ["documents.view", "reports.view"],
    [AccessLevel.OWN]: [],
    [AccessLevel.ENTER]: ["documents.generate"],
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
    if (role.isSystem)
      throw new ConflictException(
        "Cannot modify system roles directly — use the matrix endpoint",
      );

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
    for (const level of [
      AccessLevel.FULL,
      AccessLevel.ENTER,
      AccessLevel.OWN,
      AccessLevel.READ,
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
