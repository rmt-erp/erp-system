import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { BookingsController } from './controllers/bookings.controller';
import { PaymentsController } from './controllers/payments.controller';
import { BookingFulfillmentController } from './controllers/booking-fulfillment.controller';
import { MyTasksController } from './controllers/my-tasks.controller';
import { BookingRevisionsController } from './controllers/booking-revisions.controller';
import { VendorEmailRemindersController } from './controllers/vendor-email-reminders.controller';
import { BookingVendorInvoicesController, VendorInvoiceQueueController } from './controllers/booking-vendor-invoice.controller';
import { BookingTicketingController, TicketingOverviewController } from './controllers/booking-ticketing.controller';
import { BookingPermitFilesController } from './controllers/booking-permit-files.controller';
import { BookingInvoiceTrackingController } from './controllers/booking-invoice-tracking.controller';
import { BookingBudgetController } from './controllers/booking-budget.controller';
import { AccountsDashboardController } from './controllers/accounts-dashboard.controller';
import { BookingAgentEmailController } from './controllers/booking-agent-email.controller';
import { BookingBlockWorkflowController } from './controllers/booking-block-workflow.controller';
import { BookingMemosController } from './controllers/booking-memos.controller';
import { BookingLegacyNightsController } from './controllers/booking-legacy-nights.controller';
import { GuidePlanningController } from './controllers/guide-planning.controller';
import { TransportPlanningController } from './controllers/transport-planning.controller';
import { ExtraSalesController } from './controllers/extra-sales.controller';
import { ExtraSaleAmendmentsController } from './controllers/extra-sale-amendments.controller';

// Services
import { BookingsService } from './services/bookings.service';
import { PaymentsService } from './services/payments.service';
import { BookingPdfService } from './services/booking-pdf.service';
import { BookingItineraryPdfService } from './services/booking-itinerary-pdf.service';
import { BookingSupplierStatusService } from './services/booking-supplier-status.service';
import { BookingVoucherService } from './services/booking-voucher.service';
import { BookingAmendmentService } from './services/booking-amendment.service';
import { BookingTaskService } from './services/booking-task.service';
import { BookingRevisionService } from './services/booking-revision.service';
import { BookingVendorEmailService } from './services/booking-vendor-email.service';
import { BookingGuideEmailService } from './services/booking-guide-email.service';
import { BookingVendorReminderService } from './services/booking-vendor-reminder.service';
import { BookingHotelFinalTaskService } from './services/booking-hotel-final-task.service';
import { TransportAllocationReminderService } from './services/transport-allocation-reminder.service';
import { BookingAutoConfirmService } from './services/booking-auto-confirm.service';
import { BookingVendorInvoiceService } from './services/booking-vendor-invoice.service';
import { BookingTicketingService } from './services/booking-ticketing.service';
import { BookingPermitFilesService } from './services/booking-permit-files.service';
import { BookingTicketingReminderService } from './services/booking-ticketing-reminder.service';
import { BookingInvoiceTrackingService } from './services/booking-invoice-tracking.service';
import { BookingBudgetService } from './services/booking-budget.service';
import { BookingBudgetEditRequestService } from './services/booking-budget-edit-request.service';
import { BookingBudgetCommentService } from './services/booking-budget-comment.service';
import { BookingAgentEmailService } from './services/booking-agent-email.service';
import { BookingBlockWorkflowService } from './services/booking-block-workflow.service';
import { BookingOperationAccessService } from './services/booking-operation-access.service';
import { BookingAgentTeamAccessService } from './services/booking-agent-team-access.service';
import { BookingSectionTaskAccessService } from './services/booking-section-task-access.service';
import { BookingTablePermissionService } from './services/booking-table-permission.service';
import { BookingMemoService } from './services/booking-memo.service';
import { GuidePlanningService } from './services/guide-planning.service';
import { TransportPlanningService } from './services/transport-planning.service';
import { Service } from '../services/entities/service.entity';
import { ExtraSalesService } from './services/extra-sales.service';
import { ExtraSaleAmendmentsService } from './services/extra-sales-amendments.service';
import { BookingTourLeaderService } from './services/booking-tour-leader.service';

// Entities
import { Booking } from './entities/booking.entity';
import { BookingPayment } from './entities/booking-payment.entity';
import { BookingPdfImage } from './entities/booking-pdf-image.entity';
import { PaymentSchedule } from './entities/payment-schedule.entity';
import { BookingSupplierStatus } from './entities/booking-supplier-status.entity';
import { BookingVoucher } from './entities/booking-voucher.entity';
import { BookingAmendment } from './entities/booking-amendment.entity';
import { BookingRevision } from './entities/booking-revision.entity';
import { BookingEditLog } from './entities/booking-edit-log.entity';
import { BookingVendorEmail } from './entities/booking-vendor-email.entity';
import { BookingVendorEmailReminder } from './entities/booking-vendor-email-reminder.entity';
import { BookingVendorInvoice } from './entities/booking-vendor-invoice.entity';
import { BookingVendorInvoiceChange } from './entities/booking-vendor-invoice-change.entity';
import { BookingTicketing } from './entities/booking-ticketing.entity';
import { BookingPermitFiles } from './entities/booking-permit-files.entity';
import { BookingMemo } from './entities/booking-memo.entity';
import { ExtraSale } from './entities/extra-sales.entity';
import { ExtraSaleAmendment } from './entities/extra-sale-amendment.entity';
import { BookingTask } from './entities/booking-task.entity';
import { BookingTaskReply } from './entities/booking-task-reply.entity';
import { BookingTaskView } from './entities/booking-task-view.entity';
import { DepartmentReminder } from './entities/department-reminder.entity';
import { Department } from '../departments/entities/department.entity';
import { Vendor } from '../vendors/entities/vendor.entity';
import { GuideStaffMember, Agent, SalesPerson, RoadCaptain, InhouseVehicle } from '../inventory/entities/inventory.entity';
import { Itinerary } from '../itinerary/entities/itinerary.entity';
import { Quotation } from '../crm/entities/quotation.entity';
import { Company, Brand } from '@app/settings';

