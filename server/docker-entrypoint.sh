#!/bin/sh
# Apply pending database migrations, make sure the admin user exists, then start.
set -e
npx prisma migrate deploy
node dist/seed.js
exec node dist/main
