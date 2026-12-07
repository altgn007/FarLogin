import { createHash, randomBytes } from 'node:crypto';

/** Prefix that makes leaked tokens easy to recognize (e.g. by secret scanners). */
const TOKEN_PREFIX = 'flt_';

/** A new random enrollment token: 192 bits of entropy. */
export function generateEnrollmentToken(): string {
  return TOKEN_PREFIX + randomBytes(24).toString('base64url');
}

/**
 * Only this hash is stored. Tokens are long random strings, so a fast hash is
 * enough: there is nothing to brute-force, unlike a human-chosen password.
 */
export function hashEnrollmentToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Parses DEMO_ENROLLMENT_TOKENS ("device-a=token-a,device-b=token-b").
 * Entries that are not `id=token` are skipped.
 */
export function parseDemoTokens(raw: string | undefined): { deviceId: string; token: string }[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().split('='))
    .filter((parts): parts is [string, string] => parts.length === 2 && !!parts[0] && !!parts[1])
    .map(([deviceId, token]) => ({ deviceId: deviceId.trim(), token: token.trim() }));
}
