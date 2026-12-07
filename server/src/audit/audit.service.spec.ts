import type { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

describe('AuditService', () => {
  it('stores events', async () => {
    const created: unknown[] = [];
    const prisma = {
      auditEvent: { create: (args: { data: unknown }) => Promise.resolve(created.push(args.data)) },
    };
    await new AuditService(prisma as unknown as PrismaService).record({
      action: 'auth.login',
      username: 'admin',
      ip: '10.0.0.1',
    });
    expect(created).toEqual([{ action: 'auth.login', username: 'admin', ip: '10.0.0.1' }]);
  });

  it('never throws, so a failed audit write cannot break sign-in', async () => {
    const prisma = { auditEvent: { create: () => Promise.reject(new Error('db down')) } };
    const service = new AuditService(prisma as unknown as PrismaService);
    await expect(service.record({ action: 'auth.login_failed' })).resolves.toBeUndefined();
  });
});
