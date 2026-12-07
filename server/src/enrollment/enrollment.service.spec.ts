import { createUser } from '@nats-io/nkeys';
import type { AuditEntry, AuditService } from '../audit/audit.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { DeviceCredentialsService } from './device-credentials.service.js';
import { hashEnrollmentToken } from './enrollment-token.js';
import { EnrollmentService } from './enrollment.service.js';

interface TokenRow {
  deviceId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}
interface DeviceRow {
  id: string;
  publicKey: string | null;
}

/** Minimal in-memory stand-in for the Prisma calls EnrollmentService makes. */
function setup() {
  const tokens: TokenRow[] = [];
  const devices: DeviceRow[] = [];
  const audit: AuditEntry[] = [];

  const db = {
    enrollmentToken: {
      create: ({ data }: { data: TokenRow }) => {
        tokens.push({ ...data, usedAt: null });
        return Promise.resolve(data);
      },
      updateMany: ({
        where,
        data,
      }: {
        where: { tokenHash: string; deviceId: string; expiresAt: { gt: Date } };
        data: { usedAt: Date };
      }) => {
        const rows = tokens.filter(
          (t) =>
            t.tokenHash === where.tokenHash &&
            t.deviceId === where.deviceId &&
            t.usedAt === null &&
            t.expiresAt > where.expiresAt.gt,
        );
        rows.forEach((t) => (t.usedAt = data.usedAt));
        return Promise.resolve({ count: rows.length });
      },
    },
    device: {
      findUnique: ({ where }: { where: { publicKey: string } }) =>
        Promise.resolve(devices.find((d) => d.publicKey === where.publicKey) ?? null),
      upsert: ({
        where,
        create,
        update,
      }: {
        where: { id: string };
        create: DeviceRow;
        update: Partial<DeviceRow>;
      }) => {
        const existing = devices.find((d) => d.id === where.id);
        if (existing) Object.assign(existing, update);
        else devices.push(create);
        return Promise.resolve();
      },
    },
  };
  const prisma = { ...db, $transaction: (fn: (tx: typeof db) => Promise<unknown>) => fn(db) };
  const config = {
    get: (key: string) =>
      ({
        ENROLLMENT_TTL_SECS: 60,
        PUBLIC_NATS_URL: 'tls://nats:4222',
        PUBLIC_ENROLL_URL: 'https://web:8443',
      })[key],
  };
  const credentials = { issue: (id: string, key: string) => Promise.resolve(`jwt:${id}:${key}`) };
  const auditService = { record: (e: AuditEntry) => Promise.resolve(void audit.push(e)) };

  const service = new EnrollmentService(
    prisma as unknown as PrismaService,
    credentials as DeviceCredentialsService,
    auditService as unknown as AuditService,
    config as never,
  );
  return { service, tokens, devices, audit };
}

describe('EnrollmentService', () => {
  const key = () => createUser().getPublicKey();

  it('creates a token and stores only its hash', async () => {
    const { service, tokens, audit } = setup();
    const result = await service.createToken('dev-1', 'admin', '10.0.0.1');

    expect(result).toMatchObject({
      deviceId: 'dev-1',
      natsUrl: 'tls://nats:4222',
      enrollUrl: 'https://web:8443',
    });
    expect(tokens[0].tokenHash).toBe(hashEnrollmentToken(result.token));
    expect(JSON.stringify(tokens)).not.toContain(result.token);
    expect(audit[0]).toMatchObject({
      action: 'enrollment.created',
      username: 'admin',
      deviceId: 'dev-1',
    });
  });

  it('enrolls once with a valid token, then rejects reuse', async () => {
    const { service, devices, audit } = setup();
    const { token } = await service.createToken('dev-1', 'admin', null);
    const publicKey = key();

    const first = await service.enroll({ token, deviceId: 'dev-1', publicKey, ip: null });
    expect(first).toEqual({
      deviceId: 'dev-1',
      jwt: `jwt:dev-1:${publicKey}`,
      natsUrl: 'tls://nats:4222',
    });
    expect(devices[0]).toMatchObject({ id: 'dev-1', publicKey });

    const again = await service.enroll({ token, deviceId: 'dev-1', publicKey: key(), ip: null });
    expect(again).toBeNull();
    expect(audit.at(-1)).toMatchObject({ action: 'enrollment.rejected' });
  });

  it('rejects a token issued for a different device', async () => {
    const { service } = setup();
    const { token } = await service.createToken('dev-1', 'admin', null);
    expect(
      await service.enroll({ token, deviceId: 'dev-2', publicKey: key(), ip: null }),
    ).toBeNull();
  });

  it('rejects an expired token', async () => {
    const { service, tokens } = setup();
    const { token } = await service.createToken('dev-1', 'admin', null);
    tokens[0].expiresAt = new Date(Date.now() - 1000);
    expect(
      await service.enroll({ token, deviceId: 'dev-1', publicKey: key(), ip: null }),
    ).toBeNull();
  });

  it('rejects an invalid public key without using the token', async () => {
    const { service, tokens } = setup();
    const { token } = await service.createToken('dev-1', 'admin', null);
    expect(
      await service.enroll({ token, deviceId: 'dev-1', publicKey: 'nope', ip: null }),
    ).toBeNull();
    expect(tokens[0].usedAt).toBeNull();
  });

  it('rejects a public key that belongs to another device', async () => {
    const { service, devices } = setup();
    const publicKey = key();
    devices.push({ id: 'dev-0', publicKey });
    const { token } = await service.createToken('dev-1', 'admin', null);
    expect(await service.enroll({ token, deviceId: 'dev-1', publicKey, ip: null })).toBeNull();
  });
});
