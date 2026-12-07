import { Injectable } from '@nestjs/common';
import { RequestError, TimeoutError } from '@nats-io/transport-node';
import { NatsService } from '../nats/nats.service.js';
import { subjects } from '../nats/subjects.js';

const OPEN_TIMEOUT_MS = 5000;

/** The device is offline, unknown to NATS, or refused the session. */
export class DeviceUnavailableError extends Error {}

export interface TerminalHandlers {
  onOutput(chunk: Uint8Array): void;
  onExit(code: number): void;
}

/** A running terminal session on a device. */
export interface Terminal {
  write(input: Uint8Array): void;
  resize(cols: number, rows: number): void;
  close(): void;
}

/**
 * Speaks the NATS side of the terminal protocol (docs/protocol.md).
 * Knows nothing about WebSockets, so it can be reused by other front ends.
 */
@Injectable()
export class TerminalService {
  constructor(private readonly nats: NatsService) {}

  async open(
    deviceId: string,
    sessionId: string,
    size: { cols: number; rows: number },
    handlers: TerminalHandlers,
  ): Promise<Terminal> {
    const nc = this.nats.connection;
    const prefix = subjects.session(deviceId, sessionId);

    // Subscribe before sending the open request so the first prompt isn't lost.
    const output = nc.subscribe(`${prefix}.out`, {
      callback: (err, msg) => {
        if (!err) handlers.onOutput(msg.data);
      },
    });
    const exit = nc.subscribe(`${prefix}.exit`, {
      max: 1,
      callback: (err, msg) => {
        output.unsubscribe();
        handlers.onExit(err ? -1 : parseExitCode(msg.data));
      },
    });
    const unsubscribe = () => {
      output.unsubscribe();
      exit.unsubscribe();
    };

    try {
      const request = JSON.stringify({ session_id: sessionId, ...size });
      const reply = await nc.request(subjects.sessionOpen(deviceId), request, {
        timeout: OPEN_TIMEOUT_MS,
      });
      const body = reply.json<{ ok?: boolean; error?: string }>();
      if (body.ok !== true) {
        throw new DeviceUnavailableError(body.error ?? 'device refused the session');
      }
    } catch (err) {
      unsubscribe();
      if (err instanceof RequestError || err instanceof TimeoutError) {
        // "No responders" means no agent is subscribed: the device is offline.
        throw new DeviceUnavailableError('device is offline');
      }
      throw err;
    }

    return {
      write: (input) => nc.publish(`${prefix}.in`, input),
      resize: (cols, rows) => nc.publish(`${prefix}.resize`, JSON.stringify({ cols, rows })),
      close: () => nc.publish(`${prefix}.close`),
    };
  }
}

function parseExitCode(data: Uint8Array): number {
  try {
    const { code } = JSON.parse(new TextDecoder().decode(data)) as { code?: unknown };
    return typeof code === 'number' ? code : -1;
  } catch {
    return -1;
  }
}
