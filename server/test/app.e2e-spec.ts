/**
 * HTTP-level tests of the real AppModule with the database and NATS replaced
 * by in-memory fakes: routing, the global auth guard, validation and login.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureApp } from '../src/app.setup.js';
import { DeviceCredentialsService } from '../src/enrollment/device-credentials.service.js';
import { hashPassword } from '../src/auth/password.js';
import { NatsService } from '../src/nats/nats.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

process.env.DATABASE_URL = 'postgresql://unused';
process.env.JWT_SECRET = 'e2e-secret-that-is-at-least-32-characters';
process.env.NATS_ACCOUNT_PUBLIC_KEY_FILE = 'unused';
process.env.NATS_ACCOUNT_SIGNING_KEY_FILE = 'unused';
delete process.env.DEMO_ENROLLMENT_TOKENS;

const { AppModule } = await import('../src/app.module.js');

describe('FarLogin API (e2e)', () => {
  let app: INestApplication<App>;
  const auditLog: object[] = [];

  const login = async (): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'secret' })
      .expect(200);
    return (res.body as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    const admin = { id: 'u1', username: 'admin', passwordHash: await hashPassword('secret') };
    const fakePrisma = {
      user: { findUnique: () => Promise.resolve(admin) },
      device: {
        findMany: () => Promise.resolve([]),
        findUnique: () => Promise.resolve(null),
      },
      terminalSession: { updateMany: () => Promise.resolve({ count: 0 }) },
      enrollmentToken: {
        create: () => Promise.resolve({}),
        // No token matches: every enrollment attempt is rejected.
        updateMany: () => Promise.resolve({ count: 0 }),
      },
      auditEvent: {
        create: ({ data }: { data: object }) => Promise.resolve(void auditLog.push(data)),
        findMany: () => Promise.resolve([]),
      },
      $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(fakePrisma),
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
      .overrideProvider(DeviceCredentialsService)
      .useValue({ issue: () => Promise.resolve('jwt') })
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

  it('logs in, uses the token and audits the sign-in', async () => {
    const token = await login();

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { id: 'u1', username: 'admin' });
    await request(app.getHttpServer())
      .get('/api/devices')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, []);
    expect(auditLog).toContainEqual(expect.objectContaining({ action: 'auth.login_failed' }));
    expect(auditLog).toContainEqual(expect.objectContaining({ action: 'auth.login' }));
  });

  it('requires a sign-in to create enrollment tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/enrollments')
      .send({ deviceId: 'dev-1' })
      .expect(401);

    const res = await request(app.getHttpServer())
      .post('/api/enrollments')
      .set('Authorization', `Bearer ${await login()}`)
      .send({ deviceId: 'dev-1' })
      .expect(201);
    expect(res.body).toMatchObject({ deviceId: 'dev-1', token: expect.stringMatching(/^flt_/) });
  });

  it('rejects device IDs that are not safe subject tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/enrollments')
      .set('Authorization', `Bearer ${await login()}`)
      .send({ deviceId: 'a.b>' })
      .expect(400);
  });

  it('rejects enrollment with an unknown token', async () => {
    await request(app.getHttpServer())
      .post('/api/enroll')
      .send({ token: 'flt_nope', deviceId: 'dev-1', publicKey: 'UNOTAKEY' })
      .expect(401);
  });

  it('rate-limits login attempts', async () => {
    const server = app.getHttpServer();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request(server)
        .post('/api/auth/login')
        .send({ username: 'admin', password: 'wrong' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});
