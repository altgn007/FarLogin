import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { Env } from '../config/env.js';
import { isUserPublicKey } from '../nats/device-credentials.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DeviceCredentialsService } from './device-credentials.service.js';
import type { EnrolledDto, EnrollmentDto } from './enrollment.dto.js';
import {
  generateEnrollmentToken,
  hashEnrollmentToken,
  parseDemoTokens,
} from './enrollment-token.js';

/** Demo tokens from docker compose stay valid for a day. */
const DEMO_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export interface EnrollRequest {
  token: string;
  deviceId: string;
  publicKey: string;
  ip: string | null;
}

@Injectable()
export class EnrollmentService implements OnModuleInit {
  private readonly logger = new Logger(EnrollmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: DeviceCredentialsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Registers the demo tokens from DEMO_ENROLLMENT_TOKENS, if any. */
  async onModuleInit(): Promise<void> {
    for (const { deviceId, token } of parseDemoTokens(process.env.DEMO_ENROLLMENT_TOKENS)) {
      const tokenHash = hashEnrollmentToken(token);
      // Idempotent: a token that already exists (maybe used) is left alone.
      await this.prisma.enrollmentToken.upsert({
        where: { tokenHash },
        create: {
          deviceId,
          tokenHash,
          createdBy: 'demo',
          expiresAt: new Date(Date.now() + DEMO_TOKEN_TTL_MS),
        },
        update: {},
      });
      this.logger.warn(
        `Demo enrollment token registered for ${deviceId}; do not use in production`,
      );
    }
  }

  /** Creates a one-time token that lets `deviceId` enroll. */
  async createToken(
    deviceId: string,
    createdBy: string,
    ip: string | null,
  ): Promise<EnrollmentDto> {
    const token = generateEnrollmentToken();
    const ttlMs = this.config.get('ENROLLMENT_TTL_SECS', { infer: true }) * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);

    await this.prisma.enrollmentToken.create({
      data: { deviceId, tokenHash: hashEnrollmentToken(token), createdBy, expiresAt },
    });
    await this.audit.record({ action: 'enrollment.created', username: createdBy, deviceId, ip });

    return {
      deviceId,
      token,
      expiresAt,
      natsUrl: this.config.get('PUBLIC_NATS_URL', { infer: true }),
      enrollUrl: this.config.get('PUBLIC_ENROLL_URL', { infer: true }),
    };
  }

  /**
   * Exchanges a valid token for NATS credentials bound to the device's own
   * public key. Returns null for every kind of failure, so a caller cannot tell
   * a wrong token from an expired, used or mismatched one.
   */
  async enroll({ token, deviceId, publicKey, ip }: EnrollRequest): Promise<EnrolledDto | null> {
    const reject = async (reason: string): Promise<null> => {
      await this.audit.record({ action: 'enrollment.rejected', deviceId, ip, detail: reason });
      return null;
    };

    if (!isUserPublicKey(publicKey)) return reject('invalid public key');

    const now = new Date();
    const claimed = await this.prisma
      .$transaction(async (tx) => {
        // Claim the token in one conditional UPDATE, so two parallel requests
        // with the same token cannot both succeed.
        const claim = await tx.enrollmentToken.updateMany({
          where: {
            tokenHash: hashEnrollmentToken(token),
            deviceId,
            usedAt: null,
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        });
        if (claim.count !== 1) return false;

        // A key already bound to a different device must not be reused.
        const owner = await tx.device.findUnique({ where: { publicKey } });
        if (owner && owner.id !== deviceId) throw new KeyInUseError();

        // Re-enrolling an existing device (e.g. after a reinstall) replaces its key.
        await tx.device.upsert({
          where: { id: deviceId },
          create: { id: deviceId, publicKey, enrolledAt: now },
          update: { publicKey, enrolledAt: now },
        });
        return true;
      })
      .catch((err: unknown) => {
        if (err instanceof KeyInUseError) return 'key-in-use' as const;
        throw err;
      });

    if (claimed === 'key-in-use') return reject('public key belongs to another device');
    if (!claimed) return reject('unknown, used or expired token');

    const jwt = await this.credentials.issue(deviceId, publicKey);
    await this.audit.record({ action: 'device.enrolled', deviceId, ip, detail: publicKey });
    this.logger.log(`Device ${deviceId} enrolled`);
    return { deviceId, jwt, natsUrl: this.config.get('PUBLIC_NATS_URL', { infer: true }) };
  }
}

/** Thrown inside the transaction to roll back the token claim. */
class KeyInUseError extends Error {}
