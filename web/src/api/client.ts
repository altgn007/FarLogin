import { clearToken, loadToken } from '../auth/token';
import type { AuditEvent, Device, Enrollment, Session } from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Fired when the server rejects our token, so the app can return to the login page. */
export const UNAUTHORIZED_EVENT = 'farlogin:unauthorized';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = loadToken();
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });

  if (response.status === 401 && token) {
    clearToken();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: unknown };
    const message = typeof body.message === 'string' ? body.message : response.statusText;
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

export const api = {
  login: (username: string, password: string) =>
    request<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  devices: () => request<Device[]>('/devices'),
  device: (id: string) => request<Device>(`/devices/${encodeURIComponent(id)}`),
  sessions: (deviceId?: string) =>
    request<Session[]>(
      `/sessions?limit=100${deviceId ? `&deviceId=${encodeURIComponent(deviceId)}` : ''}`,
    ),
  createEnrollment: (deviceId: string) =>
    request<Enrollment>('/enrollments', { method: 'POST', body: JSON.stringify({ deviceId }) }),
  audit: () => request<AuditEvent[]>('/audit?limit=200'),
};
