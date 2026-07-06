import 'reflect-metadata';
import * as dotenv from 'dotenv';

// Load .env so SUPERADMIN_* env vars are available during seeding
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../apps/api-gateway/src/app.module';
import { PermissionSeederService } from '@app/auth';

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule, {
        // Suppress the Nest startup banner for a cleaner console output
        logger: ['error', 'warn', 'log'],
    });

    const seeder = app.get(PermissionSeederService, { strict: false });
    console.log('seeder methods:', Object.getOwnPropertyNames(Object.getPrototypeOf(seeder)));

    // Step 1 — Seed all permissions and roles from permissions.yml
    await seeder.seedFromYaml();

    await seeder.seedInventoryCategories();

    await seeder.seedFiscalYearAndCurrency();

    // Step 2 — Create the primary superadmin user (idempotent / unique)
    await seeder.seedSuperAdmin();

    // Step 3 — Create Transport Admin, Reservation Admin, Ticketing Admin
    // (all granted full super_admin privileges, idempotent)
    await seeder.seedAdditionalAdmins();

    await app.close();
    process.exit(0);
}

bootstrap().catch((err) => {
    console.error('Seeding failed:', err);
    process.exit(1);
});