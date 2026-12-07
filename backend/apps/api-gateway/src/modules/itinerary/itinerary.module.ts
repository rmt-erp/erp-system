import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Itinerary } from './entities/itinerary.entity';
import { ItineraryPdfImage } from './entities/itinerary-pdf-image.entity';
import { ItineraryComment } from './entities/itinerary-comment.entity';
import { ItineraryMarginRequest } from './entities/itinerary-margin-request.entity';
import { ItineraryController } from './controllers/itinerary.controller';
import { ItineraryCommentController } from './controllers/itinerary-comment.controller';
import { ItineraryMarginRequestController, ItineraryMarginRequestInboxController } from './controllers/itinerary-margin-request.controller';
import { ItineraryService } from './services/itinerary.service';
import { ItineraryPdfService } from './services/itinerary-pdf.service';
import { ItineraryCommentService } from './services/itinerary-comment.service';
import { ItineraryMarginRequestService } from './services/itinerary-margin-request.service';
import { Vendor } from '../vendors/entities/vendor.entity';
import { Service } from '../services/entities/service.entity';
import { Activity, Agent, SalesPerson } from '../inventory/entities/inventory.entity';
import { ItineraryAiService } from './services/itinerary-ai.service';
import { AiSettingsModule } from '../ai-settings/ai-settings.module';
import { FinancialPolicy, Currency, FiscalYear, ExchangeRate } from '@app/settings';
import { MailModule } from '../mail/mail.module';
import { CrmModule } from '../crm/crm.module';
import { User, Role, UserRole, Permission, RolePermission } from '@app/auth';
import { NotificationsModule } from '@app/notification';

@Module({
  
  imports: [
    TypeOrmModule.forFeature([
      Itinerary, ItineraryPdfImage, ItineraryComment, ItineraryMarginRequest, Vendor, Service, Activity,
      Agent, SalesPerson, FinancialPolicy, Currency, FiscalYear, ExchangeRate,
      User, Role, UserRole, Permission, RolePermission,
    ]),
    AiSettingsModule, MailModule, CrmModule, NotificationsModule,
  ],
  controllers: [ItineraryController, ItineraryCommentController, ItineraryMarginRequestController, ItineraryMarginRequestInboxController],
  providers:   [ItineraryService, ItineraryPdfService, ItineraryAiService, ItineraryCommentService, ItineraryMarginRequestService],
  // ItineraryPdfService + ItineraryAiService are exported so the Bookings module can reuse the
  // exact same PDF engine (render, AI generation, slot images) for the booking PDF page.
  exports:     [ItineraryService, ItineraryCommentService, ItineraryPdfService, ItineraryAiService],
})
export class ItineraryModule {}