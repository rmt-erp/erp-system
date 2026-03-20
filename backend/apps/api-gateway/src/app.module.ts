import { MiddlewareConsumer, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";

// Shared Libraries
import { DatabaseModule } from "@app/database";
import { AuthModule, JwtAuthGuard, PermissionsGuard } from "@app/auth";
import { CommonModule } from "@app/common";

// Feature Modules
import { CrmModule } from "./modules/crm/crm.module";
import { PackagesModule } from "./modules/packages/packages.module";
import { BookingsModule } from "./modules/bookings/bookings.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { VendorsModule } from "./modules/vendors/vendors.module";
import { DocumentsModule } from "./modules/documents/documents.module";
import { SettingsModule } from "@app/settings";

// Health Check
import { HealthController } from "./health.controller";
import { RequestContextMiddleware } from "@app/settings/audit-log/request-context.middlewate";

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env", ".env.local"],
    }),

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
    DocumentsModule,
    SettingsModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global JWT Auth Guard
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
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes("*");
  }
}
