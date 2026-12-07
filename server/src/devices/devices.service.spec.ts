import type { ConfigService } from '@nestjs/config';
import type { NatsService } from '../nats/nats.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { DevicesService } from './devices.service.js';

describe('DevicesService.isOnline', () => {
  const config = { get: () => 30 } as unknown as ConfigService;
  const service = new DevicesService({} as PrismaService, {} as NatsService, config as never);
  const now = Date.parse('2026-01-01T12:00:00Z');

  it('is online while heartbeats are recent', () => {
    expect(service.isOnline(new Date(now - 29_000), now)).toBe(true);
  });

  it('is offline once no heartbeat arrived for the configured time', () => {
    expect(service.isOnline(new Date(now - 30_000), now)).toBe(false);
  });
});
