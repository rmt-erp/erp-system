import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { PackagesController } from './controllers/packages.controller';

// Services
import { PackagesService } from './services/packages.service';

// Entities
import { Package } from './entities/package.entity';
import { PackageVariant } from './entities/package-variant.entity';
import { PackageItinerary } from './entities/package-itinerary.entity';
import { PackagePricing } from './entities/package-pricing.entity';
import { PackageInclusion } from './entities/package-inclusion.entity';
import { PackageExclusion } from './entities/package-exclusion.entity';
import { PackageAvailability } from './entities/package-availability.entity';
import { PackageImage } from './entities/package-image.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Package,
            PackageVariant,
            PackageItinerary,
            PackagePricing,
            PackageInclusion,
            PackageExclusion,
            PackageAvailability,
            PackageImage,
        ]),
    ],
    controllers: [PackagesController],
    providers: [PackagesService],
    exports: [PackagesService],
})
export class PackagesModule { }
