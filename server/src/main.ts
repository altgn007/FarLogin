import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Run onModuleDestroy hooks on SIGTERM (docker stop): close sessions, drain NATS.
  app.enableShutdownHooks();

  const openApi = new DocumentBuilder()
    .setTitle('FarLogin API')
    .setDescription(
      'REST API of the FarLogin backend. Terminal sessions use the WebSocket ' +
        'endpoint `/ws/terminal` (see docs/protocol.md).',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openApi));

  const port = app.get(ConfigService<Env, true>).get('PORT', { infer: true });
  await app.listen(port);
}
await bootstrap();
