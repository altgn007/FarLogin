/**
 * Creates the admin user from ADMIN_USERNAME / ADMIN_PASSWORD.
 * Safe to run repeatedly: an existing user is left untouched.
 *
 *   npm run build && npm run seed
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from './auth/password.js';
import { PrismaClient } from './generated/prisma/client.js';

async function seed(): Promise<void> {
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD is required to seed the admin user');

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      console.log(`User "${username}" already exists, leaving it unchanged`);
      return;
    }
    await prisma.user.create({ data: { username, passwordHash: await hashPassword(password) } });
    console.log(`Created admin user "${username}"`);
  } finally {
    await prisma.$disconnect();
  }
}

await seed();
