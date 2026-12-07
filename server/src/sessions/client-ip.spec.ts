import type { IncomingMessage } from 'node:http';
import { clientIp } from './client-ip.js';

function request(remoteAddress: string, forwardedFor?: string): IncomingMessage {
  return {
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
    socket: { remoteAddress },
  } as unknown as IncomingMessage;
}

describe('clientIp', () => {
  it('uses the TCP peer when proxies are not trusted', () => {
    expect(clientIp(request('::ffff:10.0.0.5', '1.2.3.4'), false)).toBe('10.0.0.5');
  });

  it('uses the address appended by the trusted proxy, ignoring forged entries', () => {
    expect(clientIp(request('172.18.0.9', '6.6.6.6, 203.0.113.7'), true)).toBe('203.0.113.7');
  });

  it('falls back to the TCP peer without a forwarded header', () => {
    expect(clientIp(request('::1'), true)).toBe('::1');
  });
});
