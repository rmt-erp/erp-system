import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { LeadsController } from './controllers/leads.controller';
import { CustomersController } from './controllers/customers.controller';
import { QuotationsController } from './controllers/quotations.controller';
import { CommunicationsController } from './controllers/communications.controller';
import { ActivitiesController, TimelineController } from './controllers/activities.controller';

// Services
import { LeadsService } from './services/leads.service';
import { CustomersService } from './services/customers.service';
import { QuotationsService } from './services/quotations.service';
import { CommunicationsService } from './services/communications.service';
import { ActivitiesService } from './services/activities.service';

// Entities
import { Lead } from './entities/lead.entity';
import { Customer } from './entities/customer.entity';
import { CustomerFamilyMember } from './entities/customer-family-member.entity';
import { CustomerDocument } from './entities/customer-document.entity';
import { Quotation } from './entities/quotation.entity';
import { QuotationItem } from './entities/quotation-item.entity';
import { Communication } from './entities/communication.entity';
import { Activity } from './entities/activity.entity';
import { LoyaltyTransaction } from './entities/loyalty-transaction.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Lead,
            Customer,
            CustomerFamilyMember,
            CustomerDocument,
            Quotation,
            QuotationItem,
            Communication,
            Activity,
            LoyaltyTransaction,
        ]),
    ],
    controllers: [
        LeadsController,
        CustomersController,
        QuotationsController,
        CommunicationsController,
        ActivitiesController,
        TimelineController,
    ],
    providers: [
        LeadsService,
        CustomersService,
        QuotationsService,
        CommunicationsService,
        ActivitiesService,
    ],
    exports: [
        LeadsService,
        CustomersService,
        QuotationsService,
        CommunicationsService,
        ActivitiesService,
    ],
})
export class CrmModule { }