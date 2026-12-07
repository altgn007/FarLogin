// Response shapes of the FarLogin REST API (see the server's Swagger UI at /api/docs).

/** Status fields stay null until the first heartbeat after enrollment. */
export interface Device {
  id: string;
  enrolledAt: string | null;
  hostname: string | null;
  os: string | null;
  osVersion: string | null;
  arch: string | null;
  agentVersion: string | null;
  uptimeSecs: number | null;
  lastSeenAt: string | null;
  online: boolean;
}

/** A freshly created enrollment token. The token itself is shown only once. */
export interface Enrollment {
  deviceId: string;
  token: string;
  expiresAt: string;
  natsUrl: string;
  enrollUrl: string;
}

export interface AuditEvent {
  id: string;
  createdAt: string;
  action: string;
  username: string | null;
  deviceId: string | null;
  ip: string | null;
  detail: string | null;
}

export interface Session {
  id: string;
  deviceId: string;
  username: string;
  clientIp: string | null;
  startedAt: string;
  endedAt: string | null;
  exitCode: number | null;
}

export interface User {
  id: string;
  username: string;
}
