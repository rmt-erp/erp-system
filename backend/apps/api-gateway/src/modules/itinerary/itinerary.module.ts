import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Itinerary } from './entities/itinerary.entity';
import { ItineraryPdfImage } from './entities/itinerary-pdf-image.entity';
import { ItineraryController } from './controllers/itinerary.controller';
import { ItineraryService } from './services/itinerary.service';
import { ItineraryPdfService } from './services/itinerary-pdf.service';
import { Vendor } from '../vendors/entities/vendor.entity';
import { Service } from '../services/entities/service.entity';
import { Activity } from '../inventory/entities/inventory.entity';

@Module({
  // Vendor/Service/Activity are read-only lookups here — the PDF builder
  // resolves accommodation (vendor room-type descriptions) and
  // transport/permit/guide/activity/activity-supplier descriptions from
  // them when assembling the default document body. Registering their
  // repositories here (in addition to wherever their own modules already
  // do) is safe — TypeORM just gives each module its own injectable
  // Repository<T> for the same underlying table.
  imports: [TypeOrmModule.forFeature([Itinerary, ItineraryPdfImage, Vendor, Service, Activity])],
  controllers: [ItineraryController],
  providers:   [ItineraryService, ItineraryPdfService],
  exports:     [ItineraryService],
})
export class ItineraryModule {}