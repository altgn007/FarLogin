// Prisma CLI configuration (migrations, seeding). Prisma does not load .env
// by itself, so dotenv is imported here for local development.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist/seed.js',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
