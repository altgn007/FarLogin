import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionDto } from './session.dto.js';

/** Audit log of terminal sessions. */
@Injectable()
export class SessionsService implements OnModuleInit {
  private readonly logger = new Logger(SessionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sessions still marked as running after a restart can't be running any
   * more (their WebSocket died with the old process), so close them.
   */
  async onModuleInit(): Promise<void> {
    const { count } = await this.prisma.terminalSession.updateMany({
      where: { endedAt: null },
      data: { endedAt: new Date() },
    });
    if (count > 0) this.logger.warn(`Closed ${count} session(s) left open by a previous run`);
  }

  async start(session: { id: string; deviceId: string; userId: string; clientIp: string | null }) {
    await this.prisma.terminalSession.create({ data: session });
  }

  async end(id: string, exitCode: number | null): Promise<void> {
    await this.prisma.terminalSession.updateMany({
      where: { id, endedAt: null },
      data: { endedAt: new Date(), exitCode },
    });
  }

  async list(filter: { deviceId?: string; limit?: number }): Promise<SessionDto[]> {
    const sessions = await this.prisma.terminalSession.findMany({
      where: { deviceId: filter.deviceId },
      orderBy: { startedAt: 'desc' },
      take: filter.limit ?? 50,
      include: { user: { select: { username: true } } },
    });
    return sessions.map(({ user, userId: _userId, ...session }) => ({
      ...session,
      username: user.username,
    }));
  }
}
