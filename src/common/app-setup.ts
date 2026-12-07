import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { correlationIdMiddleware } from './correlation/correlation-id.middleware';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import { metricsMiddleware } from './metrics/metrics';

export const API_KEY_SCHEME = 'x-api-key';

/** Shared app wiring, used by main.ts and the integration tests. */
export function configureApp(app: INestApplication): void {
  // Correlation id first: logs, metrics and errors all share it.
  app.use(correlationIdMiddleware);
  app.use(metricsMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}

export function setupSwagger(app: INestApplication): void {
  const prefix = process.env.DOCS_PREFIX ?? 'rooms';
  const config = new DocumentBuilder()
    .setTitle('HPMS Room Service')
    .setDescription('Room types, rates and each room’s housekeeping state')
    .setVersion('0.1.0')
    // Declared only; the API gateway (Caddy) enforces the key on writes.
    .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, API_KEY_SCHEME)
    .addSecurityRequirements(API_KEY_SCHEME)
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(`${prefix}/docs`, app, document);
}
