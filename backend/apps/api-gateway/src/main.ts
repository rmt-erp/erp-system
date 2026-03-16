import { NestFactory } from "@nestjs/core";
import { ValidationPipe, VersioningType } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);


    // Enable CORS
    app.enableCors({
        origin: [
            process.env.CORS_ORIGIN || 'http://localhost:3000',
            'http://localhost:3005', '192.168.101.18:3005', 'http://192.168.101.18:3005', 'https://192.168.101.18:3005' 
        ],
        credentials: true,
        });

  // Global prefix
  app.setGlobalPrefix("api");

  // API versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: "1",
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

    // Swagger documentation
    const config = new DocumentBuilder()
        .setTitle('Travel ERP API')
        .setDescription('Travel & Tour ERP System API Documentation')
        .setVersion('1.0')
        .addBearerAuth()
        .addTag('Auth', 'Authentication endpoints')
        .addTag('CRM', 'Customer Relationship Management')
        .addTag('Packages', 'Tour Package Management')
        .addTag('Bookings', 'Booking & Reservation')
        .addTag('Inventory', 'Inventory & Resource Management')
        .addTag('Vendors', 'Vendor & Supplier Management')
        .addTag('Documents', 'Document Management')
        .addTag('Settings', 'Settings')
        .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);

  const port = process.env.APP_PORT || 3001;
  await app.listen(port);

  console.log(`🚀 Travel ERP API running on: http://localhost:${port}`);
  console.log(
    `📚 Swagger docs available at: http://localhost:${port}/api/docs`,
  );
}

bootstrap();
