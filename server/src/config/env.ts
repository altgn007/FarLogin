/**
 * Environment variables, validated once at startup so a misconfigured server
 * fails immediately with a clear message instead of later at runtime.
 */
export interface Env {
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  /** Access token lifetime in seconds. */
  JWT_TTL_SECS: number;
  DEVICE_OFFLINE_AFTER_SECS: number;
  /** Trust X-Forwarded-For (set when running behind a reverse proxy). */
  TRUST_PROXY: boolean;

  NATS_URL: string;
  /** CA certificate that signed the NATS server's TLS certificate. */
  NATS_CA_FILE?: string;
  /** The backend's own NATS credentials (user JWT + nkey seed). */
  NATS_CREDS_FILE?: string;
  /** Public key of the NATS account devices belong to. */
  NATS_ACCOUNT_PUBLIC_KEY_FILE: string;
  /** Seed of the account signing key used to issue device credentials. */
  NATS_ACCOUNT_SIGNING_KEY_FILE: string;

  /** NATS URL and enrollment URL that new devices are told to use. */
  PUBLIC_NATS_URL: string;
  PUBLIC_ENROLL_URL: string;
  /** How long an enrollment token stays valid, in seconds. */
  ENROLLMENT_TTL_SECS: number;
}

const MIN_JWT_SECRET_LENGTH = 32;

export function validateEnv(raw: Record<string, unknown>): Env {
  const errors: string[] = [];

  const optional = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
  };

  const str = (key: string, fallback?: string): string => {
    const value = optional(key) ?? fallback;
    if (value === undefined) errors.push(`${key} is required`);
    return value ?? '';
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

  const natsUrl = str('NATS_URL', 'tls://localhost:4222');
  const env: Env = {
    PORT: int('PORT', 3000),
    DATABASE_URL: str('DATABASE_URL'),
    JWT_SECRET: str('JWT_SECRET'),
    JWT_TTL_SECS: int('JWT_TTL_SECS', 8 * 60 * 60),
    DEVICE_OFFLINE_AFTER_SECS: int('DEVICE_OFFLINE_AFTER_SECS', 30),
    TRUST_PROXY: raw.TRUST_PROXY === 'true',
    NATS_URL: natsUrl,
    NATS_CA_FILE: optional('NATS_CA_FILE'),
    NATS_CREDS_FILE: optional('NATS_CREDS_FILE'),
    NATS_ACCOUNT_PUBLIC_KEY_FILE: str('NATS_ACCOUNT_PUBLIC_KEY_FILE'),
    NATS_ACCOUNT_SIGNING_KEY_FILE: str('NATS_ACCOUNT_SIGNING_KEY_FILE'),
    PUBLIC_NATS_URL: str('PUBLIC_NATS_URL', natsUrl),
    PUBLIC_ENROLL_URL: str('PUBLIC_ENROLL_URL', 'https://localhost:8443'),
    ENROLLMENT_TTL_SECS: int('ENROLLMENT_TTL_SECS', 60 * 60),
  };

  if (env.JWT_SECRET && env.JWT_SECRET.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }
  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  }
  return env;
}
