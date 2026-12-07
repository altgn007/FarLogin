/**
 * Browser ↔ server WebSocket protocol (see docs/protocol.md).
 *
 * - Binary frames carry raw terminal bytes in both directions.
 * - Text frames carry JSON control messages.
 */
import { TOKEN_PATTERN } from '../nats/subjects.js';

/** Close codes in the 4000-4999 range reserved for applications; they mirror HTTP. */
export const CloseCode = {
  normal: 1000,
  badRequest: 4400,
  unauthorized: 4401,
  deviceUnavailable: 4404,
  internalError: 4500,
} as const;

export interface OpenMessage {
  type: 'open';
  token: string;
  deviceId: string;
  cols: number;
  rows: number;
}

export interface ResizeMessage {
  type: 'resize';
  cols: number;
  rows: number;
}

export type ServerMessage =
  | { type: 'opened'; sessionId: string }
  | { type: 'exit'; code: number }
  | { type: 'error'; message: string };

const isDimension = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 1000;

function parseJson(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

export function parseOpenMessage(text: string): OpenMessage | undefined {
  const msg = parseJson(text);
  if (msg?.type !== 'open') return undefined;
  const { token, deviceId } = msg;
  const cols = msg.cols ?? 80;
  const rows = msg.rows ?? 24;
  if (typeof token !== 'string' || token === '') return undefined;
  if (typeof deviceId !== 'string' || !TOKEN_PATTERN.test(deviceId)) return undefined;
  if (!isDimension(cols) || !isDimension(rows)) return undefined;
  return { type: 'open', token, deviceId, cols, rows };
}

export function parseResizeMessage(text: string): ResizeMessage | undefined {
  const msg = parseJson(text);
  if (msg?.type !== 'resize' || !isDimension(msg.cols) || !isDimension(msg.rows)) return undefined;
  return { type: 'resize', cols: msg.cols, rows: msg.rows };
}
