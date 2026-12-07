import { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { hashPassword } from './password.js';

describe('AuthService', () => {
  const jwt = new JwtService({ secret: 'x'.repeat(32), signOptions: { expiresIn: 60 } });
  let auth: AuthService;

  beforeAll(async () => {
    const admin = { id: 'u1', username: 'admin', passwordHash: await hashPassword('secret') };
    const prisma = {
      user: {
        findUnique: ({ where }: { where: { username: string } }) =>
          Promise.resolve(where.username === admin.username ? admin : null),
      },
    } as unknown as PrismaService;
    auth = new AuthService(prisma, jwt);
  });

  it('issues a token that identifies the user', async () => {
    const token = await auth.login('admin', 'secret');
    expect(token).toBeTypeOf('string');
    expect(await auth.verifyToken(token!)).toEqual({ id: 'u1', username: 'admin' });
  });

  it('returns null for a wrong password or an unknown user', async () => {
    expect(await auth.login('admin', 'nope')).toBeNull();
    expect(await auth.login('ghost', 'secret')).toBeNull();
  });

  it('rejects a token signed with another key', async () => {
    const forged = await new JwtService({ secret: 'y'.repeat(32) }).signAsync({ sub: 'u1' });
    await expect(auth.verifyToken(forged)).rejects.toThrow();
  });
});
