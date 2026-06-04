import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { BookingsController } from './controllers/bookings.controller';
import { PaymentsController } from './controllers/payments.controller';

// Services
import { BookingsService } from './services/bookings.service';
import { PaymentsService } from './services/payments.service';

// Entities
import { Booking } from './entities/booking.entity';
import { BookingPassenger } from './entities/booking-passenger.entity';
import { BookingRoom } from './entities/booking-room.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { BookingCancellation } from './entities/booking-cancellation.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';
import { CreditNote } from './entities/credit-note.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Booking,
            BookingPassenger,
            BookingRoom,
            BookingPayment,
            BookingCancellation,
            PaymentSchedule,
            CreditNote,
        ]),
    ],
    controllers: [BookingsController, PaymentsController],
    providers: [BookingsService, PaymentsService],
    exports: [BookingsService, PaymentsService],
})
export class BookingsModule { }
