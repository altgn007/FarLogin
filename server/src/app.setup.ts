import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import type { Env } from './config/env.js';

/** App-wide settings, shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  if (app.get(ConfigService<Env, true>).get('TRUST_PROXY', { infer: true })) {
    // Behind exactly one reverse proxy: req.ip is the address it reports
    // (the last X-Forwarded-For entry). Used by rate limits and the audit log.
    (app as NestExpressApplication).set('trust proxy', 1);
  }
  // Plain WebSockets (the `ws` library) instead of Socket.IO.
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
