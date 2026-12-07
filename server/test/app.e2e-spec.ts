/**
 * HTTP-level tests of the real AppModule with the database and NATS replaced
 * by in-memory fakes: routing, the global auth guard, validation and login.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureApp } from '../src/app.setup.js';
import { hashPassword } from '../src/auth/password.js';
import { NatsService } from '../src/nats/nats.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

process.env.DATABASE_URL = 'postgresql://unused';
process.env.JWT_SECRET = 'e2e-secret-that-is-at-least-32-characters';

const { AppModule } = await import('../src/app.module.js');

describe('FarLogin API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const admin = { id: 'u1', username: 'admin', passwordHash: await hashPassword('secret') };
    const fakePrisma = {
      user: { findUnique: () => Promise.resolve(admin) },
      device: {
        findMany: () => Promise.resolve([]),
        findUnique: () => Promise.resolve(null),
      },
      terminalSession: { updateMany: () => Promise.resolve({ count: 0 }) },
      $disconnect: () => Promise.resolve(),
    };
    const fakeNats = {
      onModuleInit: () => undefined,
      onModuleDestroy: () => undefined,
      connection: { subscribe: () => undefined },
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fakePrisma)
      .overrideProvider(NatsService)
      .useValue(fakeNats)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the health check without a token', () => {
    return request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
  });

  it('rejects API calls without a token', () => {
    return request(app.getHttpServer()).get('/api/devices').expect(401);
  });

  it('rejects a wrong password', () => {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrong' })
      .expect(401);
  });

  it('validates the login body', () => {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin' })
      .expect(400);
  });

  it('logs in and uses the token', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'secret' })
      .expect(200);
    const token = (login.body as { accessToken: string }).accessToken;

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { id: 'u1', username: 'admin' });
    await request(app.getHttpServer())
      .get('/api/devices')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, []);
  });
});
