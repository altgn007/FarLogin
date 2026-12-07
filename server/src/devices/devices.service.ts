import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Msg } from '@nats-io/transport-node';
import type { Env } from '../config/env.js';
import type { Device } from '../generated/prisma/client.js';
import { NatsService } from '../nats/nats.service.js';
import { deviceIdFromSubject, subjects } from '../nats/subjects.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DeviceDto } from './device.dto.js';
import { parseHeartbeat } from './heartbeat.js';

@Injectable()
export class DevicesService implements OnModuleInit {
  private readonly logger = new Logger(DevicesService.name);
  private readonly offlineAfterMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly nats: NatsService,
    config: ConfigService<Env, true>,
  ) {
    this.offlineAfterMs = config.get('DEVICE_OFFLINE_AFTER_SECS', { infer: true }) * 1000;
  }

  onModuleInit(): void {
    this.nats.connection.subscribe(subjects.allHeartbeats, {
      callback: (err, msg) => {
        if (err) {
          this.logger.error(`Heartbeat subscription failed: ${err.message}`);
          return;
        }
        void this.handleHeartbeat(msg);
      },
    });
    this.logger.log(`Listening for heartbeats on ${subjects.allHeartbeats}`);
  }

  async list(): Promise<DeviceDto[]> {
    const devices = await this.prisma.device.findMany({ orderBy: { id: 'asc' } });
    return devices.map((device) => this.toDto(device));
  }

  async find(id: string): Promise<DeviceDto | null> {
    const device = await this.prisma.device.findUnique({ where: { id } });
    return device ? this.toDto(device) : null;
  }

  /** Online = a heartbeat arrived within DEVICE_OFFLINE_AFTER_SECS. */
  isOnline(lastSeenAt: Date | null, now = Date.now()): boolean {
    return lastSeenAt !== null && now - lastSeenAt.getTime() < this.offlineAfterMs;
  }

  private async handleHeartbeat(msg: Msg): Promise<void> {
    const subjectDeviceId = deviceIdFromSubject(msg.subject);
    let payload: unknown;
    try {
      payload = msg.json();
    } catch {
      payload = undefined;
    }
    const heartbeat = subjectDeviceId ? parseHeartbeat(subjectDeviceId, payload) : undefined;
    if (!heartbeat) {
      this.logger.warn(`Ignoring malformed heartbeat on ${msg.subject}`);
      return;
    }

    // The agent's clock may be wrong, so the server's receive time is what counts.
    const { deviceId, ...fields } = heartbeat;
    const data = { ...fields, lastSeenAt: new Date() };
    try {
      // Only enrolled devices are tracked. NATS permissions already stop a
      // device from publishing another's heartbeat; this also ignores strays.
      const { count } = await this.prisma.device.updateMany({
        where: { id: deviceId, enrolledAt: { not: null } },
        data,
      });
      if (count === 0) this.logger.warn(`Ignoring heartbeat from unenrolled device ${deviceId}`);
    } catch (err) {
      this.logger.error(`Failed to store heartbeat from ${deviceId}: ${String(err)}`);
    }
  }

  private toDto(device: Device): DeviceDto {
    const { createdAt: _createdAt, publicKey: _publicKey, ...fields } = device;
    return { ...fields, online: this.isOnline(device.lastSeenAt) };
  }
}