// Cross-module dependencies
import { ItineraryModule } from '../itinerary/itinerary.module';
import { MailModule } from '../mail/mail.module';
import { CrmModule } from '../crm/crm.module';
import { FinanceModule } from '../finance/finance.module';
import { User, Role, UserRole, RolePermission } from '@app/auth';
import { NotificationsModule } from '@app/notification';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Service, // Transport Movement: default pick-up times
            Booking,
            BookingPayment,
            BookingPdfImage,
            PaymentSchedule,
            BookingSupplierStatus,
            BookingVoucher,
            BookingAmendment,
            BookingRevision,
            BookingEditLog,
            BookingMemo,
            BookingTask,
            BookingTaskReply,
            BookingTaskView,
            DepartmentReminder,
            BookingVendorEmail,
            BookingVendorEmailReminder,
            BookingVendorInvoice,
            BookingVendorInvoiceChange,
            BookingTicketing,
            BookingPermitFiles,
            Department,
            Vendor,
            GuideStaffMember,
            RoadCaptain,
            InhouseVehicle, // Transport Movement: filter list of inventory vehicle numbers
            ExtraSale,
            ExtraSaleAmendment,
            Agent,
            SalesPerson,
            Itinerary,
            Quotation,
            Company,
            Brand,
            User,
            Role,
            UserRole,
            RolePermission,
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
        // FinanceModule exports AutoPostingService — PaymentsService posts each
        // completed payment to the ledger. FinanceModule does not import
        // BookingsModule (it reads booking_schema with raw SQL), so no cycle.
        FinanceModule,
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
    controllers: [PaymentsController, BookingsController, BookingFulfillmentController, BookingRevisionsController, MyTasksController, VendorEmailRemindersController, BookingVendorInvoicesController, VendorInvoiceQueueController, BookingTicketingController, TicketingOverviewController, BookingPermitFilesController, BookingInvoiceTrackingController, BookingBudgetController, AccountsDashboardController, BookingAgentEmailController, BookingBlockWorkflowController, BookingMemosController, BookingLegacyNightsController, GuidePlanningController, TransportPlanningController, ExtraSalesController, ExtraSaleAmendmentsController],
    providers: [
        BookingsService,
        PaymentsService,
        BookingPdfService,
        // The booking PDF page's engine: turns a booking into the shape ItineraryPdfService renders (see its header).
        BookingItineraryPdfService,
        BookingSupplierStatusService,
        BookingVoucherService,
        BookingAmendmentService,
        BookingRevisionService,
        BookingTaskService,
        BookingVendorEmailService,
        BookingGuideEmailService,
        BookingVendorReminderService,
        BookingHotelFinalTaskService,
        // Transport department's monthly "Transport allocation reminder" (10th of every month) + its My Tasks card.
        TransportAllocationReminderService,
        BookingAutoConfirmService,
        BookingVendorInvoiceService,
        BookingTicketingService,
        BookingPermitFilesService,
        BookingTicketingReminderService,
        BookingInvoiceTrackingService,
        BookingBudgetService,
        BookingBudgetEditRequestService, BookingBudgetCommentService,
        BookingAgentEmailService,
        BookingBlockWorkflowService,
        // Operation Team: who may do the booking work on a booking they were handed (see the service's header).
        BookingOperationAccessService,
        // Agent sales team: every sales member of a booking's agent works on it like its creator (see the service's header).
        BookingAgentTeamAccessService,
        // Edit rights that come from an open Itinerary-band task assigned to the user (see the service's header).
        BookingSectionTaskAccessService,
        // The "bookings.itinerary_update" permission: work the Itinerary table's editable cells without bookings.edit.
        BookingTablePermissionService,
        // Memo tab on the booking page (titled notes with the date they were saved).
        BookingMemoService,
        // Guide Planning sheet (Bookings → Guide Planning): read-only, one row per booking with its planned guides.
        GuidePlanningService,
        // Transport Planning sheet (Resource Planning → Transport Planning): read-only, road captain / vehicle / vehicle number per booking.
        TransportPlanningService,
        // Extra Sales (nav → Extra Sales): extra services sold with their own EX reference number.
        ExtraSalesService,
        ExtraSaleAmendmentsService,
        // Tour leader names typed into the Itinerary table's Guide column (one field per tour leader, per day).
        BookingTourLeaderService,
    ],
    exports: [BookingsService, PaymentsService, BookingSupplierStatusService, BookingVendorInvoiceService, BookingTaskService, BookingHotelFinalTaskService, BookingAutoConfirmService, BookingSectionTaskAccessService],
})
export class BookingsModule { }