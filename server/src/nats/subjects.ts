/**
 * NATS subject names, mirroring agent/src/subjects.rs. See docs/protocol.md.
 */
export const subjects = {
  /** Wildcard matching every device's heartbeat. */
  allHeartbeats: 'fl.dev.*.heartbeat',
  sessionOpen: (deviceId: string) => `fl.dev.${deviceId}.sess.open`,
  session: (deviceId: string, sessionId: string) => `fl.dev.${deviceId}.sess.${sessionId}`,
};

/** Extracts `<deviceId>` from `fl.dev.<deviceId>.heartbeat`. */
export function deviceIdFromSubject(subject: string): string | undefined {
  const parts = subject.split('.');
  return parts.length === 4 && parts[0] === 'fl' && parts[1] === 'dev' ? parts[2] : undefined;
}

/** A single subject token: 1-64 characters from [A-Za-z0-9_-]. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
