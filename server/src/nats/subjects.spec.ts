import { deviceIdFromSubject, subjects, TOKEN_PATTERN } from './subjects.js';

describe('subjects', () => {
  it('builds the same subjects as the agent', () => {
    expect(subjects.sessionOpen('edge-01')).toBe('fl.dev.edge-01.sess.open');
    expect(subjects.session('edge-01', 's1')).toBe('fl.dev.edge-01.sess.s1');
  });

  it('extracts the device ID from a heartbeat subject', () => {
    expect(deviceIdFromSubject('fl.dev.edge-01.heartbeat')).toBe('edge-01');
    expect(deviceIdFromSubject('fl.dev.heartbeat')).toBeUndefined();
    expect(deviceIdFromSubject('other.dev.edge-01.heartbeat')).toBeUndefined();
  });

  it('accepts only single, wildcard-free subject tokens', () => {
    expect(TOKEN_PATTERN.test('edge-gateway_01')).toBe(true);
    for (const bad of ['', 'a.b', '*', '>', 'has space', 'x'.repeat(65)]) {
      expect(TOKEN_PATTERN.test(bad)).toBe(false);
    }
  });
});
