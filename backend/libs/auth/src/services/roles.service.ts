import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, In } from "typeorm";
import { Role } from "../entities/role.entity";
import { Permission } from "../entities/permission.entity";
import { RolePermission } from "../entities/role-permission.entity";
import { UserRole } from "../entities/user-role.entity";
import {
  RolePermissionDeltaDto,
  RolePermissionDeltaEntryDto,
} from "../dto/role-matrix.dto";
import { NotificationService } from "@app/notification";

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

export interface RoleMatrixUpdateResult {
  message: string;
  role: Role;
}

export interface DeleteRoleResult {
  message: string;
  usersAffected: number;
}

// ── The ONLY role that can never be edited, have its permissions changed,
// or be deleted. Every other role — including roles created by the YAML
// seeder (isSystem: true) such as "admin" — is a normal, manageable role
// from here on. `isSystem` is still stored/returned purely so the UI can
// show a "System" badge; it no longer blocks edit/delete.
const LOCKED_ROLE_NAME = "super_admin";

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    private readonly notificationService: NotificationService,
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
      (role as any).usersCount = await this.userRoleRepository.count({
        where: { roleId: role.id },
      });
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

  async saveBulkPermissionDelta(
    roles: RolePermissionDeltaEntryDto[],
  ): Promise<{ message: string; roles: Role[] }> {
    const updatedRoles: Role[] = [];

    for (const { roleId, delta } of roles) {
      const result = await this.updateRolePermissionsDelta(roleId, delta);
      updatedRoles.push(result.role);
    }

    return {
      message: `Updated permissions for ${updatedRoles.length} role${updatedRoles.length === 1 ? "" : "s"}`,
      roles: updatedRoles,
    };
  }

  async updateRolePermissionsDelta(
    roleId: string,
    delta: RolePermissionDeltaDto,
  ): Promise<RoleMatrixUpdateResult> {
    const role = await this.roleRepository.findOne({ where: { id: roleId } });
    if (!role) throw new NotFoundException("Role not found");

    if (this.isLocked(role)) {
      throw new ConflictException(
        `"${role.displayName}" is a locked role and its permissions cannot be changed`,
      );
    }

    const currentRolePermissions = await this.rolePermissionRepository.find({
      where: { roleId },
      relations: ["permission"],
    });

    const currentPermissionIds = new Set(
      currentRolePermissions.map((entry) => entry.permissionId),
    );

    const permissionIdsToAdd = new Set(
      (delta.permissionIdsToAdd ?? []).filter((id) => !!id),
    );
    const permissionIdsToRemove = new Set(
      (delta.permissionIdsToRemove ?? []).filter((id) => !!id),
    );

    for (const permissionId of permissionIdsToRemove) {
      permissionIdsToAdd.delete(permissionId);
    }

    const allRequestedIds = [...permissionIdsToAdd, ...permissionIdsToRemove];
    const requestedPermissions =
      allRequestedIds.length > 0
        ? await this.permissionRepository.find({
            where: { id: In(allRequestedIds) },
          })
        : [];

    const existingIds = new Set(requestedPermissions.map((perm) => perm.id));
    const resolvedAddIds = [...permissionIdsToAdd].filter((id) =>
      existingIds.has(id),
    );

    const nextPermissionIds = new Set(currentPermissionIds);
    for (const permissionId of permissionIdsToRemove) {
      nextPermissionIds.delete(permissionId);
    }
    for (const permissionId of resolvedAddIds) {
      nextPermissionIds.add(permissionId);
    }

    const currentPermissionIdSet = new Set(currentPermissionIds);
    const nextPermissionIdSet = new Set(nextPermissionIds);

    const idsToDelete = [...currentPermissionIdSet].filter(
      (permissionId) => !nextPermissionIdSet.has(permissionId),
    );
    const idsToInsert = [...nextPermissionIdSet].filter(
      (permissionId) => !currentPermissionIdSet.has(permissionId),
    );

    await this.rolePermissionRepository.manager.transaction(async (manager) => {
      if (idsToDelete.length > 0) {
        await manager.delete(RolePermission, {
          roleId,
          permissionId: In(idsToDelete),
        });
      }

      for (const permissionId of idsToInsert) {
        await manager.save(
          RolePermission,
          manager.create(RolePermission, {
            roleId,
            permissionId,
          }),
        );
      }
    });

    return {
      message: `Permissions updated for ${role.displayName}`,
      role: await this.findOne(roleId),
    };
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
    if (this.isLocked(role)) {
      throw new ConflictException(
        `"${role.displayName}" is a locked role and cannot be modified`,
      );
    }

    if (dto.displayName) role.displayName = dto.displayName;
    if (dto.description !== undefined) role.description = dto.description;
    await this.roleRepository.save(role);

    if (dto.permissionIds) {
      await this.rolePermissionRepository.delete({ roleId: id });
      await this.assignPermissions(id, dto.permissionIds);
    }

    return this.findOne(id);
  }

  /**
   * Deletes a role. Only the `super_admin` role is protected from deletion —
   * every other role, whether it was created by an admin in the UI or by the
   * YAML seeder on startup (isSystem: true), can be removed.
   *
   * If any users currently hold the role being deleted, they are unassigned
   * from it first (never left dangling on a deleted role), and each affected
   * user is emailed:
   *   - a "you no longer have any role / permissions" notice if this was
   *     their last remaining role, or
   *   - a lighter "this role was removed from your account" notice if they
   *     still hold other roles.
   */
  async delete(id: string): Promise<DeleteRoleResult> {
    const role = await this.findOne(id);
    if (this.isLocked(role)) {
      throw new ConflictException(
        `"${role.displayName}" is a locked role and cannot be deleted`,
      );
    }

    const assignments = await this.userRoleRepository.find({
      where: { roleId: id },
      relations: ["user"],
    });

    for (const assignment of assignments) {
      const user = assignment.user;

      // Unassign the user from the role being deleted.
      await this.userRoleRepository.delete({ userId: assignment.userId, roleId: id });

      if (!user?.email) continue;

      const remainingRoleCount = await this.userRoleRepository.count({
        where: { userId: assignment.userId },
      });

      try {
        if (remainingRoleCount === 0) {
          await this.notifyUserNoRoleLeft(user.email, user.firstName, role.displayName);
        } else {
          await this.notifyUserRoleRemoved(user.email, user.firstName, role.displayName);
        }
      } catch (err) {
        // Never let an email failure block the role deletion itself.
        this.logger.warn(
          `Failed to notify ${user.email} about role "${role.displayName}" removal: ${(err as Error).message}`,
        );
      }
    }

    await this.rolePermissionRepository.delete({ roleId: id });
    await this.roleRepository.delete(id);

    return {
      message: `"${role.displayName}" deleted`,
      usersAffected: assignments.length,
    };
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

  private isLocked(role: Role): boolean {
    return role.name === LOCKED_ROLE_NAME;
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

  private async notifyUserNoRoleLeft(
    email: string,
    firstName: string,
    removedRoleName: string,
  ): Promise<void> {
    const subject = "Your access has been removed";
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: #111827;">Hi ${firstName || "there"},</h2>
        <p>
          The <strong>${removedRoleName}</strong> role was just deleted by a system
          administrator, and it was the only role assigned to your account.
        </p>
        <p style="background:#FEF2F2;border:1px solid #FCA5A5;border-radius:8px;padding:12px 16px;">
          <strong>You currently have no role or permissions assigned.</strong>
          You may not be able to access most areas of the system until a new
          role is assigned to your account.
        </p>
        <p>Please contact your system administrator to have a role re-assigned.</p>
        <p style="color:#6b7280;font-size:12px;margin-top:24px;">
          This is an automated notification — please do not reply to this email.
        </p>
      </div>
    `;
    const text =
      `Hi ${firstName || "there"},\n\n` +
      `The "${removedRoleName}" role was just deleted and it was the only role on your account.\n` +
      `You currently have no role or permissions assigned. Please contact your system administrator.`;

    await this.notificationService.sendEmail(email, subject, html, text);
  }

  private async notifyUserRoleRemoved(
    email: string,
    firstName: string,
    removedRoleName: string,
  ): Promise<void> {
    const subject = "One of your roles was removed";
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: #111827;">Hi ${firstName || "there"},</h2>
        <p>
          The <strong>${removedRoleName}</strong> role was deleted by a system
          administrator and has been removed from your account.
        </p>
        <p>Your other roles and permissions are unaffected.</p>
        <p style="color:#6b7280;font-size:12px;margin-top:24px;">
          This is an automated notification — please do not reply to this email.
        </p>
      </div>
    `;
    const text =
      `Hi ${firstName || "there"},\n\n` +
      `The "${removedRoleName}" role was deleted and has been removed from your account. ` +
      `Your other roles and permissions are unaffected.`;

    await this.notificationService.sendEmail(email, subject, html, text);
  }
}