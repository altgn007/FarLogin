import { parseHeartbeat } from './heartbeat.js';

const payload = {
  device_id: 'edge-01',
  hostname: 'edge-01',
  os: 'linux',
  os_version: 'Debian GNU/Linux 13 (trixie)',
  arch: 'x86_64',
  uptime_secs: 821,
  agent_version: '0.1.0',
  sent_at_ms: 1796639054534,
};

describe('parseHeartbeat', () => {
  it('maps a valid heartbeat to camelCase fields', () => {
    expect(parseHeartbeat('edge-01', payload)).toEqual({
      deviceId: 'edge-01',
      hostname: 'edge-01',
      os: 'linux',
      osVersion: 'Debian GNU/Linux 13 (trixie)',
      arch: 'x86_64',
      uptimeSecs: 821,
      agentVersion: '0.1.0',
    });
  });

  it('rejects a device reporting under another device ID', () => {
    expect(parseHeartbeat('other-device', payload)).toBeUndefined();
  });

  it('rejects missing required fields and non-objects', () => {
    expect(parseHeartbeat('edge-01', { ...payload, hostname: undefined })).toBeUndefined();
    expect(parseHeartbeat('edge-01', 'hello')).toBeUndefined();
    expect(parseHeartbeat('edge-01', null)).toBeUndefined();
  });

  it('tolerates missing optional fields', () => {
    const minimal = { ...payload, os_version: null, uptime_secs: undefined };
    expect(parseHeartbeat('edge-01', minimal)).toMatchObject({ osVersion: null, uptimeSecs: null });
  });
});
