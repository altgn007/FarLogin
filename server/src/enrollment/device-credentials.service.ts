import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { KeyPair } from '@nats-io/nkeys';
import type { Env } from '../config/env.js';
import { issueDeviceJwt, loadSigningKey } from '../nats/device-credentials.js';

/** Issues NATS credentials to devices, signed with the account signing key. */
@Injectable()
export class DeviceCredentialsService {
  private readonly signer: KeyPair;
  private readonly accountPublicKey: string;

  constructor(config: ConfigService<Env, true>) {
    // Read once at startup: a missing key file should stop the server right away.
    const seedFile = config.get('NATS_ACCOUNT_SIGNING_KEY_FILE', { infer: true });
    const accountFile = config.get('NATS_ACCOUNT_PUBLIC_KEY_FILE', { infer: true });
    this.signer = loadSigningKey(readFileSync(seedFile, 'utf8'));
    this.accountPublicKey = readFileSync(accountFile, 'utf8').trim();
  }

  issue(deviceId: string, devicePublicKey: string): Promise<string> {
    return issueDeviceJwt(deviceId, devicePublicKey, this.signer, this.accountPublicKey);
  }
}
