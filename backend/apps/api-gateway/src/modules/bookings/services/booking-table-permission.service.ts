import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RolePermission, UserRole } from '@app/auth';

/**
 * Permission that lets a department user work the editable cells of a booking's Itinerary table (the
 * Stay / Transport / Flight / Guide bands) WITHOUT holding `bookings.edit`. Switch it on for a role in
 * Settings → Roles. Mirrored on the front end (usePermission(ITINERARY_UPDATE_PERMISSION)).
 *
 * It only unlocks the table. WHICH band a user may work is still decided by their department
 * (Reservation → Stay, Transport → Transport, Ticketing → Flight, Guide → Guide) or by an open task assigned
 * to them — see BookingSupplierStatusService#assertMayChangeStatus.
 */
export const ITINERARY_UPDATE_PERMISSION = 'bookings.itinerary_update';

@Injectable()
export class BookingTablePermissionService {
  constructor(
    @InjectRepository(UserRole) private readonly userRoleRepo: Repository<UserRole>,
    @InjectRepository(RolePermission) private readonly rolePermissionRepo: Repository<RolePermission>,
  ) {}

  /**
   * Does one of the user's roles actually hold the permission in the DB (the same source PermissionsGuard and
   * Settings → Roles use)? Never throws — a failed lookup only ever means "no extra rights".
   */
  async holdsItineraryTable(userId?: string | null): Promise<boolean> {
    if (!userId) return false;
    try {
      const userRoles = await this.userRoleRepo.find({ where: { userId } });
      if (!userRoles.length) return false;
      const roleIds = [...new Set(userRoles.map((ur) => ur.roleId))];
      const rolePermissions = await this.rolePermissionRepo.find({
        where: roleIds.map((roleId) => ({ roleId })),
        relations: ['permission'],
      });
      return rolePermissions.some((rp) => rp.permission?.name === ITINERARY_UPDATE_PERMISSION);
    } catch {
      return false;
    }
  }
}