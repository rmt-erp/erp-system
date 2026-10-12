import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@app/auth';
import { Department } from '../departments/entities/department.entity';
import { Booking } from '../bookings/entities/booking.entity';
import { Vendor } from '../vendors/entities/vendor.entity';
import { BookingSupplierStatus } from '../bookings/entities/booking-supplier-status.entity';
import { BookingTask } from '../bookings/entities/booking-task.entity';
import { BookingsModule } from '../bookings/bookings.module';
import { MailModule } from '../mail/mail.module';
import { DepartmentDashboardService } from './department-dashboard.service';
import { DepartmentDashboardController } from './department-dashboard.controller';

// No import of DepartmentsModule/BookingsModule/VendorsModule here on
// purpose — this module only needs read access to their entities via
// TypeORM repositories, not their services/controllers. Registering the
// entities directly avoids a circular dependency (same precedent as User
// being imported straight from @app/auth in permission-seeder.service.ts /
// lead-followup.scheduler.ts). MailModule is @Global (its providers are
// technically injectable anywhere once loaded once), but it's still listed
// here explicitly — same convention ItineraryModule follows — so this
// module's dependency on MailService/EmailLogService/
// UserGmailCredentialService (used by the "Email Vendors" feature) is
// visible from its own imports array.
@Module({
  // BookingsModule is imported (it exports BookingSupplierStatusService) so a row's status here
  // and its status in the booking's Itinerary table are one and the same.
  imports: [TypeOrmModule.forFeature([User, Department, Booking, Vendor, BookingSupplierStatus, BookingTask]), MailModule, BookingsModule],
  controllers: [DepartmentDashboardController],
  providers: [DepartmentDashboardService],
})
export class DepartmentDashboardModule {}