import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Itinerary } from './entities/itinerary.entity';
import { ItineraryPdfImage } from './entities/itinerary-pdf-image.entity';
import { ItineraryController } from './controllers/itinerary.controller';
import { ItineraryService } from './services/itinerary.service';
import { ItineraryPdfService } from './services/itinerary-pdf.service';

@Module({
  imports: [TypeOrmModule.forFeature([Itinerary, ItineraryPdfImage])],
  controllers: [ItineraryController],
  providers:   [ItineraryService, ItineraryPdfService],
  exports:     [ItineraryService],
})
export class ItineraryModule {}