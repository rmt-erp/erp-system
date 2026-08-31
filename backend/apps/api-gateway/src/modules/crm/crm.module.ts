import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { LeadsController } from './controllers/leads.controller';
import { LeadSourcesController } from './controllers/lead-sources.controller';
import { CustomersController } from './controllers/customers.controller';
import { QuotationsController } from './controllers/quotations.controller';
import { CommunicationsController } from './controllers/communications.controller';
import { ActivitiesController, TimelineController } from './controllers/activities.controller';
import { CrmAnalyticsController } from './controllers/crm-analytics.controller';

// Services
import { LeadsService } from './services/leads.service';
import { LeadSourcesService } from './services/lead-sources.service';
import { CustomersService } from './services/customers.service';
import { QuotationsService } from './services/quotations.service';
import { CommunicationsService } from './services/communications.service';
import { ActivitiesService } from './services/activities.service';
import { CrmAnalyticsService } from './services/crm-analytics.service';

// Schedulers (Phase 3 — reminders & alerts)
import { LeadFollowUpScheduler } from './scheduler/lead-followup.scheduler';
import { QuotationExpiryScheduler } from './scheduler/quotation-expiry.scheduler';
import { DocumentExpiryScheduler } from './scheduler/document-expiry.scheduler';
import { NotificationsModule } from '@app/notification';
import { User } from '@app/auth';

// Entities
import { Lead } from './entities/lead.entity';
import { LeadGuest } from './entities/lead-guest.entity';
import { LeadSource } from './entities/lead-source.entity';
import { Customer } from './entities/customer.entity';
import { CustomerFamilyMember } from './entities/customer-family-member.entity';
import { CustomerDocument } from './entities/customer-document.entity';
import { Quotation } from './entities/quotation.entity';
import { QuotationItem } from './entities/quotation-item.entity';
import { Communication } from './entities/communication.entity';
import { Activity } from './entities/activity.entity';
import { LoyaltyTransaction } from './entities/loyalty-transaction.entity';
import { Booking } from '../bookings/entities/booking.entity';
import { Itinerary } from '../itinerary/entities/itinerary.entity';
import { Agent } from '../inventory/entities/inventory.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Lead,
            LeadGuest,
            Customer,
            CustomerFamilyMember,
            CustomerDocument,
            Quotation,
            QuotationItem,
            Communication,
            Activity,
            LoyaltyTransaction,
            // Read-only lookup for the schedulers below (resolving a rep's
            // name/email) — same cross-lib entity registration precedent as
            // Department in auth.module.ts / permission-seeder.service.ts.
            User,
            // Read-only lookup for CrmAnalyticsService's funnel revenue
            // report (Phase 5, item 2). Registered directly here rather than
            // importing BookingsModule, since BookingsModule already imports
            // CrmModule (to call QuotationsService#convertToBooking) —
            // importing it back would be circular. Same precedent as User
            // above: entity registration only, no write access.
            Booking,
            // Read-only-ish lookup for LeadsService's "link an existing
            // itinerary" flow (replaces free-text destination/package/
            // travel-date entry on the Lead form — see LeadsService#
            // linkItinerary). Registered directly here rather than
            // importing ItineraryModule, since ItineraryModule already
            // imports CrmModule (to build itineraries from quotations) —
            // importing it back would be circular. Same precedent as
            // User/Booking above.
            Itinerary,
            // New in Phase 5 — manageable Lead Source list, backing the
            // dynamic "Lead source" dropdown on the Lead form.
            LeadSource,
            // Read-only lookup for resolving the agentName snapshot on a
            // lead (see LeadsService#resolveSourceAndAgent) and for the
            // "Agent" picker shown when the selected source is Agent.
            // Registered directly here rather than importing InventoryModule
            // — same no-circular-import precedent as Itinerary/Booking/User
            // above (InventoryModule has no reason to import CrmModule back,
            // but this keeps the pattern consistent across the file).
            Agent,
        ]),
        NotificationsModule,
    ],
    controllers: [
        LeadsController,
        LeadSourcesController,
        CustomersController,
        QuotationsController,
        CommunicationsController,
        ActivitiesController,
        TimelineController,
        CrmAnalyticsController,
    ],
    providers: [
        LeadsService,
        LeadSourcesService,
        CustomersService,
        QuotationsService,
        CommunicationsService,
        ActivitiesService,
        CrmAnalyticsService,
        LeadFollowUpScheduler,
        QuotationExpiryScheduler,
        DocumentExpiryScheduler,
    ],
    exports: [
        LeadsService,
        LeadSourcesService,
        CustomersService,
        QuotationsService,
        CommunicationsService,
        ActivitiesService,
    ],
})
export class CrmModule { }