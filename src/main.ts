import './common/load-env';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './common/app-setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app);
  setupSwagger(app);

  const port = Number(process.env.PORT ?? 3002);
  await app.listen(port);
  const url = `http://localhost:${port}`;
  const docsUrl = `${url}/${process.env.DOCS_PREFIX ?? 'rooms'}/docs`;
  app
    .get(Logger)
    .log({ port, url, docsUrl }, `Room service listening on ${url} (docs: ${docsUrl})`, 'Bootstrap');
}

void bootstrap();
