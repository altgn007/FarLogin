import { TOKEN_PATTERN } from '../nats/subjects.js';

/** Heartbeat published by FLNode (see agent/src/heartbeat.rs). */
export interface Heartbeat {
  deviceId: string;
  hostname: string;
  os: string;
  osVersion: string | null;
  arch: string;
  uptimeSecs: number | null;
  agentVersion: string;
}

const MAX_TEXT = 128;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT ? value : undefined;

const optionalText = (value: unknown): string | null => text(value) ?? null;

const optionalUptime = (value: unknown): number | null =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2 ** 31 - 1
    ? (value as number)
    : null;

/**
 * Validates a heartbeat payload. Returns undefined for anything malformed.
 *
 * `subjectDeviceId` comes from the NATS subject. Requiring it to match the
 * payload means that, since each device may only publish on its own subjects
 * (NATS permissions), no device can report status in another device's name.
 */
export function parseHeartbeat(subjectDeviceId: string, payload: unknown): Heartbeat | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const data = payload as Record<string, unknown>;

  const deviceId = text(data.device_id);
  const hostname = text(data.hostname);
  const os = text(data.os);
  const arch = text(data.arch);
  const agentVersion = text(data.agent_version);

  if (!deviceId || deviceId !== subjectDeviceId || !TOKEN_PATTERN.test(deviceId)) return undefined;
  if (!hostname || !os || !arch || !agentVersion) return undefined;

  return {
    deviceId,
    hostname,
    os,
    osVersion: optionalText(data.os_version),
    arch,
    uptimeSecs: optionalUptime(data.uptime_secs),
    agentVersion,
  };
}
