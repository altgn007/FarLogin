import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export type AuditAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'enrollment.created'
  | 'enrollment.rejected'
  | 'device.enrolled';

export interface AuditEntry {
  action: AuditAction;
  username?: string | null;
  deviceId?: string | null;
  ip?: string | null;
  detail?: string | null;
}

/** Append-only log of security-relevant events. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Records an event. Never throws: a failed audit write must not break sign-in. */
  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditEvent.create({ data: entry });
    } catch (err) {
      this.logger.error(`Failed to write audit event ${entry.action}: ${String(err)}`);
    }
  }

  list(limit = 100) {
    return this.prisma.auditEvent.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  }
}
