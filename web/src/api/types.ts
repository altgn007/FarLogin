// Response shapes of the FarLogin REST API (see the server's Swagger UI at /api/docs).

export interface Device {
  id: string;
  hostname: string;
  os: string;
  osVersion: string | null;
  arch: string;
  agentVersion: string;
  uptimeSecs: number | null;
  lastSeenAt: string;
  online: boolean;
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
