import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, VersioningType, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from '@app/common';
import { ResponseInterceptor } from '@app/common';
import { getAllowedFrontendOrigins } from '@app/common';
import { ConfigService } from '@nestjs/config';
import { join } from 'path';
import * as express from 'express';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  // ── CORS (must be registered before body parsers — if a parser ever
  // rejects a request, the response must still carry CORS headers, or the
  // browser blocks it with a misleading "Network Error" instead of showing
  // the real error status) ─────────────────────────────────────────────────
  // Trusted origins now come from the same helper used to build links in
  // emails (password reset, verification), so CORS and "which frontend URL
  // do we link to" never drift apart across local / admin-dev / admin-uat.
  const configService = app.get(ConfigService);
  const allowedOrigins = getAllowedFrontendOrigins(configService);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  });

  // ── Body size limit ───────────────────────────────────────────────────────
  // Booking memos have no text limit (long emails with embedded pictures), so their routes get a much larger body
  // allowance. This must be registered BEFORE the global parser below: once a body is parsed, later parsers skip it.
  app.use(/^\/api\/(v\d+\/)?bookings\/[^/]+\/memos/, express.json({ limit: '200mb', strict: false }));
  // PDF bodies can carry pasted pictures and the route map inline, so save / live download allow more than 10mb.
  app.use(/^\/api\/(v\d+\/)?(bookings|itineraries)\/[^/]+\/(pdf-content|pdf\/live)/, express.json({ limit: '50mb', strict: false }));
  app.use(express.json({ limit: '10mb', strict: false }));
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  // ── Global prefix & versioning ───────────────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // ── Global pipes ─────────────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/static',
  });

  // ── Global exception filter ───────────────────────────────────────────────────
  app.useGlobalFilters(new GlobalExceptionFilter());

  // ── Global response interceptor ───────────────────────────────────────────────
  app.useGlobalInterceptors(new ResponseInterceptor());

  // ── Swagger ───────────────────────────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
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
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const port = process.env.APP_PORT ?? '3001';
  await app.listen(port);

  logger.log(`🚀 Travel ERP API running on: http://localhost:${port}`);
  logger.log(`📚 Swagger docs: http://localhost:${port}/api/docs`);
  logger.log(`🌍 Allowed origins: ${allowedOrigins.join(', ')}`);
}

bootstrap().catch((err) => {
  console.error('Fatal error during bootstrap', err);
  process.exit(1);
});