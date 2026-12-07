/**
 * Environment variables, validated once at startup so a misconfigured server
 * fails immediately with a clear message instead of later at runtime.
 */
export interface Env {
  PORT: number;
  DATABASE_URL: string;
  NATS_URL: string;
  JWT_SECRET: string;
  /** Access token lifetime in seconds. */
  JWT_TTL_SECS: number;
  DEVICE_OFFLINE_AFTER_SECS: number;
  /** Trust X-Forwarded-For (set when running behind a reverse proxy). */
  TRUST_PROXY: boolean;
}

const MIN_JWT_SECRET_LENGTH = 32;

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const str = (key: string, fallback?: string): string => {
    const value = raw[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (fallback !== undefined) return fallback;
    errors.push(`${key} is required`);
    return '';
  };

  const int = (key: string, fallback: number): number => {
    const value = raw[key];
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      errors.push(`${key} must be a positive integer`);
    }
    return parsed;
  };

  const env: Env = {
    PORT: int('PORT', 3000),
    DATABASE_URL: str('DATABASE_URL'),
    NATS_URL: str('NATS_URL', 'nats://localhost:4222'),
    JWT_SECRET: str('JWT_SECRET'),
    JWT_TTL_SECS: int('JWT_TTL_SECS', 8 * 60 * 60),
    DEVICE_OFFLINE_AFTER_SECS: int('DEVICE_OFFLINE_AFTER_SECS', 30),
    TRUST_PROXY: raw.TRUST_PROXY === 'true',
  };

  if (env.JWT_SECRET && env.JWT_SECRET.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }
  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  }
  return env;
}
