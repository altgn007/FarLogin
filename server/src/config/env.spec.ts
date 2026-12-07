import { validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  NATS_ACCOUNT_PUBLIC_KEY_FILE: '/secrets/account.pub',
  NATS_ACCOUNT_SIGNING_KEY_FILE: '/secrets/account-signing.nk',
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(3000);
    expect(env.NATS_URL).toBe('tls://localhost:4222');
    expect(env.PUBLIC_NATS_URL).toBe(env.NATS_URL);
    expect(env.ENROLLMENT_TTL_SECS).toBe(3600);
    expect(env.JWT_TTL_SECS).toBe(8 * 60 * 60);
    expect(env.DEVICE_OFFLINE_AFTER_SECS).toBe(30);
  });

  it('parses numbers', () => {
    expect(validateEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('reports every problem at once', () => {
    const run = () => validateEnv({ JWT_SECRET: 'short', PORT: 'abc' });
    expect(run).toThrow(/DATABASE_URL is required/);
    expect(run).toThrow(/PORT must be a positive integer/);
    expect(run).toThrow(/JWT_SECRET must be at least 32 characters/);
    expect(run).toThrow(/NATS_ACCOUNT_SIGNING_KEY_FILE is required/);
  });
});
