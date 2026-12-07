import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, type NatsConnection } from '@nats-io/transport-node';
import type { Env } from '../config/env.js';

/** Owns the server's single NATS connection. */
@Injectable()
export class NatsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NatsService.name);
  private nc?: NatsConnection;

  constructor(private readonly config: ConfigService<Env, true>) {}

  async onModuleInit(): Promise<void> {
    const servers = this.config.get('NATS_URL', { infer: true });
    this.nc = await connect({
      servers,
      name: 'farlogin-server',
      // Keep retrying forever, both at startup and after a disconnect.
      waitOnFirstConnect: true,
      maxReconnectAttempts: -1,
    });
    this.logger.log(`Connected to NATS at ${servers}`);
    void this.logStatus(this.nc);
  }

  async onModuleDestroy(): Promise<void> {
    // drain() delivers pending messages, then closes the connection.
    await this.nc?.drain();
  }

  get connection(): NatsConnection {
    if (!this.nc) throw new Error('NATS is not connected yet');
    return this.nc;
  }

  private async logStatus(nc: NatsConnection): Promise<void> {
    for await (const status of nc.status()) {
      if (status.type === 'disconnect') this.logger.warn('Disconnected from NATS');
      if (status.type === 'reconnect') this.logger.log('Reconnected to NATS');
    }
  }
}
