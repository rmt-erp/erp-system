import { ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Module, NotFoundException, Param, ParseUUIDPipe, Post, Type } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { CurrentUser, RequirePermission, User, hasItineraryReviewerRole } from '@app/auth';
import { Vendor } from '../vendors/entities/vendor.entity';
import { Service } from '../services/entities/service.entity';
import { Itinerary } from '../itinerary/entities/itinerary.entity';
import { ItineraryPdfImage } from '../itinerary/entities/itinerary-pdf-image.entity';
import { ItineraryComment } from '../itinerary/entities/itinerary-comment.entity';
import { ItineraryMarginRequest } from '../itinerary/entities/itinerary-margin-request.entity';
import { Booking } from '../bookings/entities/booking.entity';
import { BookingSupplierStatus } from '../bookings/entities/booking-supplier-status.entity';
import { BookingVendorInvoice } from '../bookings/entities/booking-vendor-invoice.entity';
import { JournalLine } from '../finance/entities/journal-line.entity';

type Actor = { id: string; roles?: string[] };

interface Kind {
  path: string;
  entity: any;
  permission: string;
  label: (row: any) => { name: string; detail?: string | null };
  /** Limits which trashed rows this user may see / restore / delete. */
  scope?: (user: Actor) => Record<string, unknown>;
  /** Runs before a permanent delete, in the same transaction: throw to block, or remove child rows. */
  beforePurge?: (em: EntityManager, id: string) => Promise<void>;
}

const block = async (em: EntityManager, entity: any, where: object, message: string) => {
  if (await em.count(entity, { where, withDeleted: true })) throw new ConflictException(message);
};

/** One controller per kind, so each has its own permission: the same one that allows deleting. */
function trashController(kind: Kind): Type<unknown> {
  @ApiTags('Trash')
  @ApiBearerAuth()
  @Controller(`trash/${kind.path}`)
  class TrashController {
    constructor(@InjectDataSource() readonly db: DataSource) {}

    /** Only ever finds rows that are already in the trash. */
    async trashed(id: string, user: Actor) {
      const row = await this.db.getRepository(kind.entity).findOne({
        where: { ...kind.scope?.(user), id, deletedAt: Not(IsNull()) },
        withDeleted: true,
      });
      if (!row) throw new NotFoundException('This item is not in the Trash');
      return row;
    }

    @Get()
    @RequirePermission(kind.permission)
    async list(@CurrentUser() user: Actor) {
      const rows: any[] = await this.db.getRepository(kind.entity).find({
        where: { ...kind.scope?.(user), deletedAt: Not(IsNull()) },
        withDeleted: true,
        order: { deletedAt: 'DESC' } as any,
      });
      // Only these fields leave the server (a user row also holds the password hash).
      return rows.map((r) => ({ id: r.id, deletedAt: r.deletedAt, ...kind.label(r) }));
    }

    @Post(':id/restore')
    @HttpCode(204)
    @RequirePermission(kind.permission)
    async restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Actor) {
      await this.trashed(id, user);
      await this.db.getRepository(kind.entity).restore(id);
    }

    @Delete(':id')
    @HttpCode(204)
    @RequirePermission(kind.permission)
    async purge(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Actor) {
      await this.trashed(id, user);
      if (id === user.id) throw new ForbiddenException('You cannot delete yourself');
      try {
        await this.db.transaction(async (em) => {
          await kind.beforePurge?.(em, id);
          await em.delete(kind.entity, id);
        });
      } catch (err: any) {
        // Foreign key violation: something still points at this row. Nothing was deleted.
        if (err?.driverError?.code === '23503') {
          throw new ConflictException('Other records still use this item, so it cannot be permanently deleted');
        }
        throw err;
      }
    }
  }
  // Nest tells controllers apart by class name.
  Object.defineProperty(TrashController, 'name', { value: `Trash_${kind.path}_Controller` });
  return TrashController;
}

const KINDS: Kind[] = [
  {
    path: 'vendors',
    entity: Vendor,
    permission: 'vendors.delete',
    label: (v) => ({ name: v.name, detail: v.businessName }),
    beforePurge: async (em, vendorId) => {
      const msg = 'This vendor is used in bookings or accounting, so it cannot be permanently deleted';
      for (const entity of [BookingSupplierStatus, BookingVendorInvoice, JournalLine]) await block(em, entity, { vendorId }, msg);
    },
  },
  {
    path: 'services',
    entity: Service,
    permission: 'services.delete',
    label: (s) => ({ name: s.name, detail: s.partnerGroupName }),
  },
  {
    path: 'itineraries',
    entity: Itinerary,
    permission: 'itinerary.delete',
    label: (i) => ({ name: i.title, detail: i.customerName || i.destination }),
    // Reviewers (admins, Sales Admin) see all; others only the ones they created.
    scope: (user): Record<string, unknown> => (hasItineraryReviewerRole(user.roles) ? {} : { createdBy: user.id }),
    beforePurge: async (em, itineraryId) => {
      await block(em, Booking, { itineraryId }, 'A booking was made from this itinerary, so it cannot be permanently deleted');
      for (const entity of [ItineraryPdfImage, ItineraryComment, ItineraryMarginRequest]) await em.delete(entity, { itineraryId });
    },
  },
  {
    path: 'users',
    entity: User,
    permission: 'users.manage',
    label: (u) => ({ name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email, detail: u.email }),
    beforePurge: async (em, id) => {
      await em.query('DELETE FROM auth_schema.user_sessions WHERE user_id = $1', [id]);
      await em.query('DELETE FROM auth_schema.user_roles WHERE user_id = $1', [id]);
      // Vendor history stays; it just no longer names who made the change.
      await em.query('UPDATE auth_schema.vendor_change_logs SET changed_by = NULL WHERE changed_by = $1', [id]);
    },
  },
];

@Module({ controllers: KINDS.map(trashController) })
export class TrashModule {}
