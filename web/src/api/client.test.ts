import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, UNAUTHORIZED_EVENT } from './client';

/** A JWT-shaped token that expires in an hour (only `exp` is read client-side). */
const token = `x.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 }))}.sig`;

function respond(status: number, body: unknown) {
  return vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}

describe('api client', () => {
  const store = new Map<string, string>();
  const events: string[] = [];

  beforeEach(() => {
    store.clear();
    events.length = 0;
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => events.push(e.type) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the bearer token', async () => {
    store.set('farlogin.token', token);
    const fetch = respond(200, []);
    vi.stubGlobal('fetch', fetch);

    await api.devices();

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/devices');
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${token}`);
  });

  it('signs out when the server rejects the token', async () => {
    store.set('farlogin.token', token);
    vi.stubGlobal('fetch', respond(401, { message: 'Unauthorized' }));

    await expect(api.devices()).rejects.toBeInstanceOf(ApiError);
    expect(store.has('farlogin.token')).toBe(false);
    expect(events).toEqual([UNAUTHORIZED_EVENT]);
  });

  it('reports the status and server message of a failed request', async () => {
    vi.stubGlobal('fetch', respond(400, { message: 'deviceId may only contain letters' }));

    const error = (await api.createEnrollment('a.b').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(400);
    expect(error.message).toBe('deviceId may only contain letters');
    // No token was stored, so a 4xx must not trigger a sign-out.
    expect(events).toEqual([]);
  });
});
