import { describe, expect, it } from 'vitest';
import { isExpired, usernameFromToken } from './token';

/** Builds an unsigned JWT-shaped string; only the payload matters here. */
function fakeJwt(claims: object): string {
  const base64url = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${base64url({ alg: 'HS256' })}.${base64url(claims)}.signature`;
}

describe('token helpers', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');

  it('detects expired and valid tokens', () => {
    expect(isExpired(fakeJwt({ exp: now / 1000 + 60 }), now)).toBe(false);
    expect(isExpired(fakeJwt({ exp: now / 1000 - 1 }), now)).toBe(true);
  });

  it('treats malformed tokens as expired', () => {
    expect(isExpired('not-a-jwt', now)).toBe(true);
    expect(isExpired(fakeJwt({}), now)).toBe(true);
  });

  it('reads the username claim', () => {
    expect(usernameFromToken(fakeJwt({ username: 'admin' }))).toBe('admin');
    expect(usernameFromToken('garbage')).toBeUndefined();
  });
});
