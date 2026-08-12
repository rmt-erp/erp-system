import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { BookingsController } from './controllers/bookings.controller';
import { PaymentsController } from './controllers/payments.controller';

// Services
import { BookingsService } from './services/bookings.service';
import { PaymentsService } from './services/payments.service';
import { BookingPdfService } from './services/booking-pdf.service';

// Entities
import { Booking } from './entities/booking.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { BookingPdfImage } from './entities/booking-pdf-image.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';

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
        ]),
        ItineraryModule,
        MailModule,
    ],
    controllers: [BookingsController, PaymentsController],
    providers: [BookingsService, PaymentsService, BookingPdfService],
    exports: [BookingsService, PaymentsService],
})
export class BookingsModule { }