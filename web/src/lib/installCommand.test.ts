import { describe, expect, it } from 'vitest';
import type { Enrollment } from '../api/types';
import {
  binaryInstallCommand,
  DEVICE_ID_PATTERN,
  dockerInstallCommand,
  shellQuote,
} from './installCommand';

const enrollment: Enrollment = {
  deviceId: 'edge-03',
  token: 'flt_abc-DEF_123',
  expiresAt: '2026-12-07T12:00:00Z',
  natsUrl: 'tls://nats:4222',
  enrollUrl: 'https://web:8443',
};

describe('install commands', () => {
  it('quotes only values that need it', () => {
    expect(shellQuote('https://web:8443')).toBe('https://web:8443');
    expect(shellQuote('a b')).toBe("'a b'");
    expect(shellQuote("it's")).toBe(String.raw`'it'\''s'`);
  });

  it('builds a docker command with the token and CA mount', () => {
    const cmd = dockerInstallCommand(enrollment);
    expect(cmd).toContain('--name flnode-edge-03');
    expect(cmd).toContain('-e FL_ENROLL_TOKEN=flt_abc-DEF_123');
    expect(cmd).toContain('-e FL_CA_FILE=/etc/flnode/ca/ca.pem');
    expect(cmd).toContain('volume-subpath=public');
    expect(cmd.endsWith('farlogin/flnode:dev')).toBe(true);
    expect(
      cmd.split('\n').every((line, i, all) => i === all.length - 1 || line.endsWith(' \\')),
    ).toBe(true);
  });

  it('builds a command for the agent binary', () => {
    const cmd = binaryInstallCommand(enrollment);
    expect(cmd.startsWith('sudo env')).toBe(true);
    expect(cmd).toContain('FL_DEVICE_ID=edge-03');
    expect(cmd.endsWith('flnode')).toBe(true);
  });

  it('accepts only subject-safe device IDs', () => {
    expect(DEVICE_ID_PATTERN.test('edge-gateway_03')).toBe(true);
    expect(DEVICE_ID_PATTERN.test('a.b')).toBe(false);
    expect(DEVICE_ID_PATTERN.test('a b')).toBe(false);
  });
});
