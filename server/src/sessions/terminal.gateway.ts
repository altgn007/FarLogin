import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import { WebSocket, type RawData } from 'ws';
import { AuthService } from '../auth/auth.service.js';
import type { Env } from '../config/env.js';
import { DevicesService } from '../devices/devices.service.js';
import { clientIp } from './client-ip.js';
import { SessionsService } from './sessions.service.js';
import {
  CloseCode,
  parseOpenMessage,
  parseResizeMessage,
  type ServerMessage,
} from './terminal.protocol.js';
import { DeviceUnavailableError, type Terminal, TerminalService } from './terminal.service.js';

const OPEN_MESSAGE_TIMEOUT_MS = 10_000;
const MAX_FRAME_BYTES = 64 * 1024;

/**
 * WebSocket endpoint that bridges a browser terminal to a device over NATS.
 *
 * A browser can't set an Authorization header on a WebSocket, and a token in the
 * URL would end up in access logs, so the JWT is sent in the first message.
 */
@WebSocketGateway({ path: '/ws/terminal', maxPayload: MAX_FRAME_BYTES })
export class TerminalGateway implements OnGatewayConnection, OnModuleDestroy {
  private readonly logger = new Logger(TerminalGateway.name);
  private readonly running = new Set<Terminal>();
  private readonly trustProxy: boolean;

  constructor(
    private readonly auth: AuthService,
    private readonly devices: DevicesService,
    private readonly sessions: SessionsService,
    private readonly terminals: TerminalService,
    config: ConfigService<Env, true>,
  ) {
    this.trustProxy = config.get('TRUST_PROXY', { infer: true });
  }

  handleConnection(socket: WebSocket, request: IncomingMessage): void {
    const ip = clientIp(request, this.trustProxy);
    const timer = setTimeout(
      () => fail(socket, CloseCode.badRequest, 'expected an open message'),
      OPEN_MESSAGE_TIMEOUT_MS,
    );
    socket.once('close', () => clearTimeout(timer));
    socket.once('message', (data, isBinary) => {
      clearTimeout(timer);
      void this.open(socket, toBuffer(data), isBinary, ip).catch((err: unknown) => {
        this.logger.error(`Failed to open session: ${String(err)}`);
        fail(socket, CloseCode.internalError, 'internal error');
      });
    });
  }

  /** On shutdown, ask devices to close every session that is still running. */
  onModuleDestroy(): void {
    for (const terminal of this.running) terminal.close();
  }

  private async open(
    socket: WebSocket,
    data: Buffer,
    isBinary: boolean,
    clientIp: string | null,
  ): Promise<void> {
    const msg = isBinary ? undefined : parseOpenMessage(data.toString('utf8'));
    if (!msg) {
      return fail(socket, CloseCode.badRequest, 'first message must be {"type":"open",...}');
    }

    const user = await this.auth.verifyToken(msg.token).catch(() => undefined);
    if (!user) return fail(socket, CloseCode.unauthorized, 'invalid or expired token');

    const device = await this.devices.find(msg.deviceId);
    if (!device) return fail(socket, CloseCode.deviceUnavailable, 'unknown device');

    const sessionId = randomUUID();
    let terminal: Terminal;
    try {
      terminal = await this.terminals.open(
        msg.deviceId,
        sessionId,
        { cols: msg.cols, rows: msg.rows },
        {
          onOutput: (chunk) => {
            if (socket.readyState === WebSocket.OPEN) socket.send(chunk, { binary: true });
          },
          onExit: (code) => {
            this.running.delete(terminal);
            void this.sessions.end(sessionId, code);
            send(socket, { type: 'exit', code });
            socket.close(CloseCode.normal);
            this.logger.log(`Session ${sessionId} on ${msg.deviceId} ended (exit code ${code})`);
          },
        },
      );
    } catch (err) {
      if (err instanceof DeviceUnavailableError) {
        return fail(socket, CloseCode.deviceUnavailable, err.message);
      }
      throw err;
    }

    // The browser may have gone away while we were waiting for the device.
    if (socket.readyState !== WebSocket.OPEN) {
      terminal.close();
      return;
    }

    try {
      await this.sessions.start({
        id: sessionId,
        deviceId: msg.deviceId,
        userId: user.id,
        clientIp,
      });
    } catch (err) {
      // No audit record, no session.
      terminal.close();
      throw err;
    }
    this.running.add(terminal);
    this.logger.log(`Session ${sessionId}: ${user.username} → ${msg.deviceId} from ${clientIp}`);
    send(socket, { type: 'opened', sessionId });

    socket.on('message', (frame, binary) => {
      const buffer = toBuffer(frame);
      if (binary) {
        terminal.write(buffer);
        return;
      }
      const resize = parseResizeMessage(buffer.toString('utf8'));
      if (resize) terminal.resize(resize.cols, resize.rows);
    });
    // Closing the tab ends the shell; the device then publishes `.exit`,
    // which completes the audit record in onExit above.
    socket.on('close', () => terminal.close());
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function fail(socket: WebSocket, code: number, message: string): void {
  send(socket, { type: 'error', message });
  socket.close(code, message);
}

function toBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}
