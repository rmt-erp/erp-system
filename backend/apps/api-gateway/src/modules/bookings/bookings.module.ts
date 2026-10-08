import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { BookingsController } from './controllers/bookings.controller';
import { PaymentsController } from './controllers/payments.controller';
import { BookingFulfillmentController } from './controllers/booking-fulfillment.controller';
import { MyTasksController } from './controllers/my-tasks.controller';
import { BookingRevisionsController } from './controllers/booking-revisions.controller';

// Services
import { BookingsService } from './services/bookings.service';
import { PaymentsService } from './services/payments.service';
import { BookingPdfService } from './services/booking-pdf.service';
import { BookingSupplierStatusService } from './services/booking-supplier-status.service';
import { BookingVoucherService } from './services/booking-voucher.service';
import { BookingAmendmentService } from './services/booking-amendment.service';
import { BookingTaskService } from './services/booking-task.service';
import { BookingRevisionService } from './services/booking-revision.service';

// Entities
import { Booking } from './entities/booking.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { BookingPdfImage } from './entities/booking-pdf-image.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';
import { BookingSupplierStatus } from './entities/booking-supplier-status.entity';
import { BookingVoucher } from './entities/booking-voucher.entity';
import { BookingAmendment } from './entities/booking-amendment.entity';
import { BookingRevision } from './entities/booking-revision.entity';
import { BookingTask } from './entities/booking-task.entity';
import { BookingTaskReply } from './entities/booking-task-reply.entity';
import { BookingTaskView } from './entities/booking-task-view.entity';
import { Department } from '../departments/entities/department.entity';

// Cross-module dependencies
import { ItineraryModule } from '../itinerary/itinerary.module';
import { MailModule } from '../mail/mail.module';
import { CrmModule } from '../crm/crm.module';
import { User } from '@app/auth';
import { NotificationsModule } from '@app/notification';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Booking,
            BookingPayment,
            BookingPdfImage,
            PaymentSchedule,
            BookingSupplierStatus,
            BookingVoucher,
            BookingAmendment,
            BookingRevision,
            BookingTask,
            BookingTaskReply,
            BookingTaskView,
            Department,
            User,
        ]),
        ItineraryModule,
        MailModule,
        NotificationsModule,
        // CrmModule is imported so BookingsService#createFromItinerary can
        // automatically call QuotationsService#convertToBooking when the
        // source itinerary carries a quotationId — closing the CRM funnel
        // (Lead → Quotation → Itinerary → Booking) without the office
        // having to flip a manual status flag. No circular dependency:
        // CrmModule doesn't import BookingsModule.
        CrmModule,
    ],
    // PaymentsController ('bookings/payments', a static one-segment path)
    // MUST be registered before BookingsController: Nest/Express matches
    // routes in registration order, and BookingsController's `GET
    // bookings/:id` is also a one-segment pattern that matches
    // "/bookings/payments" just as well (with id = "payments"), swallowing
    // it first if BookingsController comes first — which is exactly what
    // was happening, throwing ParseUUIDPipe's "Validation failed (uuid is
    // expected)" for every GET /bookings/payments call instead of ever
    // reaching PaymentsController#findAll. BookingFulfillmentController's
    // routes are all two-plus segments ('bookings/:bookingId/...') so it
    // doesn't collide with anything here and its position doesn't matter.
    controllers: [PaymentsController, BookingsController, BookingFulfillmentController, BookingRevisionsController, MyTasksController],
    providers: [
        BookingsService,
        PaymentsService,
        BookingPdfService,
        BookingSupplierStatusService,
        BookingVoucherService,
        BookingAmendmentService,
        BookingRevisionService,
        BookingTaskService,
    ],
    exports: [BookingsService, PaymentsService, BookingSupplierStatusService],
})
export class BookingsModule { }