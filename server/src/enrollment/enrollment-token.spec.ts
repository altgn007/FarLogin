import {
  generateEnrollmentToken,
  hashEnrollmentToken,
  parseDemoTokens,
} from './enrollment-token.js';

describe('enrollment tokens', () => {
  it('generates distinct, prefixed tokens', () => {
    const a = generateEnrollmentToken();
    expect(a).toMatch(/^flt_[A-Za-z0-9_-]{32}$/);
    expect(generateEnrollmentToken()).not.toBe(a);
  });

  it('hashes deterministically without revealing the token', () => {
    const hash = hashEnrollmentToken('flt_abc');
    expect(hash).toBe(hashEnrollmentToken('flt_abc'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('abc');
  });

  it('parses demo tokens and skips malformed entries', () => {
    expect(parseDemoTokens(' a=t1 , broken, =x, b=t2')).toEqual([
      { deviceId: 'a', token: 't1' },
      { deviceId: 'b', token: 't2' },
    ]);
    expect(parseDemoTokens(undefined)).toEqual([]);
  });
});
