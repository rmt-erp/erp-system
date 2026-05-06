import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AirportSector, GuideRole, VendorCategory } from '../inventory/entities/inventory.entity';
import { Service } from './entities/service.entity';
import { ServiceController } from './controllers/service.controller';
import { ServiceService } from './services/service.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Service, VendorCategory, GuideRole, AirportSector]),
  ],
  controllers: [ServiceController],
  providers:   [ServiceService],
  exports:     [ServiceService],
})
export class ServicesModule {}