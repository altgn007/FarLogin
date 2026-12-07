import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './config/env.js';
import { DevicesModule } from './devices/devices.module.js';
import { HealthController } from './health.controller.js';
import { NatsModule } from './nats/nats.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SessionsModule } from './sessions/sessions.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    NatsModule,
    AuthModule,
    DevicesModule,
    SessionsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
