import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Itinerary } from './entities/itinerary.entity';
import { ItineraryController } from './controllers/itinerary.controller';
import { ItineraryService } from './services/itinerary.service';

@Module({
  imports: [TypeOrmModule.forFeature([Itinerary])],
  controllers: [ItineraryController],
  providers:   [ItineraryService],
  exports:     [ItineraryService],
})
export class ItineraryModule {}