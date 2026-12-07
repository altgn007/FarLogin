import { readFileSync } from 'node:fs';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, credsAuthenticator, type NatsConnection } from '@nats-io/transport-node';
import type { Env } from '../config/env.js';

/** Owns the server's single NATS connection. */
@Injectable()
export class NatsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NatsService.name);
  private nc?: NatsConnection;

  constructor(private readonly config: ConfigService<Env, true>) {}

  async onModuleInit(): Promise<void> {
    const servers = this.config.get('NATS_URL', { infer: true });
    const caFile = this.config.get('NATS_CA_FILE', { infer: true });
    const credsFile = this.config.get('NATS_CREDS_FILE', { infer: true });

    this.nc = await connect({
      servers,
      name: 'farlogin-server',
      // Verify the server's certificate against our own CA.
      tls: caFile ? { caFile } : undefined,
      // Authenticate with the backend's user JWT, signed by the account key.
      authenticator: credsFile ? credsAuthenticator(readFileSync(credsFile)) : undefined,
      // Keep retrying forever, both at startup and after a disconnect.
      waitOnFirstConnect: true,
      maxReconnectAttempts: -1,
    });
    this.logger.log(`Connected to NATS at ${servers}${caFile ? ' (TLS)' : ''}`);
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
      if (status.type === 'error') this.logger.error(`NATS error: ${String(status.error)}`);
    }
  }
}
