import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { BookingsController } from './controllers/bookings.controller';
import { PaymentsController } from './controllers/payments.controller';
import { BookingFulfillmentController } from './controllers/booking-fulfillment.controller';

// Services
import { BookingsService } from './services/bookings.service';
import { PaymentsService } from './services/payments.service';
import { BookingPdfService } from './services/booking-pdf.service';
import { BookingSupplierStatusService } from './services/booking-supplier-status.service';
import { BookingVoucherService } from './services/booking-voucher.service';
import { BookingAmendmentService } from './services/booking-amendment.service';

// Entities
import { Booking } from './entities/booking.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { BookingPdfImage } from './entities/booking-pdf-image.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';
import { BookingSupplierStatus } from './entities/booking-supplier-status.entity';
import { BookingVoucher } from './entities/booking-voucher.entity';
import { BookingAmendment } from './entities/booking-amendment.entity';

// Cross-module dependencies
import { ItineraryModule } from '../itinerary/itinerary.module';
import { MailModule } from '../mail/mail.module';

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
        ]),
        ItineraryModule,
        MailModule,
    ],
    controllers: [BookingsController, PaymentsController, BookingFulfillmentController],
    providers: [
        BookingsService,
        PaymentsService,
        BookingPdfService,
        BookingSupplierStatusService,
        BookingVoucherService,
        BookingAmendmentService,
    ],
    exports: [BookingsService, PaymentsService],
})
export class BookingsModule { }