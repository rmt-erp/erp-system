import { NestFactory } from '@nestjs/core';
import { AppModule } from '../apps/api-gateway/src/app.module';
import { PermissionSeederService } from '@app/auth';

async function bootstrap() {
    const app = await NestFactory.createApplicationContext(AppModule);

    const seeder = app.get(PermissionSeederService);
    await seeder.seedFromYaml();

    await app.close();
    process.exit(0);
}

bootstrap().catch((err) => {
    console.error('Seeding failed:', err);
    process.exit(1);
});
