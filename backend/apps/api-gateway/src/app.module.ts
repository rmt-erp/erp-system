import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

// Shared Libraries
import { DatabaseModule } from '@app/database';
import { AuthModule, JwtAuthGuard, PermissionsGuard } from '@app/auth';
import {
  CommonModule,
  validate,
  LoggerMiddleware,
  RequestContextMiddleware,
} from '@app/common';

// Feature Modules
import { CrmModule } from './modules/crm/crm.module';
import { PackagesModule } from './modules/packages/packages.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { VendorsModule } from './modules/vendors/vendors.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { SettingsModule } from '@app/settings';

// Health Check
import { HealthController } from './health.controller';
import { ScheduleModule } from '@nestjs/schedule';
import { ServicesModule } from './modules/services/service.module';
import { ItineraryModule } from './modules/itinerary/itinerary.module';
import { AiSettingsModule } from './modules/ai-settings/ai-settings.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { DepartmentDashboardModule } from './modules/department-dashboard/department-dashboard.module';
import { NotificationsFeedModule } from './modules/notifications/notifications.module';
import { TrashModule } from './modules/trash/trash.module';

@Module({
  imports: [
    // Configuration — validates required env vars at startup
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
      validate,
    }),

    ScheduleModule.forRoot(),

    // Shared Libraries
    DatabaseModule,
    AuthModule,
    CommonModule,

    // Feature Modules
    CrmModule,
    PackagesModule,
    BookingsModule,
    InventoryModule,
    VendorsModule,
    ServicesModule,
    DocumentsModule,
    SettingsModule,
    ItineraryModule,
    TrashModule,
    AiSettingsModule,
    DepartmentsModule,
    DepartmentDashboardModule,
    NotificationsFeedModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global guards — registered ONCE here only (not in AuthModule)
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestContextMiddleware, LoggerMiddleware)
      .forRoutes('*');
  }
}