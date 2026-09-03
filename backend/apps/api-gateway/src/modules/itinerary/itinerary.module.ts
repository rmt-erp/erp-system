import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Itinerary } from './entities/itinerary.entity';
import { ItineraryPdfImage } from './entities/itinerary-pdf-image.entity';
import { ItineraryController } from './controllers/itinerary.controller';
import { ItineraryService } from './services/itinerary.service';
import { ItineraryPdfService } from './services/itinerary-pdf.service';
import { Vendor } from '../vendors/entities/vendor.entity';
import { Service } from '../services/entities/service.entity';
import { Activity, Agent, SalesPerson } from '../inventory/entities/inventory.entity';
import { ItineraryAiService } from './services/itinerary-ai.service';
import { AiSettingsModule } from '../ai-settings/ai-settings.module';
import { FinancialPolicy, Currency, FiscalYear, ExchangeRate } from '@app/settings';
import { MailModule } from '../mail/mail.module';
import { CrmModule } from '../crm/crm.module';

@Module({
  // Vendor/Service/Activity are read-only lookups here — the PDF builder
  // resolves accommodation (vendor room-type descriptions) and
  // transport/permit/guide/activity/activity-supplier descriptions from
  // them when assembling the default document body. Registering their
  // repositories here (in addition to wherever their own modules already
  // do) is safe — TypeORM just gives each module its own injectable
  // Repository<T> for the same underlying table.
  //
  // AiSettingsModule is imported so ItineraryAiService can read the
  // office's stored ChatGPT credentials for the "Generate with AI" button
  // on the Edit PDF page.
  //
  // Agent is registered so ItineraryPdfService can resolve
  // itinerary.selectedAgentIds -> agent names for the "QUOTES FOR LAND
  // PACKAGE" section's agent-specific pricing (see resolveAgentNames() /
  // buildLandPackageQuotes()) — same table the Inventory Setup -> Agents tab
  // and the Itinerary -> Pricing page already read from. It's also read by
  // ItineraryService#userAssignedAgentIds to figure out which agents the
  // current user is a co-assigned sales rep on, so every rep sharing an
  // agent can view/edit each other's itineraries for that agent, not just
  // whoever created them.
  //
  // SalesPerson is registered for that same lookup — matching the current
  // user's login email against a SalesPerson row's email is how we find
  // which agent(s) they're a rep on (see userAssignedAgentIds).
  //
  // FinancialPolicy is registered so ItineraryPdfService can read the
  // current Settings -> Financial Policy VAT rate and pass it into
  // buildLandPackageQuotes(), so Guide/Staff figures in the "QUOTES FOR
  // LAND PACKAGE" PDF section are VAT-inclusive just like the Pricing page
  // and the booking Cost Breakdown — same table the Airline pricing on this
  // PDF already reads from.
  //
  // Currency/FiscalYear/ExchangeRate are registered so ItineraryPdfService
  // can resolve the LIVE USD->NPR rate (resolveNprPerUsd()) the same way the
  // Itinerary -> Pricing page does via inventoryApi.getUSDRate(), instead of
  // always falling back to the DEFAULT_NPR_PER_USD constant — otherwise the
  // "QUOTES FOR LAND PACKAGE" PDF figures drift from the Pricing page's
  // QUOTE row whenever the office's configured exchange rate isn't exactly
  // that fallback value.
  // CrmModule is imported so ItineraryService#createFromQuotation can read
  // the source Quotation (+ its linked Customer/Lead, for the denormalized
  // customerName) when building an itinerary from the quotation detail
  // page's "Build Itinerary from this Quotation" action — see Phase 1 of
  // the CRM funnel work. CrmModule doesn't import ItineraryModule (or
  // BookingsModule), so this doesn't create a circular dependency.
  imports: [TypeOrmModule.forFeature([Itinerary, ItineraryPdfImage, Vendor, Service, Activity, Agent, SalesPerson, FinancialPolicy, Currency, FiscalYear, ExchangeRate]), AiSettingsModule, MailModule, CrmModule],
  controllers: [ItineraryController],
  providers:   [ItineraryService, ItineraryPdfService, ItineraryAiService],
  exports:     [ItineraryService],
})
export class ItineraryModule {}