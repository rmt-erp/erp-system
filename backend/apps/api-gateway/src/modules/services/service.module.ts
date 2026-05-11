import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AirportSector, GuideRole, VendorCategory } from '../inventory/entities/inventory.entity';
import { Service } from './entities/service.entity';
import { ServiceController } from './controllers/service.controller';
import { ServiceService } from './services/service.service';
import { ServiceHistory } from './entities/service-history.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Service,  ServiceHistory, VendorCategory, GuideRole, AirportSector]),
  ],
  controllers: [ServiceController],
  providers:   [ServiceService],
  exports:     [ServiceService],
})
export class ServicesModule {}